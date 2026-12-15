'use client'
import { useSite } from '@/i18n/client'

import { useState, useEffect } from 'react'
import { Monitor, Share2, Smartphone, Tv } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { track, type TrafficProps } from '@/lib/traffic/client'
import type { TranslationResult } from '@/types/subtitle'

type Props = {
  outcome?: () => TrafficProps
  result: TranslationResult
  locale: 'cs' | 'en'
}

export function MobileResult({ result, locale, outcome }: Props) {
  const { tr, localPath } = useSite()

  const cs = locale === 'cs'
  const [shareError, setShareError] = useState(false)
  const [destination, setDestination] = useState('')
  const name = result.translatedFileName || 'translated.srt'
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => {
    setFile(null)
    if (!result.translatedContent || !navigator.share || !navigator.canShare) return
    try {
      const file = new File([result.translatedContent], name, { type: 'text/plain' })
      if (navigator.canShare({ files: [file] })) setFile(file)
    } catch { /* The ordinary download remains available. */ }
  }, [name, result.translatedContent])

  const share = async () => {
    if (!file) return
    setShareError(false)
    try {
      await navigator.share({ files: [file] })
      track('subtitle_share', outcome?.())
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) setShareError(true)
    }
  }

  return (
    <div className="space-y-3">
      {file && <Button variant="outline" className="h-12 w-full gap-2 rounded-xl" onClick={share}>
        <Share2 className="h-4 w-4" />{cs ? 'Sdílet soubor' : tr("Share file")}
      </Button>}
      {shareError && <p role="alert" className="text-sm">{cs ? 'Sdílení se nezdařilo. Stáhněte SRT a otevřete ho ze souborů.' : tr("Sharing failed. Download the SRT and open it from Files.")}</p>}
      <div className="rounded-xl border p-3">
        <p className="mb-2 text-sm font-medium">{cs ? 'Jak titulky použít' : tr("How to use your subtitles")}</p>
        <div className="grid grid-cols-3 gap-1">
          {([
            ['phone', Smartphone, cs ? 'Telefon' : tr('Phone')],
            ['computer', Monitor, cs ? 'Počítač' : tr('Computer')],
            ['tv', Tv, 'TV'],
          ] as const).map(([id, Icon, text]) => <button key={id} type="button" aria-pressed={destination === id}
            onClick={() => {
              if (destination !== id) track('subtitle_help', { device: id })
              setDestination(destination === id ? '' : id)
            }}
            className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg bg-muted text-xs font-medium aria-pressed:bg-primary aria-pressed:text-primary-foreground">
            <Icon className="h-4 w-4" />{text}
          </button>)}
        </div>
        {destination && <div role="status" className="mt-3 space-y-2 text-sm text-muted-foreground">
          {destination === 'phone' && (cs
            ? 'Ve videopřehrávači otevřete film. V nabídce titulků zvolte načtení ze souboru a vyberte stažené SRT.'
            : tr("Open the video in a player that supports external subtitles. In the subtitles menu, choose a local file and select the SRT from Downloads."))}
          {destination === 'tv' && (cs
            ? 'Pokud televize podporuje externí titulky, dejte video i SRT do stejné složky se stejným názvem, například Film.mp4 a Film.srt. Zapněte titulky v přehrávači.'
            : tr("If your TV supports external subtitles, put the video and SRT in the same folder with matching names, such as Film.mp4 and Film.srt. Enable subtitles in the player."))}
          {destination === 'computer' && (result.id ? <>
            <p>{cs ? 'Na počítači se přihlaste ke stejnému účtu na SubtitleBotu a stáhněte SRT v historii překladů.' : tr("On your computer, sign in to the same SubtitleBot account and download the SRT from Translation History.")}</p>
            <a className="inline-flex min-h-11 items-center text-primary underline" href={localPath((cs ? '/cs' : '') + '/dashboard#translations')}>
              {cs ? 'Otevřít historii překladů' : tr("Open translation history")}
            </a>
          </> : (cs ? 'Stáhněte SRT a přeneste ho do počítače. V přehrávači ho vyberte jako externí titulky.' : tr("Save the SRT and transfer it to your computer. Select it as an external subtitle file in your video player.")))}
        </div>}
      </div>
    </div>
  )
}
