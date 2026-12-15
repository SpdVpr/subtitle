export const trialThreshold = 50
export const registrationThreshold = 100

export function registrationScore(ips:number, browsers:number, disposable:boolean, sameMailbox=false) {
  if (disposable) return 100
  // Keep the existing registration blocking threshold. A repeat browser can
  // still sign up and purchase credits but cannot claim another first file.
  const combined=Math.min(40,ips*15)+Math.min(50,browsers*25)+(ips && browsers ? 20 : 0)
  return Math.min(100,Math.max(combined,browsers || sameMailbox ? trialThreshold : 0))
}

export function validFingerprint(value:unknown):value is string {
  // Earlier versions stored longer identifiers than today's base-36 hash.
  return typeof value==='string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value) && !/^(?:unknown|null|undefined)$/i.test(value)
}

export function mailboxIdentity(email:string) {
  const clean=email.trim().toLowerCase()
  const [name,domain]=clean.split('@')
  if (domain!=='gmail.com' && domain!=='googlemail.com') return clean
  return name.split('+')[0].replaceAll('.','')+'@gmail.com'
}

export function trackedTrialAllowed(data:Record<string,unknown>,uid:string) {
  return data.userId===uid && validFingerprint(data.browserFingerprint) &&
    Number(data.duplicateFingerprintCount || 0)===0 &&
    typeof data.suspiciousScore==='number' && data.suspiciousScore<trialThreshold
}
