'use client'
import { useExposure } from '@/hooks/use-translator-trace'
import { track } from '@/lib/traffic/client'
import { useSite } from '@/i18n/client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { Gamepad2, ExternalLink, RotateCcw, Twitch, Youtube, Zap, CheckCircle2, XCircle } from 'lucide-react'

/**
 * Interactive UltiQuiz teaser: one real "guess the movie" question served by
 * the ultiquiz.com public API (CORS-enabled, answer verified server-side).
 * Renders nothing if the API is unreachable, so the page never breaks.
 */

const API_BASE = 'https://www.ultiquiz.com'
const PLAY_URL = 'https://ultiquiz.com/?utm_source=subtitlebot&utm_medium=teaser&utm_campaign=subtitles-search'

const LIVE_STREAMS = [
  {
    name: 'Twitch',
    href: 'https://twitch.tv/movies_quiz',
    Icon: Twitch,
    color: 'text-purple-300',
  },
  {
    name: 'Kick',
    href: 'https://kick.com/ultiquiz',
    Icon: Zap,
    color: 'text-green-300',
  },
  {
    name: 'YouTube',
    href: 'https://youtube.com/@TheUltimateMovieQuiz',
    Icon: Youtube,
    color: 'text-red-300',
  },
]

interface Question {
  photoUrl: string
  options: string[]
  roundToken: string
}

async function fetchQuestion(): Promise<Question | null> {
  try {
    const params = new URLSearchParams({
      gameMode: 'movie',
      lang: 'en',
      difficulty: 'iconic',
      yearFrom: '1980',
      gameId: crypto.randomUUID(),
    })
    const res = await fetch(`${API_BASE}/api/random-movie?${params}`, { signal: AbortSignal.timeout(10000) })
    if (!res.ok) return null
    const data = await res.json()
    if (!data?.photo?.url || !Array.isArray(data.answerOptions) || !data.roundToken) return null
    return { photoUrl: data.photo.url, options: data.answerOptions, roundToken: data.roundToken }
  } catch {
    return null
  }
}

export function UltiQuizTeaser() {
  const { tr, localPath } = useSite()

  const t = {
    badge: tr('MOVIE BREAK'),
    title: tr('Guess the movie from one frame'),
    subtitle: tr('You are clearly a movie fan — prove it while your subtitles load.'),
    correct: tr('Correct! Nice eye.'),
    play: tr('Play the full quiz — free'),
    another: tr('Another one'),
  }
  const [question, setQuestion] = useState<Question | null>(null)
  const [failed, setFailed] = useState(false)
  const [unverified, setUnverified] = useState(false)
  const [picked, setPicked] = useState<string | null>(null)
  const [result, setResult] = useState<{ correct: boolean; correctAnswer: string } | null>(null)
  const [armed, setArmed] = useState(false)
  const sentinelRef = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const viewed = useRef(false)
  useExposure(titleRef, question && !failed ? 'quiz' : '', () => {
    if (!viewed.current) track('quiz_view')
    viewed.current = true
  })

  const load = useCallback(async () => {
    const q = await fetchQuestion()
    setPicked(null)
    setResult(null)
    setUnverified(false)
    if (q) setQuestion(q)
    else setFailed(true)
  }, [])

  // Defer the API call (and the movie still) until the teaser is close to the
  // viewport, so it never competes with the subtitle search for bandwidth.
  useEffect(() => {
    if (armed) return
    const el = sentinelRef.current
    if (!el) return
    if (typeof IntersectionObserver === 'undefined') {
      setArmed(true)
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setArmed(true)
          observer.disconnect()
        }
      },
      { rootMargin: '600px 0px' }
    )
    observer.observe(el)
    return () => observer.disconnect()
  }, [armed])

  useEffect(() => {
    if (armed) load()
  }, [armed, load])

  const answer = async (option: string) => {
    if (!question || picked) return
    setUnverified(false)
    track('quiz_answer')
    setPicked(option)
    try {
      const res = await fetch(`${API_BASE}/api/verify-round`, {
        method: 'POST', signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ roundToken: question.roundToken, answer: option }),
      })
      const data = await res.json()
      if (!res.ok || typeof data.correct !== 'boolean' || (!data.correct && !data.correctAnswer)) {
        throw Error('Round verification unavailable')
      }
      setResult({ correct: data.correct, correctAnswer: data.correctAnswer || option })
    } catch {
      setUnverified(true)
    }
  }

  // Never break or clutter the page when the quiz API is unavailable
  if (failed) return null
  if (!question) return <div ref={sentinelRef} aria-hidden="true" />

  return (
    <section className="sb-movie-break" aria-labelledby="movie-break-title">
      <div className="sb-quiz-live">
        <span className="inline-flex items-center justify-center gap-2 text-sm font-bold text-red-300">
          <span className="relative flex h-2.5 w-2.5">
            <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
          </span>
          {tr("LIVE 24/7")}
        </span>
        {LIVE_STREAMS.map(({ name, href, Icon, color }) => (
          <a
            key={name}
            href={localPath(href)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon className={color} size={19} aria-hidden="true" />
            {name}
          </a>
        ))}
      </div>

      <div className="flex items-center gap-3 mb-5">
        <Gamepad2 size={30} className="shrink-0 text-[#ff9882]" aria-hidden="true" />
        <div>
          <span className="text-xs font-bold tracking-widest text-[#ffac96]">{t.badge}</span>
          <h2 ref={titleRef} id="movie-break-title" className="mt-1 text-2xl leading-tight tracking-tight sm:text-3xl">{t.title}</h2>
          <p className="mt-1 text-sm text-[#c5d8de]">{t.subtitle}</p>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-4 items-start">
        {/* Movie still */}
        <div className="rounded-xl overflow-hidden border border-white/20 bg-black">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={question.photoUrl}
            src={question.photoUrl}
            onError={() => setFailed(true)}
            alt={tr("Movie screenshot — guess the title")}
            className="w-full aspect-video object-cover"
            loading="lazy"
            decoding="async"
          />
        </div>

        {/* Options / result */}
        <div className="flex min-w-0 flex-col gap-2.5">
          {question.options.map((option) => {
            const isPicked = picked === option
            const isCorrectAnswer = result && option === result.correctAnswer
            const showState = result !== null
            return (
              <button
                key={option}
                onClick={() => answer(option)}
                disabled={picked !== null}
                className="sb-quiz-option"
                data-outcome={showState ? isCorrectAnswer ? 'correct' : isPicked ? 'wrong' : 'other' : undefined}
              >
                {option}
              </button>
            )
          })}

          {result && (
            <div className="mt-1 text-sm font-medium" role="status">
              {result.correct ? (
                <span className="flex items-center gap-2 text-emerald-200"><CheckCircle2 size={17} aria-hidden="true" />{t.correct}</span>
              ) : (
                <span className="flex items-center gap-2 text-red-200">
                  <XCircle className="shrink-0" size={17} aria-hidden="true" />{tr('The correct answer was %1.', result.correctAnswer)}
                </span>
              )}
            </div>
          )}

          {/* CTA row appears after answering */}
          {unverified && <p role="status" className="text-sm">{tr('Could not verify the answer. Try another question.')}</p>}
          {(result || unverified) && (
            <div className="flex flex-wrap items-center gap-2 mt-2">
              <a
                href={localPath(PLAY_URL)}
                target="_blank"
                rel="noopener noreferrer"
                className="sb-primary min-h-11 px-4 py-2 text-sm"
              >
                {t.play}
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
              <button
                onClick={() => { track('quiz_next'); void load() }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-white/30 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.another}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
