import type { TrafficProps } from './client'
import type { TrafficEventType } from './core'

type VideoEvent = Extract<TrafficEventType, `generation_${string}`>

// Kept in memory only. Changing track, signing in, retrying or running a
// preview must not turn a single selection into several different videos.
export function videoTracker(send:(type:VideoEvent, props:TrafficProps)=>void) {
  let flow = ''
  let order = 0
  let gate = ''
  function event(type:VideoEvent, props:TrafficProps={}) {
    try { send(type, {flow, order:++order, ...props}) } catch { /* telemetry is optional */ }
  }
  function step(step:string, props:TrafficProps={}) {
    event('generation_step',{step,...props})
  }
  return {
    event, step, attempt:()=>flow,
    select(name:string) {
      try {
        flow = Array.from(crypto.getRandomValues(new Uint8Array(8)), b=>b.toString(16).padStart(2,'0')).join('')
      } catch { flow='' }
      order=0
      gate=''
      const ext=name.split('.').pop()?.toLowerCase()
      const format=ext && /^(mkv|mp4|webm|mov|avi|m4a|mp3|wav|ogg|flac|aac)$/.test(ext) ? ext : 'other'
      event('generation_select',{format})
    },
    remove() {
      if (flow) step('remove')
      flow=''
      gate=''
    },
    gate(value:string, props:TrafficProps={}) {
      if (value===gate) return
      gate=value
      if (value) step(value,props)
    },
  }
}
