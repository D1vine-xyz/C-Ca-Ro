import { createRoot } from 'react-dom/client'
import { App } from './app'
import { hydrate } from './model'
import './style.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing app root')
createRoot(root).render(<App />)
void hydrate()

if (import.meta.env.PROD && document.documentElement.dataset.caroCompute !== 'cuda' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(new URL('./sw.js', document.baseURI))
    .catch(() => { document.documentElement.dataset.offlineCache = 'unavailable' })
  void navigator.serviceWorker.ready.then(() => { document.documentElement.dataset.offlineCache = 'ready' })
}
