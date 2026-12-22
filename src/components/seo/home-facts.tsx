import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { serverSite } from '@/i18n/server'
import { SceneExample } from '@/components/translation/scene-example'

export function HomeFacts({ lang }: { lang: string }) {
  const { tr, localPath } = serverSite(lang)
  return <section className="sb-demonstration">
    <div>
      <h2>{tr('How context shapes a translation')}</h2>
      <p>{tr('Backstage, “Break a leg!” is a wish for good luck. SubtitleBot reads the lines before and after each exchange to understand the speaker’s intent. Switch languages to see the difference.')}</p>
      <p>{tr('Premium reads samples from across the file to identify the setting, the characters and how they speak to each other.')}</p>
      <h3>{tr('The words change. The timing stays.')}</h3>
      <p>{tr('Each translated line keeps its start and end times. You can check the result, edit the text and download an SRT for your player.')}</p>
      <h3>{tr('From one episode to the next')}</h3>
      <p>{tr('Turn on series memory to reuse names, terminology and speaking style from earlier episodes in the same language.')}</p>
      <Link prefetch={false} href={localPath('/translate')}>{tr('Open the subtitle translator')} <ArrowRight size={18}/></Link>
    </div>
    <SceneExample />
  </section>
}
