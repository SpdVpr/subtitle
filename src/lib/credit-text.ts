/** Credits with the right plural. Shared by server and client components. */
export function creditText(value: number, locale: string, tr: (key: string, ...args: unknown[]) => string) {
  const number = value.toLocaleString(locale)
  if (locale === 'cs') {
    const unit = !Number.isInteger(value) ? 'kreditu' : value === 1 ? 'kredit' : value >= 2 && value <= 4 ? 'kredity' : 'kreditů'
    return number + ' ' + unit
  }
  if (value === 1) return tr('1 credit')
  return tr('%1 credits', number)
}
