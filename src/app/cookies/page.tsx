import { serverSite } from '@/i18n/server'
import { pageMetadata } from '@/lib/seo'
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ArrowLeft, Cookie, Shield, Settings, BarChart3, Globe } from "lucide-react"

export default async function CookiePolicyPage({ params }: { params: Promise<{ locale?: string }> }) {
  const { tr, localPath } = serverSite((await params).locale)

  const lastUpdated = tr("December 25, 2024")

  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-4 py-12 max-w-4xl">
        {/* Header */}
        <div className="mb-8">
          <Button variant="ghost" asChild className="mb-4">
            <Link href={localPath("/")} className="flex items-center gap-2">
              <ArrowLeft className="h-4 w-4" />
              {tr("Back to Home")}
            </Link>
          </Button>
          <div className="text-center">
            <div className="flex items-center justify-center gap-2 mb-4">
              <Cookie className="h-8 w-8 text-primary" />
              <h1 className="text-4xl font-bold text-foreground">{tr("Cookie Policy")}</h1>
            </div>
            <p className="text-muted-foreground">
              {tr("Last updated:")} {lastUpdated}
            </p>
          </div>
        </div>

        {/* Introduction */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>{tr("What Are Cookies?")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground leading-relaxed">
              {tr("Cookies are small text files that are stored on your device when you visit our website. They help us provide you with a better experience by remembering your preferences and understanding how you use our service.")}
            </p>
            <p className="text-muted-foreground leading-relaxed">
              {tr("This Cookie Policy explains what cookies we use, why we use them, and how you can control them.")}
            </p>
          </CardContent>
        </Card>

        {/* Types of Cookies */}
        <div className="space-y-6 mb-8">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-primary" />
                {tr("Essential Cookies")}
              </CardTitle>
              <CardDescription>
                {tr("Required for the website to function properly")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-muted-foreground leading-relaxed">
                {tr("These cookies are necessary for our website to work correctly. They enable core functionality such as security, network management, and accessibility.")}
              </p>
              <div className="bg-muted/50 p-4 rounded-lg">
                <h4 className="font-semibold text-foreground mb-2">{tr("Examples:")}</h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                  <li>{tr("Authentication cookies to keep you logged in")}</li>
                  <li>{tr("Security cookies to prevent fraud")}</li>
                  <li>{tr("Load balancing cookies for optimal performance")}</li>
                  <li>{tr("Session cookies for form submissions")}</li>
                </ul>
              </div>
              <p className="text-sm text-muted-foreground">
                <strong>{tr("Can be disabled:")}</strong> {tr("No - these are essential for the website to function")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5 text-primary" />
                {tr("Analytics Cookies")}
              </CardTitle>
              <CardDescription>
                {tr("Help us understand how visitors use our website")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-muted-foreground leading-relaxed">
                {tr("These cookies collect information about how you use our website, such as which pages you visit and how long you spend on each page. This helps us improve our service.")}
              </p>
              <div className="bg-muted/50 p-4 rounded-lg">
                <h4 className="font-semibold text-foreground mb-2">{tr("Examples:")}</h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                  <li>{tr("Google Analytics cookies")}</li>
                  <li>{tr("Page view tracking")}</li>
                  <li>{tr("User journey analysis")}</li>
                  <li>{tr("Performance monitoring")}</li>
                </ul>
              </div>
              <p className="text-sm text-muted-foreground">
                <strong>{tr("Can be disabled:")}</strong> {tr("Yes - through your browser settings or our cookie preferences")}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-primary" />
                {tr("Functional Cookies")}
              </CardTitle>
              <CardDescription>
                {tr("Remember your preferences and settings")}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-muted-foreground leading-relaxed">
                {tr("These cookies remember choices you make to improve your experience, such as your preferred language or theme settings.")}
              </p>
              <div className="bg-muted/50 p-4 rounded-lg">
                <h4 className="font-semibold text-foreground mb-2">{tr("Examples:")}</h4>
                <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                  <li>{tr("Theme preference (light/dark mode)")}</li>
                  <li>{tr("Language selection")}</li>
                  <li>{tr("Recently used features")}</li>
                  <li>{tr("User interface preferences")}</li>
                </ul>
              </div>
              <p className="text-sm text-muted-foreground">
                <strong>{tr("Can be disabled:")}</strong> {tr("Yes - but some features may not work as expected")}
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Third-Party Cookies */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-primary" />
              {tr("Third-Party Cookies")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground leading-relaxed">
              {tr("We use some third-party services that may set their own cookies:")}
            </p>
            <div className="space-y-4">
              <div className="border-l-4 border-primary pl-4">
                <h4 className="font-semibold text-foreground">{tr("Google Analytics")}</h4>
                <p className="text-sm text-muted-foreground">
                  {tr("Helps us understand website usage and improve our service.")}
                </p>
              </div>
              <div className="border-l-4 border-primary pl-4">
                <h4 className="font-semibold text-foreground">Stripe</h4>
                <p className="text-sm text-muted-foreground">
                  {tr("Processes payments securely and prevents fraud.")}
                </p>
              </div>
              <div className="border-l-4 border-primary pl-4">
                <h4 className="font-semibold text-foreground">Firebase</h4>
                <p className="text-sm text-muted-foreground">
                  {tr("Provides authentication and database services.")}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Managing Cookies */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              {tr("Managing Your Cookie Preferences")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-muted-foreground leading-relaxed">
              {tr("You have several options for managing cookies:")}
            </p>
            <div className="space-y-4">
              <div>
                <h4 className="font-semibold text-foreground mb-2">{tr("Browser Settings")}</h4>
                <p className="text-sm text-muted-foreground mb-2">
                  {tr("Most browsers allow you to control cookies through their settings:")}
                </p>
                <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground ml-4">
                  <li>{tr("Block all cookies")}</li>
                  <li>{tr("Block third-party cookies only")}</li>
                  <li>{tr("Delete cookies when you close your browser")}</li>
                  <li>{tr("Get notified when cookies are set")}</li>
                </ul>
              </div>
              <div>
                <h4 className="font-semibold text-foreground mb-2">{tr("Our Cookie Preferences")}</h4>
                <p className="text-sm text-muted-foreground mb-3">
                  {tr("You can manage your cookie preferences for our website specifically:")}
                </p>
                <Button variant="outline" size="sm">
                  {tr("Manage Cookie Preferences")}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Contact */}
        <Card>
          <CardHeader>
            <CardTitle>{tr("Questions About Cookies?")}</CardTitle>
            <CardDescription>
              {tr("If you have any questions about our use of cookies, please contact us.")}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-4">
              <Button asChild>
                <Link href={localPath("/contact")}>
                  {tr("Contact Us")}
                </Link>
              </Button>
              <Button variant="outline" asChild>
                <Link href={localPath("/privacy")}>
                  {tr("Privacy Policy")}
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export const metadata = pageMetadata({
  locale: "en",
  path: "/cookies",
  title: "Cookie Policy",
  description: "Learn which cookies SubtitleBot uses, what they are for and how you can change your cookie preferences at any time."
})