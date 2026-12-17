import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useStore } from './lib/store.ts'
import { useUI } from './lib/ui.ts'
import { isTextEntry } from './lib/viewport.ts'

// Upgrade any earlier demo cards in localStorage so World Card Designs show up automatically
;(() => {
  const s = useStore.getState()
  const patches: Record<string, { designId: string; network: 'visa' | 'mastercard'; name?: string }> = {
    'demo-cc-1': { designId: 'bca-everyday', network: 'visa' },
    'demo-cc-2': { designId: 'mandiri-skyz', network: 'mastercard', name: 'Mandiri Skyz Titanium' },
    'demo-db-1': { designId: 'blu-bca', network: 'mastercard', name: 'bluCard Utama' },
  }
  for (const c of s.cards) {
    const p = patches[c.id]
    if (p && !c.designId) {
      s.update('cards', c.id, p)
    }
  }
})()

// Auto-reload when a new Cloudflare/GitHub deployment updates the PWA Service Worker
if ('serviceWorker' in navigator) {
  // Kunjungan pertama juga memicu controllerchange; itu bukan pembaruan, jadi tidak perlu muat ulang.
  let hadController = Boolean(navigator.serviceWorker.controller)
  let refreshing = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) {
      hadController = true
      return
    }
    if (refreshing) return
    refreshing = true
    // Jangan muat ulang saat pengguna sedang mengisi form; tunggu selesai atau aplikasi ditinggal.
    const busy = () =>
      document.visibilityState === 'visible' &&
      (useUI.getState().sheet !== null || document.querySelector('[role="dialog"]') !== null || isTextEntry(document.activeElement))
    const tryReload = () => {
      if (busy()) window.setTimeout(tryReload, 1500)
      else window.location.reload()
    }
    tryReload()
  })
  window.addEventListener('load', () => {
    navigator.serviceWorker.getRegistration().then((reg) => {
      reg?.update()
    })
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      navigator.serviceWorker.getRegistration().then((reg) => reg?.update())
    }
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
