import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const runtime = fileURLToPath(new URL('../../../../.cuda-runtime/', import.meta.url))
const requirements = fileURLToPath(new URL('./requirements.txt', import.meta.url))
const localPython = fileURLToPath(new URL(process.platform === 'win32'
  ? '../../../../.cuda-venv/Scripts/python.exe' : '../../../../.cuda-venv/bin/python', import.meta.url))
const python = process.env.CARO_CUDA_PYTHON
  ?? (existsSync(localPython) ? localPython : process.platform === 'win32' ? 'python' : 'python3')
const probe = spawnSync(python, ['-c', 'import sys; print(sys.executable)'], {
  cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
})
if (probe.status !== 0) throw new Error('Set CARO_CUDA_PYTHON to a Python 3 executable with pip')
const executable = probe.stdout.trim()
if (!executable || executable.includes('\n') || !existsSync(executable)) throw new Error('Python did not report a valid executable')
mkdirSync(runtime, { recursive: true })
const installed = spawnSync(executable, [
  '-m', 'pip', 'install', '--disable-pip-version-check', '--no-deps', '--only-binary=:all:',
  '--require-hashes', '--target', runtime, '-r', requirements,
], { cwd: root, stdio: 'inherit', windowsHide: true })
if (installed.status !== 0) throw new Error('NVRTC installation failed')
writeFileSync(new URL('../../../../.cuda-runtime/python-path.txt', import.meta.url), executable + '\n')
