import { createRoot } from 'react-dom/client'
import '@fontsource-variable/hanken-grotesk'
import './style.css'
import { App } from './App.tsx'
if (import.meta.env.PROD) navigator.serviceWorker?.register('./sw.js').catch(() => {}) // opens without a connection
createRoot(document.getElementById('root')!).render(<App />)
