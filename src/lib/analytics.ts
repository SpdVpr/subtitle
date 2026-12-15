'use client'

import { activeFinder, searchStep } from './traffic/finder-client'
import { track, type TrafficProps } from '@/lib/traffic/client'

// Google Analytics 4 implementation
declare global {
  interface Window {
    gtag: (...args: any[]) => void
    dataLayer: any[]
  }
}

export const GA_TRACKING_ID = process.env.NEXT_PUBLIC_GA_TRACKING_ID || 'G-N2JMW8FGB1'

// Initialize Google Analytics
export const initGA = () => {
  // Only run on client side and in production
  if (typeof window === 'undefined' || process.env.NODE_ENV !== 'production') return
  if (document.querySelector(`script[data-subtitlebot-ga="${GA_TRACKING_ID}"]`)) return
  
  // Load gtag script
  const script1 = document.createElement('script')
  script1.async = true
  script1.dataset.subtitlebotGa = GA_TRACKING_ID
  script1.src = `https://www.googletagmanager.com/gtag/js?id=${GA_TRACKING_ID}`
  document.head.appendChild(script1)

  // Initialize dataLayer and gtag
  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag() {
    window.dataLayer.push(arguments)
  }
  
  window.gtag('js', new Date())
  window.gtag('config', GA_TRACKING_ID, {
    page_title: document.title,
    page_location: window.location.href,
  })
}

// Track page views
export const trackPageView = (url: string, title?: string) => {
  if (typeof window === 'undefined' || !window.gtag) return
  
  window.gtag('config', GA_TRACKING_ID, {
    page_path: url,
    page_title: title || document.title,
  })
}

// Track custom events
export const trackEvent = (
  action: string,
  category: string = 'general',
  label?: string,
  value?: number,
  customParameters?: Record<string, any>
) => {
  if (typeof window === 'undefined' || !window.gtag) return
  
  window.gtag('event', action, {
    event_category: category,
    event_label: label,
    value: value,
    ...customParameters
  })
}

// Specific tracking functions for subtitle app. Each one reports to Google
// Analytics (only with cookie consent) and to our own cookieless statistics
// (src/lib/traffic, shown on /admin), so every call site feeds both.
const kb = (bytes: number) => Math.round((Number(bytes) || 0) / 1024)
const errorReason = (message: string) => String(message || 'unknown').replace(/\d+/g, '#').slice(0, 60)

export const analytics = {
  // Translation events
  translationStarted: (sourceLanguage: string, targetLanguage: string, fileSize: number, decision?: TrafficProps) => {
    trackEvent('translation_started', 'translation', `${sourceLanguage}_to_${targetLanguage}`, fileSize)
    track('translation_start', { ...decision, target: undefined, from: sourceLanguage, to: targetLanguage, kb: kb(fileSize) })
  },

  translationIntent: (source: string) => {
    trackEvent('translate_intent', 'activation', source)
    track('translate_intent', { from: source })
  },
  
  translationCompleted: (sourceLanguage: string, targetLanguage: string, duration: number, subtitleCount: number, free?: boolean, flow?: TrafficProps) => {
    trackEvent('translation_completed', 'translation', `${sourceLanguage}_to_${targetLanguage}`, duration, {
      subtitle_count: subtitleCount,
      processing_time: duration
    })
    track('translation_done', { ...flow, from: sourceLanguage, to: targetLanguage, sec: Math.round(duration / 1000), lines: subtitleCount, free })
  },
  
  translationFailed: (sourceLanguage: string, targetLanguage: string, error: string, flow?: TrafficProps) => {
    trackEvent('translation_failed', 'translation', `${sourceLanguage}_to_${targetLanguage}`, undefined, {
      error_message: error
    })
    track('translation_fail', { ...flow, from: sourceLanguage, to: targetLanguage, error: errorReason(error) })
  },

  // File events
  fileUploaded: (fileType: string, fileSize: number) => {
    trackEvent('file_uploaded', 'file', fileType, fileSize)
    track('file_upload', { ext: fileType.toLowerCase().slice(0, 10), kb: kb(fileSize) })
  },
  
  fileDownloaded: (fileType: string, language: string, flow?: TrafficProps) => {
    trackEvent('file_downloaded', 'file', `${fileType}_${language}`)
    track('download', { ...flow, ext: fileType.toLowerCase().slice(0, 10), lang: language })
  },

  subtitleSearchCompleted: (source: 'opensubtitles' | 'jimaku', language: string, resultCount: number, shown?: { displayed: number; matched: number }) => {
    trackEvent('subtitle_search_completed', 'subtitle_search', `${source}_${language}`, resultCount)
    track('search', { source, lang: language, results: resultCount, ...shown })
  },

  subtitleSourceOpened: (source: 'opensubtitles' | 'jimaku') => {
    trackEvent('subtitle_source_opened', 'subtitle_search', source)
    track('search_open', { source })
  },

  // Catalog title pages (/subtitles/movie/... and /subtitles/tv/...)
  catalogLanguageChecked: (title: string, language: string, status: string) => {
    trackEvent('catalog_language_checked', 'catalog', `${title}:${language}:${status}`)
    track('catalog_check', { title, lang: language, status })
  },

  catalogSourceOpened: (title: string, language: string) => {
    trackEvent('catalog_source_opened', 'catalog', `${title}:${language}`)
    track('catalog_open', { title, lang: language })
  },

  catalogTranslateClicked: (title: string, language: string, status: string) => {
    trackEvent('catalog_translate_clicked', 'catalog', `${title}:${language}:${status}`)
    track('catalog_translate', { title, lang: language, status })
  },

  subtitleToolUsed: (tool: string) => {
    trackEvent('subtitle_tool_used', 'subtitle_tools', tool)
    track('tool_use', { tool })
  },

  subtitleToolExported: (tool: string) => {
    trackEvent('subtitle_tool_exported', 'subtitle_tools', tool)
    track('tool_export', { tool })
  },

  // User events
  userRegistered: (method: string) => {
    trackEvent('sign_up', 'user', method)
    track('signup', { method })
    searchStep(activeFinder(),'signup')
  },

  signUpStarted: (method: string) => {
    trackEvent('sign_up_started', 'user', method)
    track('signup_start', { method })
  },

  emailVerified: (method: string) => {
    trackEvent('email_verified', 'user', method)
    track('email_verified', { method })
  },
  
  userLoggedIn: (method: string) => {
    trackEvent('login', 'user', method)
    track('login', { method })
  },

  // Feature usage
  favoriteLanguageAdded: (language: string) => {
    trackEvent('favorite_language_added', 'feature', language)
  },
  
  favoriteLanguageRemoved: (language: string) => {
    trackEvent('favorite_language_removed', 'feature', language)
  },
  
  batchTranslationStarted: (fileCount: number, targetLanguage: string, decision?: TrafficProps) => {
    trackEvent('batch_translation_started', 'batch', targetLanguage, fileCount)
    track('batch_start', { ...decision, files: fileCount, to: targetLanguage })
  },

  // Video tools
  videoToolsUsed: (tool: string) => {
    trackEvent('video_tools_used', 'video', tool)
    track('video_tool', { tool })
  },
  
  pipOverlayOpened: () => {
    trackEvent('pip_overlay_opened', 'video', 'picture_in_picture')
    track('overlay_open')
  },

  // Premium features
  premiumFeatureUsed: (feature: string) => {
    trackEvent('premium_feature_used', 'premium', feature)
  },

  creditsUsed: (amount: number, feature: string) => {
    trackEvent('credits_used', 'premium', feature, amount)
  },

  pricingViewed: (location: string) => {
    trackEvent('view_item_list', 'ecommerce', location, undefined, { item_list_id: 'credit_packages' })
    track('pricing_view', { where: location })
  },

  packageSelected: (credits: number, price: number, packageName: string) => {
    if (typeof window === 'undefined' || !window.gtag) return
    window.gtag('event', 'select_item', {
      item_list_id: 'credit_packages',
      items: [{ item_id: `credits_${credits}`, item_name: packageName, price, quantity: 1 }],
    })
  },

  beginCheckout: (credits: number, price: number, packageName: string, method: string) => {
    track('checkout', { credits, price, method })
    if (typeof window === 'undefined' || !window.gtag) return
    window.gtag('event', 'begin_checkout', {
      currency: 'USD',
      value: price,
      payment_type: method,
      items: [{ item_id: `credits_${credits}`, item_name: packageName, price, quantity: 1 }],
    })
  },

  freeTranslationCompleted: (subtitleCount: number, targetLanguage: string) => {
    trackEvent('free_translation_completed', 'activation', targetLanguage, subtitleCount)
  },

  // Feedback events
  feedbackSubmitted: (locale: string, feedbackLength: number) => {
    trackEvent('feedback_submitted', 'feedback', locale, feedbackLength)
    track('feedback', { locale })
  },

  feedbackPageVisited: (locale: string) => {
    trackEvent('feedback_page_visited', 'feedback', locale)
  }
}

// Enhanced ecommerce tracking for premium features
export const trackPurchase = (transactionId: string, value: number, currency: string = 'USD') => {
  if (typeof window === 'undefined') return
  // A reload of the success page must not count the purchase twice.
  try {
    const key = `subtitlebot-purchase-${transactionId}`
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
    track('purchase', { value, currency: currency.toLowerCase() })
  } catch {
    track('purchase', { value, currency: currency.toLowerCase() })
  }
  if (!window.gtag) return
  
  window.gtag('event', 'purchase', {
    transaction_id: transactionId,
    value: value,
    currency: currency,
    items: [{
      item_id: 'premium_credits',
      item_name: 'Premium Translation Credits',
      category: 'credits',
      quantity: 1,
      price: value
    }]
  })
}

// Consent management for GDPR compliance
export const updateConsentMode = (analyticsConsent: boolean, adConsent: boolean) => {
  if (typeof window === 'undefined' || !window.gtag) return
  
  window.gtag('consent', 'update', {
    analytics_storage: analyticsConsent ? 'granted' : 'denied',
    ad_storage: adConsent ? 'granted' : 'denied',
    ad_user_data: adConsent ? 'granted' : 'denied',
    ad_personalization: adConsent ? 'granted' : 'denied'
  })
}
