import { NextRequest, NextResponse } from 'next/server'
import { getAdminDb } from '@/lib/firebase-admin'
import { verifyUser } from '@/lib/user-auth-server'

/**
 * API endpoint for users to view their feedback and admin replies
 *
 * GET /api/user/feedback  (Authorization: Bearer <Firebase ID token>)
 * The user is taken from the verified token; a ?userId= param is ignored.
 */
export async function GET(request: NextRequest) {
  try {
    const authUser = await verifyUser(request)
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    const userId = authUser.uid

    // Get Firestore instance
    const db = getAdminDb()
    if (!db) {
      return NextResponse.json({
        success: true,
        feedback: [],
        message: 'Database unavailable'
      })
    }

    // Get user's feedback
    const feedbackRef = db.collection('feedback')
      .where('userId', '==', userId)
      .orderBy('timestamp', 'desc')
      .limit(50)

    const snapshot = await feedbackRef.get()
    const feedback: any[] = []

    snapshot.forEach((doc) => {
      const data = doc.data()
      feedback.push({
        id: doc.id,
        feedback: data.feedback,
        timestamp: data.timestamp,
        submittedAt: data.submittedAt,
        locale: data.locale || 'en',
        url: data.url,
        status: data.status || 'new',
        priority: data.priority || 'normal',
        // Admin response - New format
        adminReply: data.adminReply || null,
        adminId: data.adminId || null,
        adminName: data.adminName || null,
        // Admin response - Old format (backward compatibility)
        adminResponse: data.adminResponse || null,
        repliedAt: data.repliedAt || null,
        updatedAt: data.updatedAt || null
      })
    })

    return NextResponse.json({
      success: true,
      feedback,
      total: feedback.length
    })

  } catch (error) {
    console.error('User feedback API error:', error)
    return NextResponse.json({
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get feedback'
    }, { status: 500 })
  }
}

