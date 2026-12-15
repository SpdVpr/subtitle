// USD per million text tokens, checked 2026-12-14. Price snapshots are only
// used when the response has usage but no provider cost. Never reprice history.
// https://vercel.com/ai-gateway/models/google/gemini-3.8-flash
// https://vercel.com/ai-gateway/models/google/gemini-3.1-pro-preview
// https://ai.google.dev/gemini-api/docs/pricing
const rates: Record<string, [number, number, number]> = {
  'google/gemini-3.8-flash': [0.75, 3.75, 0.08],
  'google/gemini-3.1-pro-preview': [2, 12, 0.2],
  'gemini-3-flash-preview': [0.5, 3, 0.05],
  'gemini-3.1-pro-preview': [2, 12, 0.2],
}

export type Meter = ReturnType<typeof newMeter>
export const newMeter = () => ({
  calls: 0, input: 0, output: 0, cached: 0, reported: 0, estimated: 0, unknown: 0,
  reportedUsd: 0, estimatedUsd: 0, models: [] as string[],
})
const tokens = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0

export function recordCall(meter: Meter | undefined, model: string, input?: number, output?: number,
  cached = 0, cost?: unknown) {
  if (!meter) return
  meter.calls++
  if (!meter.models.includes(model)) meter.models.push(model)
  if (tokens(input)) meter.input += input
  if (tokens(output)) meter.output += output
  if (tokens(cached)) meter.cached += cached
  const charge = typeof cost === 'string' && cost.trim() ? Number(cost) : cost
  if (typeof charge === 'number' && Number.isFinite(charge) && charge >= 0) {
    meter.reported++
    meter.reportedUsd += charge
    return
  }
  const rate = rates[model]
  if (!rate || !tokens(input) || !tokens(output) || !tokens(cached) || cached > input || input > 200000) {
    meter.unknown++
    return
  }
  meter.estimated++
  meter.estimatedUsd += ((input - cached) * rate[0] + output * rate[1] + cached * rate[2]) / 1e6
}
