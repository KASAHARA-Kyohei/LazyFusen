import { StreamLanguage } from '@codemirror/language'

// Each record ends at the newline, including incomplete strings during editing.
export const jsonl = StreamLanguage.define({
  name: 'jsonl',
  token(stream) {
    if (stream.eatSpace()) return null
    if (stream.eat('"')) {
      while (!stream.eol()) {
        const char = stream.next()
        if (char === '\\') stream.next()
        else if (char === '"') return stream.match(/^[ \t]*:/, false) ? 'propertyName' : 'string'
      }
      return 'string'
    }
    if (stream.match(/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/)) return 'number'
    if (stream.match(/^(?:true|false)\b/)) return 'bool'
    if (stream.match(/^null\b/)) return 'null'
    stream.next()
    return null
  },
})
