import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  locale: 'en',
  path: '/pricing',
  title: 'Audio Transcription and Subtitle Translation Pricing',
  description:
    'Choose a free 5-minute translation sample or subtitles for one video with translation. Further transcriptions cost 1.5 credits per started minute.',
  keywords: ['subtitle translation pricing', 'subtitle translator cost', 'pay per use subtitle translation', 'SubtitleBot credits'],
})

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  return children
}
