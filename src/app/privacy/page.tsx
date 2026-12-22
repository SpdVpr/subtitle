import { serverSite } from '@/i18n/server'
import { pageMetadata } from '@/lib/seo'

export default async function PrivacyPage({ params }: { params: Promise<{ locale?: string }> }) {
  const { tr, localPath } = serverSite((await params).locale)

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-blue-900 to-purple-900 p-4">
      <div className="max-w-4xl mx-auto bg-white/10 dark:bg-card/10 backdrop-blur-lg rounded-2xl p-8 border border-white/20 dark:border-border/20">
        <h1 className="text-4xl font-bold text-white mb-8 text-center">{tr("Privacy Policy")}</h1>
        
        <div className="space-y-6 text-white">
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr('Registration and ratings')}</h2>
            <p>{tr('Video recovery uses local file fingerprints and progress for up to 24 hours. Ratings can include the step, technical error, anonymous reference and time of the last change. Download reports may include a public release number and its OpenSubtitles page. Checkout analytics record an anonymous attempt, device type, source, pack and steps without card details. No local filename or video is stored for these features.')}</p>
            <p>{tr('Your browser keeps the original subtitle file for the return from checkout. For 48 hours your account can reuse the translated opening and its context. Expired copies are removed during scheduled cleanup. We use content fingerprints to measure repeated translations. Other accounts cannot use your sample.')}</p>
            <p>{tr('To prevent repeated free trials we compare the registration email, IP address and browser fingerprint. Quick ratings store the service, language, device type and optional reason. We link a rating comment to your account only if you request a reply.')}</p>
          </section>
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr('Audio transcription')}</h2>
            <p>{tr('Your browser extracts the selected audio. SubtitleBot sends short audio clips to DeepInfra and does not save the audio. Transcripts are cached for retries for 24 hours and cleared by the next daily cleanup.')}</p>
          </section>
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("Information We Collect")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("We collect information you provide directly to us, such as when you create an account, use our services, or contact us for support.")}
            </p>
          </section>
          
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("How We Use Your Information")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("We use the information we collect to provide, maintain, and improve our services, process transactions, and communicate with you.")}
            </p>
          </section>
          
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("Usage Statistics")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("To learn how the site is used we keep our own statistics, without cookies: the pages you view, the site you came from, and what you do here (searching for subtitles, using a tool, starting, finishing and downloading a translation, signing up, buying credits), together with device type, browser language and country. We do not store IP addresses. Visitors are only told apart by a fingerprint that changes every day, so you cannot be followed across days. For signed-in users the events are linked to the account. The data is deleted after 13 months and only the site owner can see it.")}
            </p>
            <p className="mt-3 text-gray-300 dark:text-muted-foreground leading-relaxed">{tr("Search statistics use a random reference per search to measure results, registrations and purchases. We filter search terms and display repeated phrases from three occurrences. Search records are marked for deletion after 14 days. After a direct import the tab can link a registration or checkout for 30 minutes.")}</p>
          </section>

          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("Information Sharing")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("We do not sell, trade, or otherwise transfer your personal information to third parties without your consent, except as described in this policy.")}
            </p>
          </section>
          
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("Data Security")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("We implement appropriate security measures to protect your personal information against unauthorized access, alteration, disclosure, or destruction.")}
            </p>
          </section>
          
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("File Processing")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("During email verification, this browser can keep one encrypted subtitle draft for recovery for 30 minutes. Use the same account and browser. Recovery does not start a translation.")}
            </p>
            <p className="mt-3 text-gray-300 dark:text-muted-foreground leading-relaxed">
              {tr("Subtitle files you upload are processed for translation purposes only and are not stored permanently on our servers. Files are automatically deleted after processing.")}
            </p>
          </section>
          
          <section>
            <h2 className="text-2xl font-semibold mb-4">{tr("Contact Us")}</h2>
            <p className="text-gray-300 dark:text-muted-foreground leading-relaxed">
              If you have any questions about this Privacy Policy, please contact us at support@subtitle-ai.com.
            </p>
          </section>
        </div>
        
        <div className="mt-8 text-center">
          <a 
            href={localPath("/")}
            className="inline-block bg-blue-600 hover:bg-blue-700 text-white font-medium py-2 px-6 rounded-lg transition-colors"
          >
            {tr("Back to Home")}
          </a>
        </div>
      </div>
    </div>
  )
}

export const metadata = pageMetadata({
  locale: "en",
  path: "/privacy",
  title: "Privacy Policy",
  description: "How SubtitleBot collects, uses and protects your data when you translate, edit or search for subtitles."
})
