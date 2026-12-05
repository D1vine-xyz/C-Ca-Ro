"""Install the pinned Windows CUDA engine and apply our trained CARO5 policy delta."""
import hashlib
import json
from pathlib import Path
import shutil
import struct
import sys
import urllib.request
import zipfile

HERE = Path(__file__).resolve().parent
CACHE = HERE.parents[3] / ".cuda-runtime"
ENGINE = CACHE / "alphagomoku"
RELEASE = "https://github.com/MaciejKozarzewski/AlphaGomoku/releases/download/v5.9.3/"
ENGINE_HASH = "b80ba76f2cbc2960100fc6830a57f10c957e3566c0006f771fc75d441bc65ae1"

def obtain(url, file, digest):
    def verified(path):
        if not path.is_file():
            return False
        with path.open("rb") as stream:
            return hashlib.file_digest(stream, "sha256").hexdigest() == digest
    if not verified(file):
        partial = file.with_suffix(".part")
        with urllib.request.urlopen(url, timeout=90) as response, partial.open("wb") as out:
            shutil.copyfileobj(response, out)
        if not verified(partial):
            raise ValueError("Download checksum mismatch: " + file.name)
        partial.replace(file)
    return zipfile.ZipFile(file)

def setup():
    if sys.platform != "win32":
        raise SystemExit("The pinned AlphaGomoku CUDA package requires Windows x64.")
    ENGINE.mkdir(parents=True, exist_ok=True)
    with obtain(RELEASE+"AlphaGomoku_windows.zip", CACHE/"AlphaGomoku-5.9.3.zip", ENGINE_HASH) as package:
        package.extractall(ENGINE)
    for pkg,ver,digest in [
        ("nvidia-cublas","13.7.0.27","15d3963ae9de7292348ced320c849ff27f76b0f433b81589e9eb87f5407841c9"),
        ("nvidia-cuda-runtime","13.4.92","08dca5e4aba480c2fd5b55075c0fa71b84ef9dcf0521f2d58baa14a803a7311c"),
    ]:
        with urllib.request.urlopen(f"https://pypi.org/pypi/{pkg}/{ver}/json",timeout=30) as response:
            entry = next(a for a in json.load(response)["urls"] if a["filename"].endswith("win_amd64.whl"))
        with obtain(entry["url"],CACHE/entry["filename"],digest) as wheel:
            for name in wheel.namelist():
                if name.lower().endswith(".dll"):
                    with wheel.open(name) as source, (ENGINE/Path(name).name).open("wb") as out:
                        shutil.copyfileobj(source,out)
    config = json.loads((ENGINE/"config.json").read_text())
    config["protocol"] = "extended_gomocup"
    config["devices"] = [{"device":"CUDA:0","batch_size":12}]
    network = ENGINE/"networks"/config["conv_networks"]["caro5"]
    data = bytearray(network.read_bytes())
    tune = json.loads((HERE/"policy-delta.json").read_text())
    if hashlib.sha256(data).hexdigest() != tune["sourceSha256"]:
        raise ValueError("Unexpected source network")
    header,end = json.JSONDecoder().raw_decode(data.decode("latin1"))
    weights = header["model"]["nodes"][tune["node"]]["layer"]["weights"]["param"]
    assert weights["shape"] == [1,1,1,128] and len(tune["delta"])==128
    offset = end+1+weights["binary_offset"]
    base = struct.unpack_from("<128f",data,offset)
    struct.pack_into("<128f",data,offset,*(w+d for w,d in zip(base,tune["delta"])))
    target = network.with_name("caro5-omni.bin")
    target.write_bytes(data)
    config["conv_networks"]["caro5"] = target.name
    (ENGINE/"omni.json").write_text(json.dumps(config,indent=2))
    print("AlphaGomoku 5.9.3 CUDA ready:",ENGINE)

if __name__ == "__main__":
    setup()
