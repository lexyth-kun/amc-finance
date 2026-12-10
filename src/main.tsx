import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useStore } from './lib/store.ts'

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
  let refreshing = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return
    refreshing = true
    window.location.reload()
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
