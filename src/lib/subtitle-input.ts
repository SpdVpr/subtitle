// Mobile download managers can add ".txt", remove a suffix or rename a copy.
// Only accept text matching the timing syntax of a supported subtitle format.
const limit = 10 * 1024 * 1024

export async function isSubtitleZip(file: File) {
  if (/\.zip$/i.test(file.name)) return true
  const head = new Uint8Array(await file.slice(0,4).arrayBuffer())
  return head[0] === 80 && head[1] === 75 && head[2] === 3 && head[3] === 4
}

export async function subtitleInput(file: File, fallbackEncoding?: string) {
  if (/^(video|audio)\//.test(file.type) && !/\.(srt|vtt|ass|ssa|sub|sbv|txt)$/i.test(file.name) ||
      /\.(mp4|m4v|mov|avi|mkv|wmv|webm|mp3|flac|m4a|aac|ogg|opus|wav)$/i.test(file.name)) throw Error('media')
  if (/\.(rar|7z|tar|gz)$/i.test(file.name)) throw Error('archive')
  if (/\.(sup|idx)$/i.test(file.name)) throw Error('image')
  if (file.size > limit) throw Error('size')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1 && bytes[3] === 186) throw Error('image')
  const encoding = bytes[0] === 255 && bytes[1] === 254 ? 'utf-16le'
    : bytes[0] === 254 && bytes[1] === 255 ? 'utf-16be' : 'utf-8'
  if (encoding === 'utf-8' && bytes.includes(0)) throw Error('format')
  let text: string
  try { text = new TextDecoder(encoding, { fatal: true }).decode(bytes) }
  catch {
    // Use a legacy character set only when the user explicitly chose the source language.
    if (!fallbackEncoding || encoding !== 'utf-8') throw Error('encoding')
    try { text = new TextDecoder(fallbackEncoding, { fatal: true }).decode(bytes) }
    catch { throw Error('encoding') }
  }
  text = text.replace(/\r\n?/g, '\n').trim()
  if (!text || text.includes('\0')) throw Error('invalid')
  const ext = /^WEBVTT\b/.test(text) ? 'vtt'
    : /^\[Events\][ \t]*$/m.test(text) && /^Dialogue:/m.test(text) ? (/\.ssa$/i.test(file.name) ? 'ssa' : 'ass')
    : /^\{\d+\}\{\d+\}.+/m.test(text) ? 'sub'
    : /^\d+:\d\d:\d\d[.,]\d{3},\d+:\d\d:\d\d[.,]\d{3}/m.test(text) ? 'sbv'
    : /^\d+[ \t]*\n[ \t]*\d\d:\d\d:\d\d[.,]\d{3}[ \t]*-->/m.test(text) ? 'srt'
    : /^[ \t]*(?:\d\d:)?\d\d:\d\d[.,]\d{3}[ \t]*-->/m.test(text) ? 'vtt' : ''
  if (!ext) throw Error(/\.(srt|vtt|ass|ssa|sub|sbv|txt)$/i.test(file.name) ? 'invalid' : 'format')
  const base = file.name.replace(/\.(srt|vtt|ass|ssa|sub|sbv|txt)(?:\s*\(\d+\))?(?:\.txt)?$/i, '')
  const normalized = new File([text], (base || 'subtitles') + '.' + ext, { type: 'text/plain', lastModified: file.lastModified })
  if (normalized.size > limit) throw Error('size')
  return normalized
}
