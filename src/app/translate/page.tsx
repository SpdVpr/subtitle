import { TranslatorPage } from '@/components/translation/translator-page'

export default async function TranslatePage({ params }: { params: Promise<{ locale?: string }> }) {
  return <TranslatorPage lang={(await params).locale} />
}
