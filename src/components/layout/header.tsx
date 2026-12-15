'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Menu, X, LogOut, Shield, Video, TextCursorInput, Library, BookOpen, MessageSquare } from 'lucide-react'
import { useSite } from '@/i18n/client'
import { barePath } from '@/i18n/site'
import { useAuth } from '@/hooks/useAuth'
import { currentRedirect } from '@/lib/safe-redirect'
import { isAdmin } from '@/lib/admin-auth'
import { ThemeToggle } from '@/components/ui/theme-toggle'
import { LanguageSwitcher } from '@/components/ui/language-switcher'
import NotificationsBell from '@/components/notifications-bell'
import { Brand } from './brand'

export function Header() {
  const { tr, localPath, uiLocale } = useSite()
  const { user, loading, signOut } = useAuth()
  const path = barePath(usePathname())
  const [panel, setPanel] = useState<'mobile' | 'tools' | null>(null)
  const header = useRef<HTMLElement>(null)
  const close = () => setPanel(null)
  const cs = uiLocale === 'cs'
  const nav = [
    ['/subtitles-search', cs ? 'Najít titulky' : tr('Find Subtitles')],
    ['/translate', cs ? 'Přeložit' : tr('Translate')],
    ['/generate-subtitles', tr('Generate')],
    ['/subtitles/movies', cs ? 'Katalog' : tr('Catalog')],
    [user ? '/buy-credits' : '/pricing', user ? tr('Credits') : tr('Pricing')],
  ]
  const tools = [
    { href: '/subtitle-editor', label: tr('Subtitle Editor'), icon: TextCursorInput },
    { href: '/video-tools', label: tr('Video Tools'), icon: Video },
    { href: '/tools', label: tr('Subtitle Tools'), icon: Library },
    { href: '/guides', label: tr('Guides'), icon: BookOpen },
    { href: '/feedback', label: tr('Feedback'), icon: MessageSquare },
  ]
  useEffect(close, [path])
  useEffect(() => {
    if (!panel) return
    const outside = (e: Event) => { if (!header.current?.contains(e.target as Node)) close() }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') { document.getElementById('nav-' + panel)?.focus(); close() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [panel])
  const primary = nav.map(([href, label]) => {
    const active = path === href || (href === '/subtitles/movies' && path.startsWith('/subtitles/')) || (href === '/translate' && path === '/batch')
    return <Link key={href} aria-current={active ? 'page' : undefined} prefetch={false} href={localPath(href)} onClick={close}>{label}</Link>
  })
  const more = tools.map(({ href, label, icon: Icon }) => <Link key={href} href={localPath(href)} prefetch={false} onClick={close}>
    <Icon size={17} />{label}
  </Link>)
  // Match the translator's sign-in links even if a visitor uses the global menu.
  // Read the latest URL at click time because removing a file clears its selection.
  const resumeAfterAuth = (page: '/login' | '/register') => (event: { preventDefault(): void }) => {
    const destination = path === '/translate' || path === '/batch' || path === '/generate-subtitles'
      ? location.pathname + location.search
      : path === '/login' || path === '/register' ? currentRedirect('') : ''
    if (!destination) return
    event.preventDefault()
    location.assign(localPath(page + '?redirect=' + encodeURIComponent(destination)))
  }
  const account = loading ? <span className="block h-10 w-24 rounded-lg bg-muted" /> : user ? <>
    <Link className="sb-account" href={localPath('/dashboard')} prefetch={false} onClick={close}>{tr('Dashboard')}</Link>
    {isAdmin(user) && <Link className="sb-square" aria-label={tr('Admin')} title={tr('Admin')} href="/admin" prefetch={false} onClick={close}><Shield size={18}/></Link>}
    <button className="sb-square" aria-label={tr('Sign Out')} title={tr('Sign Out')} onClick={() => { close(); void signOut() }}><LogOut size={18} /></button>
  </> : <>
    <Link className="sb-login" prefetch={false} onClick={close} onNavigate={resumeAfterAuth('/login')} href={localPath('/login')}>{tr('Sign In')}</Link>
    <Link className="sb-account" prefetch={false} onClick={close} onNavigate={resumeAfterAuth('/register')} href={localPath('/register')}>{tr('Sign Up')}</Link>
  </>
  return <header ref={header} className="sb-header">
    <div className="sb-width sb-headline">
      <Brand href={localPath('/')} />
      <nav className="sb-navigation">
        {primary}
        <div className="relative">
          <button id="nav-tools" aria-expanded={panel === 'tools'} onClick={() => setPanel(panel === 'tools' ? null : 'tools')}>{tr('Tools')} <ChevronDown size={15}/></button>
          {panel === 'tools' && <div className="sb-tools">{more}</div>}
        </div>
      </nav>
      <div className="sb-actions">
        <LanguageSwitcher />
        <ThemeToggle />
        {user && <NotificationsBell />}
        <div className="sb-auth">{account}</div>
        <button id="nav-mobile" className="sb-square" aria-expanded={panel === 'mobile'} aria-label={tr('Toggle mobile menu')}
          onClick={() => setPanel(panel === 'mobile' ? null : 'mobile')}>{panel === 'mobile' ? <X size={21}/> : <Menu size={21}/>}</button>
      </div>
    </div>
    {panel === 'mobile' && <nav className="sb-mobile-nav">
      <div className="sb-width">{primary}{more}<div className="sb-mobile-user">{account}</div></div>
    </nav>}
  </header>
}
