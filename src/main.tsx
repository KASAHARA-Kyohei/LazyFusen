import { readSettings } from './settings'
import { setLocale, t } from './i18n'
import { createRoot } from 'react-dom/client'
import { App } from './App'

const settings = readSettings()
setLocale(settings.locale)
const root = document.getElementById('root')
if (!root) throw new Error(t('エディタの表示先がありません'))
createRoot(root).render(<App initialSettings={settings} />)
