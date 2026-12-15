import { TranslationScreen } from '@/components/translation/translation-screen'
import { BatchTranslationInterface } from '@/components/batch/batch-translation-interface'

export default function BatchPage() {
  return <TranslationScreen batch><BatchTranslationInterface locale="cs" /></TranslationScreen>
}
