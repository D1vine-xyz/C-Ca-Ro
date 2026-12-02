import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import type { CudaJob, CudaRanking } from '@caro/ai-engine/cuda'

const readySchema = z.object({ type: z.literal('ready'), device: z.string().min(1), probeMs: z.number().positive() })
const rankSchema = z.strictObject({ scores: z.array(z.int()), gpuMs: z.number().nonnegative() })
const failureSchema = z.strictObject({ error: z.string() })

export async function openCuda() {
  const directory = fileURLToPath(new URL('../native/', import.meta.url))
  const localPython = fileURLToPath(new URL(process.platform === 'win32'
    ? '../../../../.cuda-venv/Scripts/python.exe' : '../../../../.cuda-venv/bin/python', import.meta.url))
  const savedPythonPath = new URL('../../../../.cuda-runtime/python-path.txt', import.meta.url)
  const configuredPython = existsSync(savedPythonPath) ? readFileSync(savedPythonPath, 'utf8').trim() : undefined
  const executable = process.env.CARO_CUDA_PYTHON
    ?? configuredPython
    ?? (existsSync(localPython) ? localPython : process.platform === 'win32' ? 'python' : 'python3')
  const child = spawn(executable, ['-B', '-u', 'worker.py'], { cwd: directory, windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
  let failure: Error | undefined
  child.on('error', (error) => { failure = error })
  child.stdin.on('error', (error) => { failure ??= error })

  async function read(timeoutMs: number): Promise<unknown> {
    let timer: NodeJS.Timeout | undefined
    try {
      const incoming = await Promise.race([
        lines.next(),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('CUDA worker timeout')), timeoutMs)
        }),
      ])
      if (incoming.done) throw failure ?? new Error('CUDA worker disconnected')
      return JSON.parse(incoming.value) as unknown
    } catch (error) {
      child.kill()
      throw error
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  const ready = readySchema.safeParse(await read(30_000))
  if (!ready.success) {
    child.kill()
    throw new Error('CUDA worker did not confirm its device and kernel probe')
  }

  async function rank(jobs: readonly CudaJob[]): Promise<CudaRanking> {
    if (failure || child.exitCode !== null || child.killed) throw failure ?? new Error('CUDA worker is unavailable')
    child.stdin.write(JSON.stringify({ jobs }) + '\n')
    const value = await read(8_000)
    const error = failureSchema.safeParse(value)
    if (error.success) throw new Error(error.data.error)
    return rankSchema.parse(value)
  }

  return {
    device: ready.data.device,
    probeMs: ready.data.probeMs,
    rank,
    available: () => !failure && child.exitCode === null && !child.killed,
    close: () => child.stdin.end(),
  }
}
