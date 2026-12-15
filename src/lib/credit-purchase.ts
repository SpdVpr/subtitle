export type CheckoutSource = 'store' | 'translator' | 'next-file' | 'batch'
export const sources: CheckoutSource[] = ['store', 'translator', 'next-file', 'batch']
export type Pack = { credits: number; price: number; currency: string; priceId?: string }
export const validSession = (id: unknown): id is string =>
  typeof id === 'string' && /^cs_(test|live)_[A-Za-z0-9]{8,180}$/.test(id)

export function packOptions(packs: readonly Pack[], balance: number, cost: number) {
  const shortfall = Math.max(0, cost - balance)
  const choices = packs.map(pack => ({
    ...pack, enough: pack.credits >= shortfall, remaining: balance + pack.credits - cost,
    files: cost ? Math.floor(pack.credits / cost) : 0,
  }))
  const recommended = choices.filter(pack => pack.enough).sort((a, b) => a.price - b.price)[0]
  return { choices, shortfall, recommended }
}

// A success URL is not a receipt. Only the server-side webhook writes both
// the payment and the credit transaction, atomically, under this session ID.
export function verifiedReceipt(id: string, uid: string, payment: Record<string, unknown> | undefined,
  transaction: Record<string, unknown> | undefined, packs: readonly Pack[]) {
  if (!validSession(id) || !uid || !payment || !transaction || payment.status !== 'completed') return null
  const pack = packs.find(item => item.credits === payment.credits)
  if (!pack || payment.amount !== pack.price * 100 || transaction.amountPaid !== payment.amount ||
      transaction.credits !== pack.credits || transaction.type !== 'credit') return null
  if (![payment, transaction].every(item => item.userId === uid && item.stripeSessionId === id &&
      String(item.currency).toUpperCase() === pack.currency)) return null
  return { credits: pack.credits, amount: pack.price, currency: pack.currency }
}

export const pendingKey = 'subtitlebot_pending_translation'
export const previousKey = 'subtitlebot.previous.v1'

// Retain one prior selection in this tab for back navigation. Never evict
// the active file for the backup, or send file contents to localStorage.
export function storeDraft(storage: Storage, next: string) {
  const prior = storage.getItem(pendingKey)
  storage.removeItem(previousKey)
  storage.setItem(pendingKey, next)
  if (prior && prior.length < 1000000) {
    try { storage.setItem(previousKey, prior) } catch { /* Optional back navigation. */ }
  }
}

export function readDraft(storage: Storage, selected: string | null, uid?: string) {
  let reason = 'storage'
  try {
    for (const key of selected ? [pendingKey, previousKey] : [pendingKey]) {
      const raw = storage.getItem(key)
      if (!raw) continue
      reason = 'unreadable'
      const draft = JSON.parse(raw)
      if (selected && draft?.selection !== selected) { reason = 'replaced'; continue }
      if (draft?.owner && draft.owner !== uid) return { reason: 'owner' }
      if (!draft?.name || !draft?.content) return { reason: 'unreadable' }
      if (key === previousKey) {
        reason = 'storage'
        storeDraft(storage, raw)
      }
      return { draft }
    }
    return { reason: reason === 'storage' ? 'missing' : reason }
  } catch { return { reason } }
}
export const checkoutKey = 'subtitlebot.credit-return.v1'
export const purchaseChannel = 'subtitlebot.credit-confirmed.v1'
export const returnLifetime = 24 * 60 * 60 * 1000

export function resumeSelection(raw: string | null, draftRaw: string | null, uid: string, sessionId: string, now: number) {
  if (!raw || !draftRaw || !validSession(sessionId)) return null
  try {
    const attempt = JSON.parse(raw)
    const draft = JSON.parse(draftRaw)
    if (attempt.uid !== uid || attempt.sessionId !== sessionId || !Number.isFinite(attempt.createdAt) ||
        attempt.createdAt > now || now - attempt.createdAt > returnLifetime || draft.owner !== uid ||
        !attempt.selection || attempt.selection !== draft.selection || !draft.content) return null
    return String(attempt.selection)
  } catch { return null }
}

export function nextEpisode(title: string) {
  // Use only public catalog/search titles, never turn a local file name into a search.
  const part = title.trim().match(/^(.+?)\s+(?:S(\d{1,2})\s*E(\d{1,3})|(\d{1,2})x(\d{1,3}))$/i)
  if (!part) return null
  const series = part[1].replace(/\s+\(\d{4}\)$/, '')
  const season = Number(part[2] ?? part[4])
  const next = Number(part[3] ?? part[5]) + 1
  if (next > 999) return null
  const code = 'S' + String(season).padStart(2, '0') + 'E' + String(next).padStart(2, '0')
  return { series, code, query: series + ' ' + code }
}
