import { localizeError, t } from './i18n'
import { invoke, isTauri } from '@tauri-apps/api/core'

export type Encoding = 'utf8' | 'utf8-bom' | 'cp932'
export type Ending = 'lf' | 'crlf'
export type Format = { encoding: Encoding; ending: Ending }
export type Opened = {
  path: string
  text: string
  format: Format
  revision: string
  elapsedMs: number
  bytes: number
}
export type NativeError = { kind: string; message: string; revision?: string | null }
export const encodingNames: Record<Encoding, string> = {
  utf8: 'UTF-8', 'utf8-bom': 'UTF-8 BOM', cp932: 'CP932',
}
export const defaultFormat: Format = { encoding: 'utf8', ending: 'lf' }
function separator(path: string) {
  return /^(?:[a-z]:|\\\\)/i.test(path) ? '\\' : '/'
}
export const fileName = (path: string) => path.split(separator(path)).filter(Boolean).at(-1) ?? path
export const desktop = isTauri()

export function relativePath(root: string, path: string) {
  const sep = separator(root)
  return path.slice(root.length).split(sep).filter(Boolean).join('/')
}

export function parentPaths(root: string, path: string) {
  const sep = separator(root)
  const parts = relativePath(root, path).split('/').filter(Boolean).slice(0, -1)
  let prefix = root.endsWith(sep) ? root.slice(0, -1) : root
  return parts.map(part => { prefix += sep + part; return prefix })
}

export const readClipboard = () =>
  desktop ? native<string>('clipboard_read') : navigator.clipboard.readText()

export const writeClipboard = (text: string) =>
  desktop ? native<void>('clipboard_write', { text }) : navigator.clipboard.writeText(text)

export function nativeError(error: unknown): NativeError {
  if (typeof error === 'object' && error !== null && 'kind' in error && 'message' in error
    && typeof error.kind === 'string' && typeof error.message === 'string') {
    return { kind: error.kind, message: localizeError(error.message),
      revision: 'revision' in error && typeof error.revision === 'string' ? error.revision : null }
  }
  return { kind: 'unknown', message: error instanceof Error ? error.message : String(error) }
}

export function native<T>(command: string, args?: Record<string, unknown>) {
  if (!desktop) return Promise.reject(new Error(t('この操作にはLazyFusenのデスクトップアプリが必要です')))
  return invoke<T>(command, args)
}

export const choosePaths = (kind: 'open' | 'save' | 'folder', name?: string) =>
  native<string[]>('choose_paths', { kind, name })
export const readFile = (path: string) => native<Opened>('read_file', { path })
export const writeFile = (path: string, text: string, format: Format, expected: string | null) =>
  native<string>('write_file', { path, text, format, expected })

export type Entry = { path: string; name: string; directory: boolean; hidden: boolean }
export type EntryAction = 'file' | 'folder' | 'rename' | 'trash' | 'copy' | 'move'
export type SearchHit = { path: string; relative: string; line: number | null; preview: string | null }
export type SearchResult = { hits: SearchHit[]; limited: boolean }
export const listDirectory = (path: string, showHidden: boolean) =>
  native<Entry[]>('list_directory', { path, showHidden })
export const editEntry = (action: EntryAction, args: { source?: string; directory?: string; name?: string }) =>
  native<string | null>('edit_entry', { action, ...args })
export const classifyPaths = (paths: string[]) => native<Entry[]>('classify_paths', { paths })
export function isDescendant(root: string, path: string) {
  const sep = separator(root)
  return path === root || path.startsWith(root.endsWith(sep) ? root : root + sep)
}
