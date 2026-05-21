import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { useModuleRegistryStore } from './store/moduleRegistryStore'

// Sync module registry from server — fire-and-forget, runs in background
useModuleRegistryStore.getState().syncModulesFromServer();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
