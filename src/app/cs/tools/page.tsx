import { alternates } from '@/i18n/site'
import type { Metadata } from 'next'
import { ToolHub } from '@/components/tools/tool-hub'
export const metadata: Metadata = { title: 'Bezplatné nástroje pro titulky', description: 'Synchronizace, převod FPS a formátů, validace SRT/VTT, analýza čitelnosti a oprava kódování přímo v prohlížeči.', alternates: alternates('/tools', 'cs'), openGraph: { title: 'Nástroje pro titulky | SubtitleBot', description: 'Opravte a analyzujte subtitle soubory lokálně.', url: '/cs/tools', images: ['/og-image-cs.png'] } }
export default function CzechToolsPage() { return <ToolHub locale="cs" /> }
