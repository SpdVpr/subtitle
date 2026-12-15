'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ResultRating } from '@/components/feedback/result-rating'
import { useSite } from '@/i18n/client'
import { useAuth } from '@/hooks/useAuth'
import { Button } from '@/components/ui/button'
import { isOptedOut } from '@/lib/traffic/client'
import { retention } from '@/lib/retention-client'
import { surveyGroup, type Reason } from '@/lib/retention'
import { toast } from 'sonner'

type Props = {
  job?: string; free: boolean; downloaded: boolean; onEdit: () => void
  children?: ReactNode; onHideOffer?: (hidden: boolean) => void
}

export function TranslationFeedback({ job, free, downloaded, onEdit, children, onHideOffer }: Props) {
  const { user } = useAuth()
  const { localPath, tr } = useSite()
  const [stars, setStars] = useState(0)
  const [show, setShow] = useState(false)
  const [answer, setAnswer] = useState<Reason>()
  const [answering, setAnswering] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const offered = useRef(false)
  const uid = user?.uid
  const reasons: [Reason, string][] = [
    ['episodes', tr('I need more episodes')],
    ['later', tr('Yes, later')],
    ['once', tr('I only needed one movie')],
    ['quality', tr('I am unhappy with the translation')],
    ['price', tr('The price is too high')],
    ['help', tr('I need help using subtitles')],
    ['other', tr('Other')],
  ]

  useEffect(() => {
    if (!free || !downloaded || !uid || isOptedOut() || !surveyGroup(uid) || offered.current) return
    offered.current = true
    setShow(true)
    void retention({ action: 'offered' })
  }, [free, downloaded, uid])

  async function respond(value: Reason) {
    if (answering) return
    setAnswering(true)
    if (await retention({ action: 'answer', answer: value })) setAnswer(value)
    else toast.error(tr('Could not save your answer. Please try again.'))
    setAnswering(false)
  }
  const problem = (stars > 0 && stars <= 3) || answer === 'quality' || answer === 'help'
  useEffect(() => {
    onHideOffer?.(problem || answer === 'once' || answer === 'price')
  }, [problem, answer, onHideOffer])

  return <>
    {job && job!=='pending' && <ResultRating key={job} source="translation" job={job} onRate={setStars}/>}
    {problem && <section role="status" className="rounded-xl border p-3">
      <h3 className="font-semibold">{stars === 3 ? tr('Edit & Preview') : tr('What went wrong?')}</h3>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={onEdit}>{tr('Edit & Preview')}</Button>
        {stars !== 3 && <a className="inline-flex min-h-11 items-center text-primary underline" href={localPath('/feedback')}>{tr('Feedback')}</a>}
        <a className="inline-flex min-h-11 items-center text-primary underline" href={localPath('/contact')}>{tr('Contact Us')}</a>
      </div>
    </section>}
    {children}
    {show && !dismissed && !stars && <section className="rounded-xl border p-3 text-sm">
      {answer ? <p role="status">{tr('Thank you for your feedback!')}</p> : <>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h3 className="font-semibold">{tr('Will you translate more subtitles?')}</h3>
          <button type="button" onClick={() => setDismissed(true)} className="min-h-11 px-2 text-muted-foreground underline">{tr('Skip')}</button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">{reasons.map(([key, text]) =>
          <button key={key} type="button" disabled={answering} onClick={() => respond(key)}
            className="min-h-11 rounded-lg border px-3 py-2 text-start hover:bg-muted">{text}</button>)}</div>
      </>}
    </section>}
  </>
}
