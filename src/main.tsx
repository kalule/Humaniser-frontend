import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import './index.css'
import App from './App'

const root = document.getElementById('root')
if (!root) throw new Error('Root element not found')

const app = (
  <StrictMode>
    <App />
  </StrictMode>
)
// "/" is served prerendered (home.html): hydrate that markup so the page is not torn down and painted again.
// Every other route arrives as an empty shell and renders normally.
if (root.hasChildNodes() && window.location.pathname === '/') hydrateRoot(root, app)
else createRoot(root).render(app)

// Register service worker for offline support (production only)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // SW registration failure is non-fatal
    })
  })
}

// Register service worker for offline support (SA: low-connectivity resilience)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // SW registration failure is non-fatal — app continues working
    })
  })
}
