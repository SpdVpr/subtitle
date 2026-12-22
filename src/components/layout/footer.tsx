'use client'
import { useSite } from '@/i18n/client'
import Link from "next/link"
import { Brand } from './brand'
import { useId, useState } from 'react'
import { Mail, ChevronDown, ExternalLink, Twitch, Youtube, Zap } from 'lucide-react'

const liveStreams = [
  { name: 'Twitch', href: 'https://twitch.tv/movies_quiz', Icon: Twitch, color: 'text-purple-500 hover:text-purple-400' },
  { name: 'Kick', href: 'https://kick.com/ultiquiz', Icon: Zap, color: 'text-green-500 hover:text-green-400' },
  { name: 'YouTube', href: 'https://youtube.com/@TheUltimateMovieQuiz', Icon: Youtube, color: 'text-red-500 hover:text-red-400' },
]

type GroupProps = { title: string; links: [string, string][] }

function FooterGroup({ title, links }: GroupProps) {
  const { localPath } = useSite()
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  return <section className="sb-footer-group">
    <h3>
      <span>{title}</span>
      <button type="button" aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
        {title}<ChevronDown size={17} aria-hidden="true"/>
      </button>
    </h3>
    <ul id={id} className={expanded ? 'is-open' : undefined}>
      {links.map(([href, label]) => <li key={href}>
        {href.startsWith('https://')
          ? <a href={href} target="_blank" rel="noopener noreferrer">{label}<ExternalLink size={13} aria-hidden="true"/></a>
          : <Link prefetch={false} href={localPath(href)}>{label}</Link>}
      </li>)}
    </ul>
  </section>
}

export function Footer({ locale = 'en' }: { locale?: 'en' | 'cs' }) {
  const { tr, localPath } = useSite()
  const cs = locale === 'cs'
  return <footer className="sb-footer">
    <div className="sb-width sb-footer-inner">
      <div className="sb-footer-brand">
        <Brand href={localPath('/')} />
        <Link prefetch={false} href={localPath('/live')} className="sb-footer-live">
          {cs ? 'Filmový kvíz živě 24/7' : tr('MOVIE QUIZ LIVE 24/7')}
        </Link>
        <div className="sb-footer-social">
          {liveStreams.map(({ name, href, Icon, color }) => (
            <a key={name} href={href} target="_blank" rel="noopener noreferrer"
              aria-label={tr('UltiQuiz movie quiz live stream on %1', name)} className={color}>
              <Icon size={18} />
            </a>
          ))}
          <Link prefetch={false} href={localPath('/contact')} aria-label={tr('Contact')}><Mail size={18}/></Link>
        </div>
      </div>
      <FooterGroup title={cs ? 'Produkt' : tr('Product')} links={[
        ['/translate', cs ? 'Překladač titulků' : tr('Subtitle translator')],
        ['/generate-subtitles', tr('Generate subtitles')],
        ['/subtitles-search', cs ? 'Najít titulky' : tr('Find Subtitles')],
        ['/subtitles/movies', cs ? 'Katalog titulků' : tr('Subtitle Catalog')],
        ['/subtitles-search?tab=anime', tr('Anime subtitles')],
        ['/buy-credits', cs ? 'Koupit kredity' : tr('Buy Credits')],
      ]}/>
      <FooterGroup title={tr('Tools')} links={[
        ['/tools', cs ? 'Opravit titulky' : tr('Subtitle Tools')],
        ['/video-tools', cs ? 'Video nástroje' : tr('Video Tools')],
        ['/guides', cs ? 'Návody' : tr('Guides')],
        ['https://ultiquiz.com', cs ? 'UltiQuiz – Filmový kvíz' : tr('UltiQuiz – Movie Quiz')],
      ]}/>
      <FooterGroup title={cs ? 'Společnost' : tr('Company')} links={[
        ['/about', cs ? 'O nás' : tr('About Us')],
        ['/contact', tr('Contact')],
        ['/feedback', cs ? 'Zpětná vazba' : tr('Feedback')],
      ]}/>
      <FooterGroup title={cs ? 'Právní informace' : tr('Legal')} links={[
        ['/privacy', cs ? 'Zásady ochrany soukromí' : tr('Privacy Policy')],
        ['/terms', cs ? 'Podmínky služby' : tr('Terms of Service')],
        ['/cookies', cs ? 'Zásady cookies' : tr('Cookie Policy')],
        ['/cookie-settings', cs ? 'Nastavení cookies' : tr('Cookie Settings')],
        ['/gdpr', cs ? 'GDPR' : tr('GDPR Compliance')],
      ]}/>
      <small>© {new Date().getFullYear()} {cs ? 'SubtitleBot. Všechna práva vyhrazena.' : tr('SubtitleBot. All rights reserved.')}</small>
    </div>
  </footer>
}
