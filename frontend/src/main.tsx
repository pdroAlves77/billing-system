import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { createDemoClient } from './demoClient'
import { localClient } from './localClient'
import './styles.css'

const publicDemo = import.meta.env.MODE === 'demo'
const client = publicDemo ? createDemoClient() : localClient

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App client={client} publicDemo={publicDemo} />
  </StrictMode>,
)
