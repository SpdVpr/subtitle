'use client'
import { useSite } from '@/i18n/client'

import { useRouter } from 'next/navigation'
import { passMedia } from '@/lib/media-transfer'
import { useEffect, useRef, useState } from 'react'
import { useDropzone } from 'react-dropzone'
import { FileArchive, FileText, FolderOpen, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { subtitleArchive } from '@/lib/subtitle-archive'
import { subtitleInput, isSubtitleZip } from '@/lib/subtitle-input'
import { track } from '@/lib/traffic/client'
import { cn } from '@/lib/utils'

interface FileUploadProps {
  onFileSelect: (file: File) => Promise<boolean>
  selectedFile: File | null
  onFileRemove: () => void
  disabled?: boolean
  locale: 'en' | 'cs'
  fallbackEncoding?: string
  title?: string
  secondary?: boolean
  mediaTarget?:string
  mediaModel?:'standard'|'premium'
  mediaVariant?:string
  compactLabel?: string
  onBrowse?: () => void
  count: number | null
}

type Choices = Awaited<ReturnType<typeof subtitleArchive>>

export function FileUpload({ onFileSelect, selectedFile, onFileRemove, disabled, locale, count, title, fallbackEncoding, compactLabel, onBrowse, secondary, mediaTarget, mediaModel, mediaVariant }: FileUploadProps) {
  const { tr, localPath } = useSite()
  const router = useRouter()
  const next=!!onBrowse
  const awaiting=useRef(false)
  const [media,setMedia]=useState<File>()

  const cs = locale === 'cs'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [choices, setChoices] = useState<Choices>([])

  async function choose(input: File | Choices[number]) {
    setBusy(true)
    setError('')
    setMedia(undefined)
    try {
      let file: File
      if ('read' in input) {
        file = await input.read()
      } else if (await isSubtitleZip(input)) {
        const { subtitleArchive } = await import('@/lib/subtitle-archive')
        const entries = await subtitleArchive(input)
        if (entries.length > 1) {
          if(next)track('continue_archive')
          setChoices(entries)
          return
        }
        file = await entries[0].read()
      } else {
        file = input
      }
      if (!await onFileSelect(await subtitleInput(file, fallbackEncoding))) throw new Error('invalid')
      if (input !== file) track('archive_select')
      setChoices([])
    } catch (failure) {
      const code = failure instanceof Error ? failure.message : ''
      if(code==='media' && input instanceof File) {
        if(next)track('continue_media')
        setMedia(input)
        track('generation_offer',{from:'translator'})
        return
      }
      if(next)track('continue_invalid',{reason:['size','many','empty','encoding','format','invalid','archive','image'].includes(code)?code:'other'})
      track('upload_error', { reason: ['size','many','empty','format','invalid','media','image','encoding','archive'].includes(code) ? code : 'other' })
      const messages: Record<string, string> = {
        media: tr('This is a media file. Look for an SRT or ZIP in Downloads.'),
        archive: tr('Extract this archive first, then choose the subtitle file inside.'),
        image: tr('These subtitles are images. Choose a text version such as SRT.'),
        encoding: tr('Choose the source language and try again, or save your subtitles as UTF-8.'),
        size: cs ? 'Vyberte soubor do 10 MB.' : tr('Choose a file up to 10 MB.'),
        many: cs ? 'V archivu je přes 200 titulků. Vyberte menší ZIP.' : tr("More than 200 subtitles in this archive. Choose a smaller ZIP."),
        empty: cs ? 'ZIP neobsahuje podporované titulky.' : tr("No supported subtitles found in this ZIP."),
        format: cs ? 'Vyberte titulky, třeba SRT, VTT nebo ZIP.' : tr('Choose a subtitle file such as SRT, VTT or ZIP.'),
        invalid: cs ? 'Soubor neobsahuje čitelné titulky s časováním.' : tr("No readable, timed subtitles in this file."),
      }
      setError(messages[failure instanceof Error ? failure.message : ''] ||
        (cs ? 'Soubor nelze otevřít. Zkuste ho nejdřív rozbalit.' : tr("Cannot open this file. Try extracting it first.")))
    } finally {
      setBusy(false)
    }
  }

  // Some phone file pickers hide .srt files when filtered by MIME type.
  const { getRootProps, getInputProps, isDragActive, open, inputRef } = useDropzone({
    multiple: false, noClick: true, noKeyboard: true, disabled: disabled || busy,
    onDrop: files => {
      awaiting.current=false
      if(next)track(files.length===1?'continue_selected':'continue_invalid')
      if (files.length === 1) void choose(files[0])
      else setError(cs ? 'Vyberte jeden soubor.' : tr("Choose one file at a time."))
    },
  })

  useEffect(()=>{
    const input=inputRef.current
    if(!next||!input)return
    function cancel(){
      if(awaiting.current)track('continue_cancel')
      awaiting.current=false
    }
    input.addEventListener('cancel',cancel)
    return ()=>input.removeEventListener('cancel',cancel)
  },[next,inputRef,choices.length,selectedFile])

  if (selectedFile) return (
    <div className="flex items-center gap-3 rounded-xl border bg-muted/40 py-2 pl-3 pr-1 sm:p-4">
      <FileText className="h-6 w-6 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        {title && <p className="text-sm font-semibold [overflow-wrap:anywhere]">{title}</p>}
        <p className="line-clamp-2 text-sm [overflow-wrap:anywhere] sm:text-base">{selectedFile.name}</p>
        <p className="text-xs text-muted-foreground">
          {(selectedFile.size / 1024).toFixed(1)} {tr("KB ·")} {cs ? 'Počet titulků ' + count : count + (' ' + tr("subtitles"))}
        </p>
      </div>
      <Button variant="ghost" type="button" aria-label={cs ? 'Odebrat soubor' : tr("Remove file")}
        className="h-11 w-11 shrink-0 p-0" onClick={onFileRemove} disabled={disabled}>
        <X className="h-5 w-5" />
      </Button>
    </div>
  )

  return (
    <div aria-busy={busy}>
      {choices.length > 0 ? (
        <div className="rounded-xl border p-3">
          <div className="flex items-center gap-2">
            <FileArchive className="h-5 w-5 shrink-0 text-primary" />
            <strong className="flex-1 text-sm">{cs ? 'Vyberte titulky ze ZIPu' : tr("Choose subtitles from the ZIP")}</strong>
            <Button type="button" className="h-11 w-11 p-0" variant="ghost" disabled={busy}
              aria-label={cs ? 'Zavřít ZIP' : tr("Close ZIP")} onClick={() => { setChoices([]); setError('') }}><X /></Button>
          </div>
          <div className="max-h-56 divide-y overflow-y-auto">
            {choices.map(entry => <button key={entry.name} type="button" disabled={busy}
              onClick={() => choose(entry)} className="block min-h-12 w-full py-2 text-left text-sm [overflow-wrap:anywhere] hover:bg-muted">
              {entry.name}
            </button>)}
          </div>
        </div>
      ) : (
        <div {...getRootProps()}>
          <input {...getInputProps()} />
          {compactLabel ? <Button type="button" variant={secondary?'outline':'default'} disabled={disabled || busy} className="h-auto min-h-11 w-full gap-2 whitespace-normal rounded-xl"
            onClick={()=>{awaiting.current=true;onBrowse?.();open()}}>
            <Upload size={17} className="shrink-0"/>{busy ? tr('Opening…') : compactLabel}
          </Button> : <button type="button" disabled={disabled || busy} onClick={open}
            className={cn('sb-drop', isDragActive && 'is-dragging')}>
            <Upload size={30} strokeWidth={1.7} />
            <strong>{tr('Drop a subtitle file here')}</strong>
            <small>{tr("SRT, VTT, ASS, SSA, SUB, SBV, TXT, ZIP · 10 MB")}</small>
            <span className="sb-primary">{busy ? tr('Opening…') : tr('Choose subtitles')}</span>
          </button>}
        </div>
      )}
      {media && <div className="mt-3 space-y-3 rounded-xl border bg-muted/40 p-3 text-start">
        <p role="status" className="text-sm">{tr('This file contains media. Create subtitles from the audio without choosing the file again.')}</p>
        <Button type="button" className="h-auto min-h-11 w-full whitespace-normal rounded-xl" onClick={()=>{
          const p=new URLSearchParams({from:'translator'})
          if(mediaTarget)p.set('targetLanguage',mediaTarget)
          if(mediaModel)p.set('translationModel',mediaModel)
          if(mediaVariant)p.set('targetVariant',mediaVariant)
          passMedia(media)
          track('generation_click',{from:'translator'})
          router.push(localPath('/generate-subtitles?'+p))
        }}>{tr('Create subtitles from video')}</Button>
        <p className="text-xs text-muted-foreground">{tr('Video stays on your device. Only audio is sent after you confirm.')}</p>
      </div>}
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  )
}
