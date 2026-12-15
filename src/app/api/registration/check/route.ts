import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { registrationIp } from '@/lib/registration-server'
import { registrationScore, registrationThreshold, validFingerprint } from '@/lib/registration-policy'
import rateLimiter, { RATE_LIMITS, createRateLimitResponse } from '@/lib/rate-limiter'
import { isDisposableEmail } from '@/lib/disposable-email'

/**
 * API endpoint to check if a registration should be allowed
 * and calculate suspicious score
 *
 * POST /api/registration/check
 * Body: { browserFingerprint: string }
 */
export async function POST(request: NextRequest) {
  try {
    // Get client IP address
    const ipAddress = registrationIp(request.headers)

    // Apply rate limiting
    const isLimited = rateLimiter.isRateLimited(
      `registration:${ipAddress}`,
      RATE_LIMITS.REGISTRATION.maxRequests,
      RATE_LIMITS.REGISTRATION.windowMs
    )

    if (isLimited) {
      const resetTime = rateLimiter.getResetTime(`registration:${ipAddress}`)
      return NextResponse.json(
        createRateLimitResponse(resetTime),
        {
          status: 429,
          headers: {
            'Retry-After': resetTime ? Math.ceil((resetTime - Date.now()) / 1000).toString() : '3600'
          }
        }
      )
    }

    const body = await request.json()
    const { browserFingerprint, email = '' } = body

    if (!validFingerprint(browserFingerprint)) {
      return NextResponse.json(
        { error: 'Browser fingerprint is required' },
        { status: 400 }
      )
    }

    // Get admin database
    const db = getAdminDb()
    const records=db.collection('registration_tracking')
    const [ips,browsers]=await Promise.all([
      ipAddress==='unknown' ? null : records.where('ipAddress','==',ipAddress).count().get(),
      records.where('browserFingerprint','==',browserFingerprint).count().get(),
    ])
    const duplicateIpCount=ips?.data().count ?? 0
    const duplicateFingerprintCount=browsers.data().count
    const disposable=isDisposableEmail(String(email))
    const suspiciousScore=registrationScore(duplicateIpCount,duplicateFingerprintCount,disposable)
    const isAllowed=suspiciousScore<registrationThreshold
    const reasons=disposable ? ['Disposable email'] : []
    const creditsToAward=0
    return NextResponse.json({
      success: true,
      isAllowed,
      suspiciousScore,
      creditsToAward,
      duplicateIpCount,
      duplicateFingerprintCount,
      reasons
    })
  } catch (error) {
    console.error('Error checking registration:', error)
    return NextResponse.json(
      {
        error: 'Failed to check registration',
        success: false
      },
      { status: 500 }
    )
  }
}
