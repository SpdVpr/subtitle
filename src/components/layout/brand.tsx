import Link from 'next/link'

export function Brand({ href }: { href: string }) {
  return <Link href={href} prefetch={false} aria-label="SubtitleBot" className="sb-brand" dir="ltr">
    <svg aria-hidden="true" width="48" height="46" viewBox="0 0 52 50" fill="none">
      <path d="M29 15 34 5" stroke="#092531" strokeWidth="3.2" strokeLinecap="round"/>
      <circle cx="34" cy="5" r="4" fill="#ffbc47" stroke="#092531" strokeWidth="2"/>
      <rect x="1" y="23" width="50" height="14" rx="6" fill="#e13922" stroke="#092531" strokeWidth="2"/>
      <path d="M5 26Q5 12 20 12h12q15 0 15 14v6q0 11-11 11H24L14 49v-6Q5 42 5 32Z" fill="#f5472c" stroke="#092531" strokeWidth="2.2" strokeLinejoin="round"/>
      <rect x="10" y="18" width="32" height="20" rx="9" fill="#092531"/>
      <path d="M12 19q3-4 9-4" stroke="#ffac77" strokeWidth="2" strokeLinecap="round"/>
      <g fill="#ffde8e"><rect x="17" y="22.5" width="5.6" height="11" rx="2.8"/><rect x="29.4" y="22.5" width="5.6" height="11" rx="2.8"/></g>
    </svg>
    <span>Subtitle<b>Bot</b></span>
  </Link>
}
