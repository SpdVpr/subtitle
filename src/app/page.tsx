import { StartPage } from '@/components/layout/start-page'
import type { Metadata } from 'next'
import { pageMetadata } from '@/lib/seo'

export const metadata: Metadata = pageMetadata({
  locale: "en",
  path: "",
  absoluteTitle: true,
  title: "SubtitleBot – Find, Translate and Generate Subtitles",
  description: "Find movie and TV subtitles, translate a file into one of 94 languages or generate timed SRT subtitles from video. Your first file is free, subtitles or video.",
  ogDescription: "Find, translate or generate subtitles from the audio in your video.",
});

export default async function Home({ params }: { params: Promise<{ locale?: string }> }) {
  return <StartPage lang={(await params).locale} />
}
