import { expect, test } from 'vitest'
import { detectLanguage, loadLanguage } from './languages'

test('detects the supported language extensions and lazily loads them', async () => {
  const cases = {
    MD: 'Markdown', jsx: 'JavaScript', tsx: 'TypeScript', py: 'Python', rs: 'Rust',
    json: 'JSON', html: 'HTML', css: 'CSS', yml: 'YAML', sql: 'SQL', txt: 'Plain Text',
  }
  for (const [extension, expected] of Object.entries(cases)) {
    const language = detectLanguage(`付箋.${extension}`)
    expect(language).toBe(expected)
    if (language !== 'Plain Text') expect(await loadLanguage(language)).toBeDefined()
  }
})
