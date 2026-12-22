// In-memory only. One attempt per file/queue, never a persistent browser identifier.
export type Model = 'standard' | 'premium'
export type Side = 'source' | 'target'
export type Step = 'file' | 'target' | 'checking' | 'register' | 'verify' | 'credits' | 'ready' |
  'processing' | 'error' | 'done' | 'download' | 'login'
export type TraceState = {
  mode: 'single' | 'batch'
  auth: 'loading' | 'guest' | 'unverified' | 'verified'
  step: Step
  model: Model
  hasFile: boolean
  target: string
}
type Fields = Record<string, string | number | boolean | undefined>
type Action = 'signup_click' | 'signin_click' | 'verify_click' | 'language_open' | 'language_pick' |
  'language_dismiss' | 'quality_change' | 'variant_change' | 'file_removed' | 'translation_start' | 'batch_start'
type Send = (type: string, props: Fields) => void

export function translatorTrace(send: Send, now: () => number, newId: () => string) {
  let state: TraceState
  let flow = ''
  let seq = 0
  let active = 0
  let visibleSince: number | null = null
  let readyAt: number | null = null
  let last: Action | undefined
  let picker: Side | undefined
  let ended = false
  let opened = false
  const seen = new Set<Step>()
  const elapsed = () => active + (visibleSince === null ? 0 : Math.max(0, now() - visibleSince))
  const ms = (n: number) => Math.min(86400000, Math.max(0, Math.round(n)))
  function fields(): Fields {
    const time = elapsed()
    return {
      flow, seq: ++seq, mode: state.mode, step: picker ? picker + '_picker' : state.step,
      auth: state.auth, model: state.model, target: state.target || undefined,
      ms: ms(time), ready_ms: readyAt === null ? undefined : ms(time - readyAt), last,
    }
  }
  function report(type: string, extra?: Fields) {
    if (!flow || ended) return
    send(type, { ...fields(), ...extra })
  }
  function begin(visible: boolean) {
    flow = newId()
    seq = active = 0
    readyAt = null
    visibleSince = visible ? now() : null
    last = picker = undefined
    seen.clear()
    ended = opened = false
  }
  function open() {
    if (opened || visibleSince === null || ended) return
    opened = true
    report('translator_open')
  }
  function stepView() {
    const step = state.step
    if (visibleSince === null || ended || seen.has(step)) return
    const event = step === 'register' ? 'signup_view' : step === 'ready' ? 'start_view' : step === 'verify' ? 'verify_view' : null
    if (event) {
      seen.add(step)
      report(event)
    }
  }
  return {
    sync(next: TraceState, visible: boolean, source: string) {
      if (!flow) begin(visible)
      // Picking a valid next file directly replaces the completed one.
      const replaced = state?.mode==='single' && next.hasFile && state.step==='download'
        && !['done','download'].includes(next.step)
      if (state?.hasFile && (!next.hasFile || replaced)) {
        report('file_removed')
        begin(visible)
      }
      state = next
      open()
      if (next.hasFile && readyAt === null) {
        readyAt = elapsed()
        report(next.mode === 'single' ? 'file_ready' : 'batch_ready', { source })
      }
    },
    view: stepView,
    action(type: Action, extra?: Fields) {
      if (!flow || ended) return
      if (type === 'language_open') {
        picker = extra?.side === 'source' ? 'source' : 'target'
      } else if (type === 'language_pick' || type === 'language_dismiss') {
        if (!picker) return
        picker = undefined
      }
      last = type
      report(type, extra)
    },
    outcome() {
      if (!flow || ended) return {}
      return { flow, seq: ++seq, model: state.model, mode: state.mode }
    },
    // Attach timings to the established start event instead of sending a second one.
    start() {
      if (!flow || ended) return {}
      last = state.mode === 'batch' ? 'batch_start' : 'translation_start'
      return fields()
    },
    pause() {
      if (!flow || ended || visibleSince === null) return
      active = elapsed()
      visibleSince = null
      report('translator_pause')
    },
    resume() {
      if (!flow || ended || visibleSince !== null) return
      visibleSince = now()
      if (opened) report('translator_resume')
      else open()
    },
    exit(reason: 'navigation' | 'pagehide') {
      if (!flow || !opened || ended) return
      report('translator_exit', { reason })
      ended = true
    },
  }
}
