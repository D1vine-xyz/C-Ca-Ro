"""Persistent CUDA worker. The Node process owns the local HTTP interface."""

import ctypes as c
import json
import os
from pathlib import Path
import sys
import time

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
MAX_JOBS = 32
MAX_AREA = 65_536
BLOCK_SIZE = 128
UNSCORED = 2_000_000
Ptr = c.c_void_p
Int = c.c_int
UInt = c.c_uint
Size = c.c_size_t
DevicePtr = c.c_uint64


def bind(library, name, *args):
    function = getattr(library, name)
    function.argtypes = list(args)
    function.restype = Int
    return function


def check(code, operation):
    if code:
        raise RuntimeError(f"{operation} failed (CUDA error {code})")


def load_nvrtc():
    base = ROOT / ".cuda-runtime" / "nvidia" / "cuda_nvrtc"
    if sys.platform == "win32":
        directory = base / "bin"
        name = "nvrtc64_120_0.dll"
        with os.add_dll_directory(str(directory)):
            c.WinDLL(str(directory / "nvrtc-builtins64_128.dll"))
            return c.WinDLL(str(directory / name))
    library = base / "lib" / "libnvrtc.so.12"
    builtins = next(library.parent.glob("libnvrtc-builtins.so.12.*"), None)
    if builtins:
        c.CDLL(str(builtins), mode=c.RTLD_GLOBAL)
    return c.CDLL(str(library))


def compile_kernel(major, minor):
    compiler = load_nvrtc()
    create = bind(compiler, "nvrtcCreateProgram", c.POINTER(Ptr), c.c_char_p, c.c_char_p,
                  Int, c.POINTER(c.c_char_p), c.POINTER(c.c_char_p))
    compile_program = bind(compiler, "nvrtcCompileProgram", Ptr, Int, c.POINTER(c.c_char_p))
    size_of_ptx = bind(compiler, "nvrtcGetPTXSize", Ptr, c.POINTER(Size))
    get_ptx = bind(compiler, "nvrtcGetPTX", Ptr, Ptr)
    log_size = bind(compiler, "nvrtcGetProgramLogSize", Ptr, c.POINTER(Size))
    get_log = bind(compiler, "nvrtcGetProgramLog", Ptr, Ptr)
    destroy = bind(compiler, "nvrtcDestroyProgram", c.POINTER(Ptr))
    program = Ptr()
    check(create(c.byref(program), (HERE / "rank.cu").read_bytes(), b"rank.cu", 0, None, None), "nvrtcCreateProgram")
    try:
        options = (c.c_char_p * 2)(f"--gpu-architecture=compute_{major}{minor}".encode(), b"--std=c++14")
        result = compile_program(program, len(options), options)
        size = Size()
        if result:
            check(log_size(program, c.byref(size)), "nvrtcGetProgramLogSize")
            log = c.create_string_buffer(size.value)
            check(get_log(program, log), "nvrtcGetProgramLog")
            raise RuntimeError(log.value.decode(errors="replace"))
        check(size_of_ptx(program, c.byref(size)), "nvrtcGetPTXSize")
        ptx = c.create_string_buffer(size.value)
        check(get_ptx(program, ptx), "nvrtcGetPTX")
        return ptx
    finally:
        destroy(c.byref(program))


class CudaRanker:
    def __init__(self):
        self.context = Ptr()
        self.module = Ptr()
        self.start = Ptr()
        self.end = Ptr()
        self.buffers = {}
        driver = c.WinDLL("nvcuda.dll") if sys.platform == "win32" else c.CDLL("libcuda.so.1")
        self.free = bind(driver, "cuMemFree_v2", DevicePtr)
        self.allocate = bind(driver, "cuMemAlloc_v2", c.POINTER(DevicePtr), Size)
        self.upload = bind(driver, "cuMemcpyHtoD_v2", DevicePtr, Ptr, Size)
        self.download = bind(driver, "cuMemcpyDtoH_v2", Ptr, DevicePtr, Size)
        self.launch = bind(driver, "cuLaunchKernel", Ptr, UInt, UInt, UInt,
                           UInt, UInt, UInt, UInt, Ptr, c.POINTER(Ptr), c.POINTER(Ptr))
        self.destroy = bind(driver, "cuCtxDestroy_v2", Ptr)
        self.unload = bind(driver, "cuModuleUnload", Ptr)
        self.event_free = bind(driver, "cuEventDestroy_v2", Ptr)
        self.event_record = bind(driver, "cuEventRecord", Ptr, Ptr)
        self.event_sync = bind(driver, "cuEventSynchronize", Ptr)
        self.event_time = bind(driver, "cuEventElapsedTime", c.POINTER(c.c_float), Ptr, Ptr)
        init = bind(driver, "cuInit", UInt)
        device_get = bind(driver, "cuDeviceGet", c.POINTER(Int), Int)
        device_name = bind(driver, "cuDeviceGetName", Ptr, Int, Int)
        attribute = bind(driver, "cuDeviceGetAttribute", c.POINTER(Int), Int, Int)
        create_context = bind(driver, "cuCtxCreate_v2", c.POINTER(Ptr), UInt, Int)
        load = bind(driver, "cuModuleLoadData", c.POINTER(Ptr), Ptr)
        get_function = bind(driver, "cuModuleGetFunction", c.POINTER(Ptr), Ptr, c.c_char_p)
        create_event = bind(driver, "cuEventCreate", c.POINTER(Ptr), UInt)

        check(init(0), "cuInit")
        device, major, minor = Int(), Int(), Int()
        name = c.create_string_buffer(256)
        check(device_get(c.byref(device), 0), "cuDeviceGet")
        check(device_name(name, len(name), device), "cuDeviceGetName")
        check(attribute(c.byref(major), 75, device), "CUDA compute capability major")
        check(attribute(c.byref(minor), 76, device), "CUDA compute capability minor")
        self.device_name = name.value.decode(errors="replace")
        try:
            check(create_context(c.byref(self.context), 0, device), "cuCtxCreate")
            ptx = compile_kernel(major.value, minor.value)
            check(load(c.byref(self.module), ptx), "cuModuleLoadData")
            self.kernel = Ptr()
            check(get_function(c.byref(self.kernel), self.module, b"rank_moves"), "cuModuleGetFunction")
            check(create_event(c.byref(self.start), 0), "cuEventCreate")
            check(create_event(c.byref(self.end), 0), "cuEventCreate")
        except (OSError, RuntimeError):
            self.close()
            raise

    def buffer(self, name, size):
        previous = self.buffers.get(name)
        if previous and previous[1] >= size:
            return previous[0]
        capacity = 1 << (size - 1).bit_length()
        pointer = DevicePtr()
        check(self.allocate(c.byref(pointer), capacity), "cuMemAlloc")
        self.buffers[name] = (pointer, capacity)
        if previous:
            self.free(previous[0])
        return pointer

    def rank(self, jobs):
        if not isinstance(jobs, list) or not 1 <= len(jobs) <= MAX_JOBS:
            raise ValueError("Invalid CUDA batch size")
        packed = bytearray()
        metadata = []
        tiles = 1
        for job in jobs:
            height, width = job["height"], job["width"]
            move, side, flags = job["index"], job["stone"], job["flags"]
            cells = bytes(job["cells"])
            if not (height > 0 and width > 0 and height * width == len(cells) <= MAX_AREA
                    and 0 <= move < len(cells) and side in (1, 2) and 0 <= flags <= 31
                    and cells[move] == side and max(cells) <= 2):
                raise ValueError("Invalid CUDA board")
            metadata.extend([len(packed), height, width, move, side, flags])
            packed.extend(cells)
            if flags & 8:
                tiles = max(tiles, (len(cells) + BLOCK_SIZE - 1) // BLOCK_SIZE)

        board = (c.c_ubyte * len(packed)).from_buffer(packed)
        meta = (Int * len(metadata))(*metadata)
        scores = (Int * len(jobs))(*[UNSCORED] * len(jobs))
        dev_board = self.buffer("board", c.sizeof(board))
        dev_meta = self.buffer("meta", c.sizeof(meta))
        dev_scores = self.buffer("scores", c.sizeof(scores))
        check(self.upload(dev_board, board, c.sizeof(board)), "cuMemcpyHtoD board")
        check(self.upload(dev_meta, meta, c.sizeof(meta)), "cuMemcpyHtoD metadata")
        check(self.upload(dev_scores, scores, c.sizeof(scores)), "cuMemcpyHtoD scores")
        params = (Ptr * 3)(c.addressof(dev_board), c.addressof(dev_meta), c.addressof(dev_scores))
        check(self.event_record(self.start, None), "cuEventRecord start")
        check(self.launch(self.kernel, len(jobs), tiles, 1, BLOCK_SIZE, 1, 1, 0, None, params, None), "cuLaunchKernel")
        check(self.event_record(self.end, None), "cuEventRecord end")
        check(self.download(scores, dev_scores, c.sizeof(scores)), "cuMemcpyDtoH")
        check(self.event_sync(self.end), "cuEventSynchronize")
        elapsed = c.c_float()
        check(self.event_time(c.byref(elapsed), self.start, self.end), "cuEventElapsedTime")
        return {"scores": [0 if score == UNSCORED else score for score in scores], "gpuMs": elapsed.value}

    def close(self):
        for pointer, _ in self.buffers.values():
            self.free(pointer)
        if self.start:
            self.event_free(self.start)
        if self.end:
            self.event_free(self.end)
        if self.module:
            self.unload(self.module)
        if self.context:
            self.destroy(self.context)


def serve():
    gpu = CudaRanker()
    try:
        started = time.perf_counter()
        probe = gpu.rank([{"height": 1, "width": 1, "index": 0, "stone": 1, "flags": 0, "cells": [1]}])
        if len(probe["scores"]) != 1 or probe["gpuMs"] <= 0:
            raise RuntimeError("CUDA kernel probe returned an invalid result")
        print(json.dumps({"type": "ready", "device": gpu.device_name, "probeMs": probe["gpuMs"],
                          "elapsedMs": (time.perf_counter() - started) * 1000}), flush=True)
        for line in sys.stdin:
            try:
                data = json.loads(line)
                print(json.dumps(gpu.rank(data["jobs"])), flush=True)
            except (ValueError, RuntimeError, TypeError, KeyError) as error:
                print(json.dumps({"error": str(error)}), flush=True)
    finally:
        gpu.close()


if __name__ == "__main__":
    try:
        serve()
    except (OSError, RuntimeError, AttributeError) as error:
        print(f"Caro CUDA: {error}", file=sys.stderr)
        sys.exit(1)
