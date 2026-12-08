import { createRoot } from 'react-dom/client'
import { SystemBars, SystemBarsStyle } from '@capacitor/core'
import { RootApp } from './root-app'
import { hydrate } from './model'
import { nativeApp } from './mobile-server'
import './style.css'
import './play-layout.css'
import './mobile.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing app root')
if (nativeApp) {
  document.documentElement.dataset.caroPlatform = 'native'
  void SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => {})
}
createRoot(root).render(<RootApp />)
void hydrate()

if (import.meta.env.PROD && !nativeApp && document.documentElement.dataset.caroCompute !== 'cuda' && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register(new URL('./sw.js', document.baseURI))
    .catch(() => { document.documentElement.dataset.offlineCache = 'unavailable' })
  void navigator.serviceWorker.ready.then(() => { document.documentElement.dataset.offlineCache = 'ready' })
}
