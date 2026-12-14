import { syntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { highlightTree, tags, tagHighlighter } from '@lezer/highlight'
import { expect, test } from 'vitest'
import { detectLanguage, loadLanguage } from './languages'

test('detects the supported language extensions and lazily loads them', async () => {
  const cases = {
    MD: 'Markdown', jsx: 'JavaScript', tsx: 'TypeScript', py: 'Python', rs: 'Rust',
    json: 'JSON', JSONL: 'JSONL', ndjson: 'JSONL', html: 'HTML', css: 'CSS', yml: 'YAML', sql: 'SQL', txt: 'Plain Text',
  }
  for (const [extension, expected] of Object.entries(cases)) {
    const language = detectLanguage(`付箋.${extension}`)
    expect(language).toBe(expected)
    if (language !== 'Plain Text') expect(await loadLanguage(language)).toBeDefined()
  }
})

test('JSONL highlights independent records even after an unfinished string', async () => {
  const state = EditorState.create({
    doc: String.raw`{"途中":"未完

{"名前" : "a\"b","値":[-1.5e+2,true,false,null]}
42`,
    extensions: [await loadLanguage('JSONL')],
  })
  const highlighter = tagHighlighter([
    { tag: tags.propertyName, class: 'key' }, { tag: tags.string, class: 'text' },
    { tag: tags.number, class: 'number' }, { tag: tags.bool, class: 'bool' },
    { tag: tags.null, class: 'null' },
  ])
  const tokens: string[] = []
  highlightTree(syntaxTree(state), highlighter, (from, to, style) => {
    tokens.push(style + ':' + state.sliceDoc(from, to))
  })
  expect(tokens).toEqual([
    'key:"途中"', 'text:"未完', 'key:"名前"', 'text:"a\\"b"', 'key:"値"',
    'number:-1.5e+2', 'bool:true', 'bool:false', 'null:null', 'number:42',
  ])
})
