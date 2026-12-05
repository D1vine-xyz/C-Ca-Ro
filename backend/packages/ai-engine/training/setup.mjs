import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const saved = new URL('../../../../.cuda-runtime/python-path.txt', import.meta.url)
const python = process.env.CARO_CUDA_PYTHON || (existsSync(saved) && readFileSync(saved,'utf8').trim()) || 'python'
const run = spawnSync(python, [fileURLToPath(new URL('./setup.py', import.meta.url))], { stdio:'inherit', windowsHide:true })
if (run.error) throw run.error
process.exitCode = run.status ?? 1
