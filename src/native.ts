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
export const fileName = (path: string) => path.split(/[/\\]/).at(-1) || path
export const desktop = isTauri()

export function nativeError(error: unknown): NativeError {
  if (typeof error === 'object' && error !== null && 'kind' in error && 'message' in error
    && typeof error.kind === 'string' && typeof error.message === 'string') {
    return { kind: error.kind, message: error.message,
      revision: 'revision' in error && typeof error.revision === 'string' ? error.revision : null }
  }
  return { kind: 'unknown', message: error instanceof Error ? error.message : String(error) }
}

export function native<T>(command: string, args?: Record<string, unknown>) {
  if (!desktop) return Promise.reject(new Error('この操作にはLazyFusenのデスクトップアプリが必要です'))
  return invoke<T>(command, args)
}

export const choosePaths = (kind: 'open' | 'save' | 'folder', name?: string) =>
  native<string[]>('choose_paths', { kind, name })
export const readFile = (path: string) => native<Opened>('read_file', { path })
export const writeFile = (path: string, text: string, format: Format, expected: string | null) =>
  native<string>('write_file', { path, text, format, expected })
