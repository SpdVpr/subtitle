import { pageMetadata } from '@/lib/seo'

export const metadata = pageMetadata({
  locale: 'cs',
  path: '/pricing',
  title: 'Ceník přepisu zvuku a překladu titulků',
  description:
    'Zdarma získáte 5 minut překladu titulků nebo titulky k jednomu videu včetně překladu. Další přepisy za 1,5 kreditu za započatou minutu.',
  keywords: ['ceník překladu titulků', 'cena překladu titulků', 'kredity SubtitleBot'],
})

export default function CzechPricingLayout({ children }: { children: React.ReactNode }) {
  return children
}
