import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { HelmetProvider } from 'react-helmet-async'

// React 19 hoists Helmet metadata natively. Remove only the build-time shell
// tags before mounting so they do not remain as duplicate/stale descriptions.
document.querySelectorAll('[data-seo-shell]').forEach(tag => tag.remove())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HelmetProvider><App /></HelmetProvider>
  </StrictMode>,
)
