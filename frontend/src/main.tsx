import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/jetbrains-mono/500.css'
import '@fontsource/jetbrains-mono/600.css'
import './index.css'

// Link cũ (HashRouter) dạng /#/item/5 → /item/5
const legacy = window.location.hash
if (legacy.startsWith('#/')) {
  try {
    const target = new URL(legacy.slice(1), window.location.origin)
    if (target.origin === window.location.origin) {
      window.history.replaceState(null, '', target.pathname + target.search + target.hash)
    }
  } catch {
    // Bỏ qua hash không phải đường dẫn hợp lệ
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
