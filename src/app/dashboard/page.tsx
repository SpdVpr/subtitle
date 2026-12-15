'use client'
import { useSite } from '@/i18n/client'

import { authFetch } from '@/lib/auth-fetch'
import { useState, useEffect, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  FileText,
  Zap,
  Calendar,
  TrendingUp,
  CheckCircle,
  X,
  Coins,
  ArrowRight,
  Loader2,
  MessageSquare,
  Gamepad2,
  ExternalLink,
  Film
} from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'
import { EmailVerificationGuard } from '@/components/auth/email-verification-guard'
import { CreditsCard } from '@/components/ui/credits-display'
import { HistoryTabs } from '@/components/dashboard/history-tabs'
import { AnalyticsDashboard } from '@/components/analytics/analytics-dashboard'
import { FeedbackWidget } from '@/components/dashboard/feedback-widget'
import { FavoriteLanguagesManager } from '@/components/translation/favorite-languages-manager'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BarChart3, Settings } from 'lucide-react'
import Link from 'next/link'

function DashboardPageInner() {
  const { tr, localPath } = useSite()

  const { user, loading: authLoading } = useAuth()
  const [showSuccessAlert, setShowSuccessAlert] = useState(false)
  const [dashboardStats, setDashboardStats] = useState({
    totalTranslations: 0,
    creditsUsed: 0,
    loading: true
  })
  const searchParams = useSearchParams()

  // Load dashboard statistics
  useEffect(() => {
    const loadDashboardStats = async () => {
      if (!user) return

      try {
        // Fetch analytics data which now includes creditsUsed
        const analyticsResponse = await authFetch(`/api/analytics?userId=${user.uid}&period=month`)

        let totalTranslations = 0
        let creditsUsed = 0

        if (analyticsResponse.ok) {
          const result = await analyticsResponse.json()
          totalTranslations = result.data.totalTranslations || 0
          creditsUsed = result.data.creditsUsed || 0
          console.log('📊 Dashboard analytics loaded:', { totalTranslations, creditsUsed })
        }

        setDashboardStats({
          totalTranslations,
          creditsUsed,
          loading: false
        })
      } catch (error) {
        console.error('Failed to load dashboard stats:', error)
        setDashboardStats({
          totalTranslations: 0,
          creditsUsed: 0,
          loading: false
        })
      }
    }

    loadDashboardStats()
  }, [user])

  useEffect(() => {
    const success = searchParams.get('success')
    const credits = searchParams.get('credits')

    if (success && credits) {
      setShowSuccessAlert(true)
      // Auto-hide after 10 seconds
      const timer = setTimeout(() => {
        setShowSuccessAlert(false)
      }, 10000)

      return () => clearTimeout(timer)
    }
  }, [searchParams])

  const router = useRouter()

  // Redirect to login if not authenticated (after auth check completes)
  useEffect(() => {
    if (!authLoading && !user) {
      router.push(localPath('/login'))
    }
  }, [authLoading, user, router])

  if (authLoading || !user) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
          <p className="text-muted-foreground">{tr("Loading your dashboard...")}</p>
        </div>
      </div>
    )
  }

  return (
    <EmailVerificationGuard>
      <div className="min-h-screen bg-background">
        <div className="sb-width sb-dashboard py-8">
          {/* Success Alert */}
          {showSuccessAlert && (
            <Alert className="mb-6 border-primary/20 bg-primary/5">
              <CheckCircle className="h-4 w-4 text-primary" />
              <AlertDescription className="text-foreground">
                <div className="flex items-center justify-between">
                  <span>
                    {tr("🎉 Credits purchased successfully! You can now use premium translation features.")}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSuccessAlert(false)}
                    className="text-primary hover:text-primary/80"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* Header */}
          <div className="mb-6 sm:mb-8">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground mb-2">
              {tr("Welcome back,")} {user.displayName || user.email}!
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              {tr("Here's your account overview and translation activity.")}
            </p>
          </div>

          {/* UltiQuiz Promo Banner */}
          <Link
            href="https://ultiquiz.com"
            target="_blank"
            rel="noopener noreferrer"
            className="group block mb-6 sm:mb-8"
          >
            <div className="rounded-xl border bg-card p-4 hover:border-primary">
              <div className="hidden from-amber-400/10 to-transparent rounded-bl-full" />
              <div className="relative flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg bg-primary flex items-center justify-center shadow-md shadow-amber-500/20 flex-shrink-0">
                    <Gamepad2 className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-foreground">UltiQuiz</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 font-medium">
                        {tr("From Our Studio")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {tr("🎬 Can you guess the movie from a single frame? Test your cinema knowledge!")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 ml-3">
                  <span className="hidden sm:inline text-xs font-medium text-amber-600 dark:text-amber-400 group-hover:underline">{tr("Play Now")}</span>
                  <ExternalLink className="w-4 h-4 text-amber-500 group-hover:text-amber-600 transition-colors" />
                </div>
              </div>
            </div>
          </Link>

          {/* Dashboard Tabs */}
          <Tabs defaultValue="overview" className="w-full">
            <TabsList className="grid w-full grid-cols-3 max-w-lg mx-auto mb-6 sm:mb-8">
              <TabsTrigger value="overview" className="flex items-center space-x-1 sm:space-x-2 text-xs sm:text-sm">
                <Zap className="w-3 h-3 sm:w-4 sm:h-4" />
                <span className="hidden xs:inline">{tr("Overview")}</span>
                <span className="xs:hidden">{tr("Stats")}</span>
              </TabsTrigger>
              <TabsTrigger value="analytics" className="flex items-center space-x-1 sm:space-x-2 text-xs sm:text-sm">
                <BarChart3 className="w-3 h-3 sm:w-4 sm:h-4" />
                <span className="hidden xs:inline">{tr("Analytics")}</span>
                <span className="xs:hidden">{tr("Charts")}</span>
              </TabsTrigger>
              <TabsTrigger value="settings" className="flex items-center space-x-1 sm:space-x-2 text-xs sm:text-sm">
                <Settings className="w-3 h-3 sm:w-4 sm:h-4" />
                <span className="hidden xs:inline">{tr("Settings")}</span>
                <span className="xs:hidden">{tr("Config")}</span>
              </TabsTrigger>
            </TabsList>

            {/* Overview Tab */}
            <TabsContent value="overview">
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4 sm:gap-6 lg:gap-8">
                {/* Left Column - Credits & Quick Actions */}
                <div className="xl:col-span-1 space-y-4 sm:space-y-6">
                  {/* Credits Card */}
                  <CreditsCard />

                  {/* Quick Actions */}
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center space-x-2">
                        <Zap className="w-5 h-5 text-primary" />
                        <span>{tr("Quick Actions")}</span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Button asChild className="w-full justify-between">
                        <Link href={localPath("/translate")}>
                          <span>{tr("Translate Subtitles")}</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </Button>
                      <Button variant="outline" asChild className="w-full justify-between">
                        <Link href={localPath("/subtitles-search")}>
                          <span>{tr("Find Subtitles")}</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </Button>
                      <Button variant="outline" asChild className="w-full justify-between">
                        <Link href={localPath("/batch")}>
                          <span>{tr("Batch Processing")}</span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </Button>
                      <Button variant="outline" asChild className="w-full justify-between">
                        <Link href={localPath("/feedback")}>
                          <span className="flex items-center gap-2">
                            <MessageSquare className="w-4 h-4" />
                            {tr("Share Feedback")}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </Button>
                      <Button variant="outline" asChild className="w-full justify-between">
                        <Link href={localPath("/my-feedback")}>
                          <span className="flex items-center gap-2">
                            <MessageSquare className="w-4 h-4" />
                            {tr("My Feedback")}
                          </span>
                          <ArrowRight className="w-4 h-4" />
                        </Link>
                      </Button>
                    </CardContent>
                  </Card>
                </div>

                {/* Right Column - Stats & Activity */}
                <div className="xl:col-span-2 space-y-4 sm:space-y-6">
                  {/* Usage Stats */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    <Card>
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center space-x-2">
                          <FileText className="w-5 h-5 text-primary" />
                          <span>{tr("Translations")}</span>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="text-3xl font-bold text-primary mb-2">
                          {dashboardStats.loading ? (
                            <Loader2 className="h-8 w-8 animate-spin" />
                          ) : (
                            dashboardStats.totalTranslations
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {tr("Files translated this month")}
                        </p>
                      </CardContent>
                    </Card>

                    <Card>
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-center space-x-2">
                          <TrendingUp className="w-5 h-5 text-purple-600" />
                          <span>{tr("Credits Used")}</span>
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        <div className="text-3xl font-bold text-purple-600 mb-2">
                          {dashboardStats.loading ? (
                            <Loader2 className="h-8 w-8 animate-spin" />
                          ) : (
                            dashboardStats.creditsUsed.toFixed(1)
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">
                          {tr("Credits spent this month")}
                        </p>
                      </CardContent>
                    </Card>
                  </div>

                  {/* History Tabs - Translation & Credit History */}
                  <HistoryTabs />

                  {/* Feedback Widget */}
                  <FeedbackWidget locale="en" />

                  {/* Getting Started Guide */}
                  <Card className="border-primary/20 bg-primary/5">
                    <CardHeader>
                      <CardTitle className="text-foreground">{tr("🚀 Getting Started")}</CardTitle>
                      <CardDescription className="text-muted-foreground">
                        {tr("Make the most of your credits with these tips")}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="flex items-start space-x-3">
                        <div className="w-6 h-6 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                          <span className="text-xs font-bold text-primary">1</span>
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{tr("Upload your SRT file")}</p>
                          <p className="text-sm text-muted-foreground">{tr("Support for various subtitle formats")}</p>
                        </div>
                      </div>
                      <div className="flex items-start space-x-3">
                        <div className="w-6 h-6 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                          <span className="text-xs font-bold text-primary">2</span>
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{tr("Choose your AI service")}</p>
                          <p className="text-sm text-muted-foreground">{tr("First complete file free in either quality; then 0.5 Standard or 1.5 Premium credits per 20 subtitles")}</p>
                        </div>
                      </div>
                      <div className="flex items-start space-x-3">
                        <div className="w-6 h-6 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                          <span className="text-xs font-bold text-primary">3</span>
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{tr("Download your translation")}</p>
                          <p className="text-sm text-muted-foreground">{tr("Review, edit, and download the translated subtitle file")}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </TabsContent>

            {/* Analytics Tab */}
            <TabsContent value="analytics">
              <AnalyticsDashboard />
            </TabsContent>

            {/* Settings Tab */}
            <TabsContent value="settings">
              <div className="space-y-6">
                <FavoriteLanguagesManager />
              </div>
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </EmailVerificationGuard>
  )
}

export default function DashboardPage() {
  return (
    <Suspense fallback={null}>
      <DashboardPageInner />
    </Suspense>
  )
}
