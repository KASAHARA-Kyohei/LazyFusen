import type { Extension } from '@codemirror/state'

const languages = [
  { name: 'Markdown', suffix: ['md', 'markdown', 'mdown'], load: () => import('@codemirror/lang-markdown').then(m => m.markdown()) },
  { name: 'JavaScript', suffix: ['js', 'jsx', 'mjs', 'cjs'], load: () => import('@codemirror/lang-javascript').then(m => m.javascript({ jsx: true })) },
  { name: 'TypeScript', suffix: ['ts', 'tsx', 'mts', 'cts'], load: () => import('@codemirror/lang-javascript').then(m => m.javascript({ typescript: true, jsx: true })) },
  { name: 'Python', suffix: ['py', 'pyw'], load: () => import('@codemirror/lang-python').then(m => m.python()) },
  { name: 'Rust', suffix: ['rs'], load: () => import('@codemirror/lang-rust').then(m => m.rust()) },
  { name: 'JSON', suffix: ['json', 'jsonc'], load: () => import('@codemirror/lang-json').then(m => m.json()) },
  { name: 'JSONL', suffix: ['jsonl', 'ndjson'], load: () => import('./jsonl').then(m => m.jsonl) },
  { name: 'HTML', suffix: ['html', 'htm'], load: () => import('@codemirror/lang-html').then(m => m.html()) },
  { name: 'CSS', suffix: ['css'], load: () => import('@codemirror/lang-css').then(m => m.css()) },
  { name: 'YAML', suffix: ['yaml', 'yml'], load: () => import('@codemirror/lang-yaml').then(m => m.yaml()) },
  { name: 'SQL', suffix: ['sql'], load: () => import('@codemirror/lang-sql').then(m => m.sql()) },
] as const satisfies readonly { name: string; suffix: readonly string[]; load: () => Promise<Extension> }[]

export const plainText = 'Plain Text'
export const languageNames = [plainText, ...languages.map(language => language.name)]

export function detectLanguage(name: string) {
  const suffix = name.toLowerCase().split('.').at(-1)
  return languages.find(language => language.suffix.some(item => item === suffix))?.name ?? plainText
}

export function loadLanguage(name: string): Promise<Extension> {
  return languages.find(language => language.name === name)?.load() ?? Promise.resolve([])
}
