import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const branch = 'refs/heads/gh-pages'
export const shareUrl = 'https://d1vine-xyz.github.io/C-Ca-Ro/'

function git(args, input) {
  return execFileSync('git', args, {
    cwd: root, windowsHide: true, encoding: 'utf8', input, timeout: 60_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  }).trim()
}

export async function publishTunnel(origin) {
  if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/.test(origin)) throw Error('Invalid Quick Tunnel URL')
  const remote = git(['remote', 'get-url', '--push', 'origin'])
  if (!/^(?:https:\/\/github\.com\/|git@github\.com:)D1vine-xyz\/C-Ca-Ro(?:\.git)?$/i.test(remote)) {
    throw Error('Unexpected GitHub repository')
  }
  const health = await fetch(origin + '/api/caro/health', { signal: AbortSignal.timeout(9000), redirect: 'error' })
  const status = await health.json()
  if (!health.ok || status.publicUrl !== origin || status.accounts !== true || status.online !== true) {
    throw Error('Caro is not ready on this tunnel')
  }
  const previous = git(['ls-remote', '--heads', 'origin', branch]).split(/\s/)[0]
  const files = {
    '.nojekyll': '',
    'index.html': readFileSync(new URL('tunnel-page.html', import.meta.url)),
    'tunnel.json': JSON.stringify({ origin }) + '\n',
  }
  if (previous) {
    git(['fetch', '--no-tags', '--no-write-fetch-head', 'origin', branch])
    if (git(['ls-tree', '--name-only', previous]) !== Object.keys(files).join('\n')) {
      throw Error('Unexpected gh-pages contents. Refusing to replace another site.')
    }
  }
  // Build a tree with only the public files, without staging or switching the user's worktree.
  const entries = Object.entries(files).map(([name, data]) =>
    '100644 blob ' + git(['hash-object', '-w', '--stdin'], data) + '\t' + name)
  const tree = git(['mktree'], entries.join('\n') + '\n')
  if (previous && git(['rev-parse', previous + '^{tree}']) === tree) return previous
  const commit = git(['commit-tree', tree, ...(previous ? ['-p', previous] : []), '-m', 'Cập nhật địa chỉ Caro Omni'])
  git(['push', 'origin', commit + ':' + branch])
  if (!git(['ls-remote', '--heads', 'origin', branch]).startsWith(commit + '\t')) {
    throw Error('Could not verify gh-pages')
  }
  return commit
}
