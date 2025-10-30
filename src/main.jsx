import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './App.css'
import App from './App.jsx'
import Chapter04 from './Chapter04.jsx'


createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* <App /> */}
  <Chapter04  />
  </StrictMode>,
)
