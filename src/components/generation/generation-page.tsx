import type { Metadata } from 'next'
import Link from 'next/link'
import { AudioLines, Captions, ChevronDown, FileVideo, Languages, ScanLine } from 'lucide-react'
import { serverSite } from '@/i18n/server'
import { alternates } from '@/i18n/site'
import { transcriptionRate,transcriptionExamples } from '@/lib/generation'
import { Generator } from './generator'
import { AUTOMATIC_CUES_PER_MINUTE, CREDIT_RATES, SUBTITLES_PER_CREDIT_BATCH } from '@/lib/credit-policy'
import './generation.css'

export function generationMetadata(locale:string):Metadata {
  const {tr,uiLocale} = serverSite(locale)
  const title = tr('Generate subtitles from video')
  const description = tr('First select your video, then choose the subtitle language. We detect the spoken language and create a timed SRT file.')
  const links = alternates('/generate-subtitles',uiLocale)
  return { title,description,alternates:links,openGraph:{title,description,url:links.canonical} }
}

export function GenerationPage({locale}:{locale:string}) {
  const {tr,localPath,uiLocale} = serverSite(locale)
  const steps = [
    {icon:FileVideo,title:tr('Choose your file'),text:tr('Choose a video from your device. If it has several audio tracks, select the one you want to use.')},
    {icon:AudioLines,title:tr('Subtitle language'),text:tr('Choose the original language or a translation. The free one-minute preview uses your selected language and quality.')},
    {icon:Captions,title:tr('Save your subtitles'),text:tr('Download your translated SRT and the original transcript separately. Both use the same timing.')},
  ]
  const faq = [
    [tr('5 minutes free · Full files use credits'),tr('Choose one free trial per account. Download a 5-minute subtitle translation or generate subtitles for one video with translation. Full subtitle files use credits.')+' '+tr('The one-minute preview does not use your free file.')],
    [tr('How much does it cost?'),tr('Try the first minute with translation for free. No account needed.')+' '+tr('You can preview one new recording every 24 hours.')+' '+transcriptionExamples(uiLocale,tr)],
    [tr('Free 1-minute preview'),tr('To limit repeat previews, we use a temporary browser key and a protected network identifier for 24 hours. You can try two translations of the same preview without signing in.')],
    [tr('Transcribe and translate'),tr('Translation costs %1 credits in Standard or %2 in Premium per started block of %3 subtitles.',
      CREDIT_RATES.standard.toLocaleString(uiLocale),CREDIT_RATES.premium.toLocaleString(uiLocale),SUBTITLES_PER_CREDIT_BATCH)
      +' '+tr('The limit assumes %1 subtitles per minute. We charge for the actual number of subtitles and ask before going over the limit.',AUTOMATIC_CUES_PER_MINUTE)],
    [tr('How do translations stay consistent across episodes?'),tr('When we recognise an episode, we automatically save names, terms and dialogue style in your account for that series and language. Clear the optional title to translate this episode independently.')],
    [tr('What happens to my file?'),tr('Your browser extracts the selected audio. SubtitleBot sends short audio clips to DeepInfra and does not save the audio. Transcripts are cached for retries for 24 hours and cleared by the next daily cleanup.')+' '+tr('For a translation, the transcript also goes to the translation service.')],
    [tr('Which files work?'),tr('Choose a file on your device. Streaming links are unsupported. For MKV or MP4 with AC-3 or E-AC-3 audio, the browser can load a local decoder automatically. Other formats depend on your browser.')],
    [tr('How long does it take?'),tr('Allow several minutes for a film. Your device, upload speed and the length of the recording all affect the time. Keep this tab open.')],
  ]
  return <div className="sb-width gen-page">
    <div className="gen-hero">
      <div className="gen-label"><AudioLines size={18}/>{tr('Audio transcription')}</div>
      <h1>{tr('Generate subtitles from video')}</h1>
      <p>{tr('First select your video, then choose the subtitle language. We detect the spoken language and create a timed SRT file.')}</p>
      <div className="gen-example" aria-hidden="true">
        <span>{tr('I can hear the train.')}</span>
        <div dir="ltr"><small>00:12</small><div className="gen-wave">
          {Array.from({length:64},(_,i)=><i key={i} style={{height:Math.round(4+Math.abs(Math.sin(i*.48)*Math.cos(i*.19))*24)}}/>)}
        </div><small>00:15</small></div>
      </div>
    </div>
    <Generator/>
    <div className="gen-info">
      <div className="gen-price">
        <span><ScanLine size={17}/>{tr('Free 1-minute preview')}</span>
        <span><AudioLines size={17}/>{transcriptionRate(uiLocale,tr)}</span>
        <Link prefetch={false} href={localPath('/pricing')} target="_blank" rel="noopener">{tr('Pricing')} ↗</Link>
      </div>
      <section>
        <h2>{tr('How it works')}</h2>
        <ol className="gen-steps">
          {steps.map(({title,text,icon:Icon},i)=><li key={i}>
            <div className="gen-label"><Icon size={20}/>0{i+1}</div>
            <h3>{title}</h3><p>{text}</p>
          </li>)}
        </ol>
      </section>
      <section className="gen-faq">
        <h2>{tr('Frequently asked questions')}</h2>
        {faq.map(([title,text])=><details key={title}>
          <summary>{title}<ChevronDown size={18}/></summary><p>{text}</p>
        </details>)}
      </section>
      <div className="gen-links"><Languages size={19}/>{tr('Already have subtitles?')}
        <Link href={localPath('/translate')} prefetch={false}>{tr('Translate Subtitles')}</Link>
        <Link href={localPath('/subtitles-search')} prefetch={false}>{tr('Find Subtitles')}</Link>
      </div>
    </div>
  </div>
}
