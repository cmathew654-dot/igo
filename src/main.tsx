import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/albert-sans/400.css'
import '@fontsource/albert-sans/500.css'
import '@fontsource/albert-sans/600.css'
import '@fontsource/jetbrains-mono/400.css'
import '@fontsource/familjen-grotesk/400.css'
import '@fontsource/familjen-grotesk/600.css'
import '@fontsource-variable/inter/opsz.css' // weight + optical-size axes, so font-optical-sizing: auto has an axis to drive
import './index.css'
import './ui/linear/linear.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
