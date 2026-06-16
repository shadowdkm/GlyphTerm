import { createRoot } from 'react-dom/client'
import App from './App'
import '@xterm/xterm/css/xterm.css'
import './styles.css'

// NOTE: deliberately not wrapped in React.StrictMode. StrictMode double-invokes
// mount effects in dev, which would spawn/kill a PTY per terminal twice and race
// the create/kill IPC, leaving the visible terminal bound to a dead PTY.
createRoot(document.getElementById('root')!).render(<App />)
