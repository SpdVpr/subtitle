import Link from 'next/link'
import { ArrowRight, AudioLines, FileUp, Search, Captions, Video, Wrench, BookOpen } from 'lucide-react'
import { HomeEntry } from '@/components/translation/home-entry'
import { StructuredData } from '@/components/seo/structured-data'
import { CreditExample } from '@/components/translation/credit-example'
import { HomeFacts } from '@/components/seo/home-facts'
import { PopularShelf } from '@/components/catalog/popular-shelf'
import { serverSite } from '@/i18n/server'

export function StartPage({ lang }: { lang?: string }) {
  const { tr, localPath, uiLocale } = serverSite(lang)
  const locale = uiLocale === 'cs' ? 'cs' : 'en'
  const headline = {
    en: ['Subtitles in', 'your language.'], cs: ['Titulky ve', 'vašem jazyce.'],
    es: ['Subtítulos', 'en tu idioma.'], fr: ['Des sous-titres', 'dans votre langue.'],
    id: ['Takarir dalam', 'bahasamu.'], 'pt-br': ['Legendas', 'no seu idioma.'],
    ar: ['ترجمات', 'بلغتك.'],
  }[uiLocale]
  const tools = [
    { href: '/subtitle-editor', label: tr('Subtitle Editor'), icon: Captions },
    { href: '/video-tools', label: tr('Video Tools'), icon: Video },
    { href: '/tools', label: tr('Subtitle Tools'), icon: Wrench },
    { href: '/guides', label: tr('Guides'), icon: BookOpen },
  ]
  return <>
    <StructuredData uiLocale={uiLocale} locale={locale} page="home" />
    <div className="sb-width sb-home">
      <HomeEntry>
        <section className="sb-home-hero">
          <h1>{headline[0]} <em>{headline[1]}</em></h1>
          <p>{tr('Find subtitles for a film or series, translate a file into one of 94 languages or create timed subtitles from the audio in your video.')}</p>
          <div className="sb-home-links">
            <Link prefetch={false} href={localPath('/subtitles-search')} className="sb-primary"><Search size={19}/>{tr('Find subtitles')}</Link>
            <Link prefetch={false} href={localPath('/translate')} className="sb-primary"><FileUp size={19}/>{tr('Translate subtitles')}</Link>
            <Link prefetch={false} href={localPath('/generate-subtitles')} className="sb-primary"><AudioLines size={19}/>{tr('Generate subtitles')}</Link>
          </div>
          <Link prefetch={false} className="sb-price-note" href={localPath('/pricing')}>{tr('5 minutes free · Full files use credits')} <ArrowRight size={15}/></Link>
        </section>
      </HomeEntry>
      <HomeFacts lang={uiLocale} />
      <PopularShelf />
      <Link href={localPath('/subtitles-search?tab=anime')} className="sb-anime-invite" prefetch={false}>
        <span>{tr('Anime subtitles')}</span>
        <p>{tr('Find Japanese subtitles on Jimaku. Pick an episode, then translate it into your language.')}</p>
        <strong>{tr('Explore anime')} <ArrowRight size={17}/></strong>
      </Link>
      <CreditExample />
      <section className="sb-tools-list">
        {tools.map(({ href, label, icon: Icon }) => <Link prefetch={false} key={href} href={localPath(href)}>
          <Icon size={21}/>{label}<ArrowRight size={16}/>
        </Link>)}
      </section>
    </div>
  </>
}
