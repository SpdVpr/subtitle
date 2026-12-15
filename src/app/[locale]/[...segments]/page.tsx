import { notFound } from 'next/navigation'
import { additionalLocales, isLocale, privatePaths, publicPaths } from '@/i18n/site'
import { serverSite, translatedContent } from '@/i18n/server'
import { CreditsProvider } from '@/contexts/credits-context'
import { GuideHub } from '@/components/guides/guide-hub'
import { GuideArticle } from '@/components/guides/guide-article'
import { ToolHub } from '@/components/tools/tool-hub'
import { ToolPage } from '@/components/tools/tool-page'
import { getGuide } from '@/content/guides'
import { getTool } from '@/content/tools'

type Props = { params: Promise<{ locale: string; segments?: string[] }> }
export const revalidate = 21600
export const dynamicParams = true

const originalNotice = {
  id: 'Terjemahan otomatis. Lihat versi asli dalam bahasa Inggris.',
  ar: 'ترجمة آلية. اقرأ النص الأصلي بالإنجليزية.',
  es: 'Traducción automática. Consultar el original en inglés.',
  fr: 'Traduction automatique. Consulter le texte original en anglais.',
  'pt-br': 'Tradução automática. Consulte o original em inglês.',
}

// Leave the long tail of individual titles to on-demand rendering and ISR.
export function generateStaticParams() {
  return [...publicPaths, ...privatePaths].filter(path => !['/', '/translate', '/subtitles-search', '/generate-subtitles'].includes(path)).map(path => ({ segments: path.split('/').filter(Boolean) }))
}

export { internationalMetadata as generateMetadata } from '@/i18n/international-metadata'

export default async function InternationalPage({ params }: Props) {
  const { locale, segments = [] } = await params
  if (!isLocale(locale) || !additionalLocales.includes(locale)) notFound()
  const [section, type] = segments
  const path = '/' + segments.join('/')
  function withNotice(page: React.ReactNode) {
    if (!isLocale(locale) || locale === 'cs' || locale === 'en') return page
    return <>
      <aside className="bg-muted px-4 py-3 text-center text-sm">
        <a className="underline underline-offset-4" href={path} hrefLang="en">{originalNotice[locale]}</a>
      </aside>
      {page}
    </>
  }
  if (section === 'guides' && segments.length === 2) {
    const guide = getGuide(type, 'en')
    if (!guide) notFound()
    return <GuideArticle lang={locale} guide={translatedContent(guide, locale)} />
  }
  if (section === 'tools' && segments.length === 2) {
    const tool = getTool(type, 'en')
    if (!tool) notFound()
    return <ToolPage lang={locale} tool={translatedContent(tool, locale)} />
  }
  if (path === '/tools') return <ToolHub locale="en" lang={locale} />
  if (path === '/guides') return <GuideHub locale="en" lang={locale} />
  switch (path) {
    case '/about': {
      const { default: Page } = await import('@/app/about/page')
      return <Page params={params} />
    }
    case '/contact': {
      const { default: Page } = await import('@/app/contact/page')
      return <Page params={params} />
    }
    case '/video-tools': {
      const { default: Page } = await import('@/app/video-tools/page')
      return <Page params={params} />
    }
    case '/subtitle-popup': {
      const { default: Page } = await import('@/app/subtitle-popup/page')
      return <Page params={params} />
    }
    case '/live': {
      const { default: Page } = await import('@/app/live/page')
      return <Page params={params} />
    }
    case '/cookies': {
      const { default: Page } = await import('@/app/cookies/page')
      return withNotice(<Page params={params} />)
    }
    case '/terms': {
      const { default: Page } = await import('@/app/terms/page')
      return withNotice(<Page params={params} />)
    }
    case '/privacy': {
      const { default: Page } = await import('@/app/privacy/page')
      return withNotice(<Page params={params} />)
    }
    case '/gdpr': {
      const { default: Page } = await import('@/app/gdpr/page')
      return withNotice(<Page params={params} />)
    }
    case '/batch': {
      const { default: Page } = await import('@/app/batch/page')
      return <Page />
    }
    case '/buy-credits': {
      const { default: Page } = await import('@/app/buy-credits/page')
      return <CreditsProvider><Page /></CreditsProvider>
    }
    case '/pricing': {
      const { default: Page } = await import('@/app/pricing/page')
      return <Page />
    }
    case '/dashboard': {
      const { default: Page } = await import('@/app/dashboard/page')
      return <Page />
    }
    case '/preview': {
      const { default: Page } = await import('@/app/preview/page')
      return <Page />
    }
    case '/feedback': {
      const { default: Page } = await import('@/app/feedback/page')
      return <Page />
    }
    case '/my-feedback': {
      const { default: Page } = await import('@/app/my-feedback/page')
      return <Page />
    }
    case '/cookie-settings': {
      const { default: Page } = await import('@/app/cookie-settings/page')
      return <Page />
    }
    case '/statistics': {
      const { default: Page } = await import('@/app/statistics/page')
      return <Page />
    }
    case '/subtitle-editor': {
      const { default: Page } = await import('@/app/subtitle-editor/page')
      return <Page />
    }
    case '/success': {
      const { default: Page } = await import('@/app/success/page')
      return <CreditsProvider><Page /></CreditsProvider>
    }
    case '/verify-email': {
      const { default: Page } = await import('@/app/verify-email/page')
      return <Page />
    }
    case '/forgot-password': {
      const { default: Page } = await import('@/app/(auth)/forgot-password/page')
      return <Page />
    }
    case '/register': {
      const { default: Page } = await import('@/app/(auth)/register/page')
      return <Page />
    }
    case '/login': {
      const { default: Page } = await import('@/app/(auth)/login/page')
      return <Page />
    }
    default: notFound()
  }
}
