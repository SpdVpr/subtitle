import JSZip from 'jszip'

const LIMIT = 10 * 1024 * 1024

// Only inflate the chosen subtitle. Cap the actual bytes rather than trusting ZIP metadata.
function extract(entry: JSZip.JSZipObject): Promise<File> {
  const file = entry as JSZip.JSZipObject & {
    internalStream(type: 'uint8array'): JSZip.JSZipStreamHelper<Uint8Array>
  }
  return new Promise((resolve, reject) => {
    const stream = file.internalStream('uint8array')
    const parts: BlobPart[] = []
    let size = 0
    stream.on('data', chunk => {
      size += chunk.length
      if (size > LIMIT) {
        stream.pause()
        reject(new Error('size'))
        return
      }
      parts.push(new Uint8Array(chunk))
    }).on('error', reject).on('end', () => {
      const name = entry.name.split(/[\\/]/).pop() || 'subtitles.srt'
      resolve(new File(parts, name, { type: 'text/plain' }))
    }).resume()
  })
}

export async function subtitleArchive(archive: File) {
  if (archive.size > LIMIT) throw new Error('size')
  const zip = await JSZip.loadAsync(await archive.arrayBuffer())
  let entries = Object.values(zip.files).filter(entry =>
    !entry.dir && !/(^|[\\/])(__MACOSX[\\/]|[.])/.test(entry.name) &&
    /\.(srt|vtt|ass|ssa|sub|sbv|txt)$/i.test(entry.name))
  // Many releases include readme.txt next to the subtitles.
  if (entries.some(entry => !/\.txt$/i.test(entry.name))) {
    entries = entries.filter(entry => !/\.txt$/i.test(entry.name) || /\.(srt|vtt|ass|ssa|sub|sbv)\.txt$/i.test(entry.name))
  }
  if (!entries.length) throw new Error('empty')
  if (entries.length > 200) throw new Error('many')
  let total = 0
  return entries.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map(entry => ({ name: entry.name, read: async () => {
      if (total >= 64 * 1024 * 1024) throw Error('size')
      const file = await extract(entry)
      total += file.size
      if (total > 64 * 1024 * 1024) throw Error('size')
      return file
    } }))
}
