import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AuthGate } from './components/Auth'
import Starscape from './components/Starscape'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Starscape />
    <AuthGate>{(user) => <App user={user} />}</AuthGate>
  </StrictMode>,
)
