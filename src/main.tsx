import { createRoot } from 'react-dom/client'
import { App } from './App'

const root = document.getElementById('root')
if (!root) throw new Error('エディタの表示先がありません')
createRoot(root).render(<App />)
