'use client'

/** Small building blocks shared by the traffic dashboard and its live panel. */
import { useState, type ReactNode } from 'react'

const nf = new Intl.NumberFormat('cs-CZ')
export const fmt = (n: number | null | undefined) => (n === null || n === undefined || Number.isNaN(n) ? '–' : nf.format(n))
export const pct = (part: number, whole: number) => (whole > 0 ? `${(100 * part / whole).toLocaleString('cs-CZ', { maximumFractionDigits: 2 })} %` : '–')
export const dayLabel = (iso: string) => {
  const [, m, d] = iso.split('-')
  return `${Number(d)}. ${Number(m)}.`
}
export const duration = (seconds: number | null | undefined) => {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) return '–'
  const s = Math.round(seconds)
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m} min ${s % 60} s`
  return `${Math.floor(m / 60)} h ${m % 60} min`
}

let regionNames: Intl.DisplayNames | null = null
let languageNames: Intl.DisplayNames | null = null

/** Country name in Czech (flag emoji render as plain letters on Windows). */
export function countryName(code: string | null | undefined): string {
  if (!code || code === '?' || code.length !== 2) return code === '(ostatní)' ? code : '?'
  try {
    regionNames ??= new Intl.DisplayNames(['cs'], { type: 'region' })
    return regionNames.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

/** Language name in Czech for a code such as "cs" or "pt-br". */
export function languageName(code: string | null | undefined): string {
  if (!code || code === '?' || code === 'auto') return code === 'auto' ? 'automaticky' : '?'
  if (code === '(ostatní)') return code
  try {
    languageNames ??= new Intl.DisplayNames(['cs'], { type: 'language' })
    return languageNames.of(code) ?? code
  } catch {
    return code
  }
}

export function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}

export function Panel({ title, note, children, className = '' }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border bg-card p-4 sm:p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      {children}
    </section>
  )
}

export function Empty({ children = 'Zatím žádná data.' }: { children?: ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>
}

export function InlineBar({ value, max }: { value: number; max: number }) {
  return (
    <span
      className="mr-2 inline-block h-2 rounded-full bg-primary/60 align-middle"
      style={{ width: `${Math.max(2, Math.round((value / Math.max(1, max)) * 56))}px` }}
      aria-hidden
    />
  )
}

/** Label, a share bar and the count with its share of the whole list. */
export function ShareList({ rows, limit = 12 }: { rows: Array<{ label: string; value: number }>; limit?: number }) {
  if (rows.length === 0) return <Empty />
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  return (
    <ul className="space-y-2">
      {rows.slice(0, limit).map((row) => (
        <li key={row.label} className="grid grid-cols-[minmax(0,1fr)_minmax(60px,35%)_auto] items-center gap-3 text-sm">
          <span className="truncate" title={row.label}>{row.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary/70" style={{ width: `${(row.value / Math.max(1, total)) * 100}%` }} />
          </span>
          <span className="whitespace-nowrap text-right tabular-nums">
            {fmt(row.value)} <small className="text-muted-foreground">{pct(row.value, total)}</small>
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Steps of unique visitors; each step shows its share of the previous one. */
export function Funnel({ steps }: { steps: Array<{ label: string; value: number }> }) {
  const top = Math.max(1, steps[0]?.value ?? 1)
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li key={step.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span>{step.label}</span>
            <span className="whitespace-nowrap tabular-nums">
              <b>{fmt(step.value)}</b>{' '}
              {i > 0 && <small className="text-muted-foreground">{pct(step.value, steps[i - 1].value)} z předchozího</small>}
            </span>
          </div>
          <span className="block h-2.5 overflow-hidden rounded-full bg-muted">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${(step.value / top) * 100}%` }} />
          </span>
        </li>
      ))}
    </ol>
  )
}

const TONES = {
  blue: 'fill-sky-500',
  violet: 'fill-violet-500',
  amber: 'fill-amber-500',
  green: 'fill-emerald-500',
  rose: 'fill-rose-500',
} as const
export type Tone = keyof typeof TONES

/** Daily bars with a hover read-out; the head shows the total (or the average for averages). */
export function BarChart({
  title, labels, values, tone, average = false, format = fmt,
}: {
  title: string
  labels: string[]
  values: number[]
  tone: Tone
  average?: boolean
  format?: (n: number) => string
}) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...values)
  const total = values.reduce((a, b) => a + b, 0)
  const nonZero = values.filter((v) => v > 0)
  const summary = average ? (nonZero.length ? nonZero.reduce((a, b) => a + b, 0) / nonZero.length : 0) : total
  const width = 600
  const height = 120
  const gap = values.length > 120 ? 0 : values.length > 45 ? 1 : 2
  const barW = Math.max(1, width / Math.max(1, values.length) - gap)
  return (
    <figure className="rounded-xl border bg-card p-4">
      <figcaption className="mb-2 flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{title}</span>
        <span className="whitespace-nowrap text-muted-foreground">
          {hover !== null
            ? <>{labels[hover]}: <b className="text-foreground">{format(values[hover])}</b></>
            : <>{average ? 'průměr' : 'celkem'} <b className="text-foreground">{format(Math.round(summary))}</b></>}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height + 16}`} className="h-auto w-full" role="img" aria-label={`${title}: ${format(Math.round(summary))}`} onMouseLeave={() => setHover(null)}>
        <line x1="0" x2={width} y1={height} y2={height} className="stroke-border" strokeWidth="1" />
        <text x="0" y="10" className="fill-muted-foreground" fontSize="11">{format(max)}</text>
        {values.map((value, i) => {
          const h = value > 0 ? Math.max(2, (value / max) * (height - 16)) : 0
          const x = i * (barW + gap)
          return (
            <g key={labels[i] ?? i} onMouseEnter={() => setHover(i)}>
              <rect x={x} y={0} width={barW + gap} height={height} fill="transparent" />
              {h > 0 && <rect x={x} y={height - h} width={barW} height={h} rx={Math.min(3, barW / 2)} className={`${TONES[tone]} ${hover === i ? 'opacity-100' : 'opacity-75'}`} />}
            </g>
          )
        })}
        {labels.length > 0 && (
          <>
            <text x="0" y={height + 13} className="fill-muted-foreground" fontSize="11">{labels[0]}</text>
            <text x={width} y={height + 13} textAnchor="end" className="fill-muted-foreground" fontSize="11">{labels[labels.length - 1]}</text>
          </>
        )}
      </svg>
    </figure>
  )
}
