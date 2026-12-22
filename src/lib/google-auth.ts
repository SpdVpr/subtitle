export type GooglePhase = 'init' | 'popup' | 'profile' | 'check' | 'record'
export type GoogleReason = 'blocked' | 'cancelled' | 'storage' | 'network' | 'unsupported' | 'configuration' |
  'account' | 'throttled' | 'denied' | 'unavailable' | 'permissions' | 'failed'

export class GoogleFailure extends Error {
  phase: GooglePhase
  reason: GoogleReason
  constructor(phase:GooglePhase,reason:GoogleReason) {
    super('Google sign-in failed')
    this.phase=phase
    this.reason=reason
  }
}

// Never send a Firebase error message, account identifier or credential to analytics.
export function googleFailure(error:unknown, phase:GooglePhase='popup') {
  if (error instanceof GoogleFailure) return error
  const code=(error as {code?:unknown})?.code
  let reason:GoogleReason='failed'
  switch (code) {
    case 'auth/popup-blocked': reason='blocked'; break
    case 'auth/cancelled-popup-request':
    case 'auth/popup-closed-by-user': reason='cancelled'; break
    case 'auth/web-storage-unsupported': reason='storage'; break
    case 'auth/operation-not-supported-in-this-environment': reason='unsupported'; break
    case 'auth/network-request-failed':
    case 'unavailable': reason='network'; break
    case 'auth/unauthorized-domain':
    case 'auth/operation-not-allowed':
    case 'auth/invalid-api-key': reason='configuration'; break
    case 'auth/account-exists-with-different-credential':
    case 'auth/credential-already-in-use': reason='account'; break
    case 'auth/user-disabled': reason='denied'; break
    case 'permission-denied': reason='permissions'; break
    case 'auth/too-many-requests': reason='throttled'; break
    default:
      if ((error as Error)?.name==='SecurityError') reason='storage'
      else if ((error as Error)?.name==='TimeoutError' || phase==='check' && error instanceof TypeError) reason='network'
  }
  return new GoogleFailure(phase,reason)
}

export function googleHint(reason:GoogleReason,tr:(key:string)=>string) {
  switch(reason) {
    case 'blocked': return tr('Allow pop-ups for SubtitleBot and try Google again, or continue with email below.')
    case 'cancelled': return tr('The Google window closed. Try again or continue with email below.')
    case 'storage':
    case 'unsupported': return tr('Open this page in your regular browser and allow site storage, or continue with email below.')
    case 'network': return tr('Check your connection and try again.')
    case 'account': return tr('Sign in with the method you used when you created your account.')
    case 'throttled': return tr('Too many requests. Try again shortly.')
    case 'denied': return tr('We could not verify this account. Contact support if you need help.')
    default: return tr('Google sign-in did not finish. Try again or continue with email below.')
  }
}

export function googleProfileUpdate(account:{displayName:string|null;photoURL:string|null;emailVerified:boolean}) {
  return {
    ...(account.displayName ? { displayName:account.displayName } : {}),
    ...(account.photoURL ? { photoURL:account.photoURL } : {}),
    emailVerified:account.emailVerified,
  }
}
