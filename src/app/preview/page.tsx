'use client'
import { pairOriginals } from '@/lib/preview-context'
import { toast } from 'sonner'
import { useSite } from '@/i18n/client'

import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SubtitleEditor } from '@/components/preview/subtitle-editor'
import { useAuth } from '@/hooks/useAuth'
import { SubtitleEntry } from '@/types/preview'
import { SubtitleProcessor } from '@/lib/subtitle-processor'
import {
  Eye,
  Download,
  ArrowLeft,
  Save,
  FileText,
  Languages,
  Zap
} from 'lucide-react'

export default function PreviewPage() {
  const { tr, localPath } = useSite()

  const { user, loading } = useAuth()
  const [previewData, setPreviewData] = useState<any>(null)
  const [entries, setEntries] = useState<SubtitleEntry[]>([])
  const [originalEntries, setOriginalEntries] = useState<SubtitleEntry[]>([])
  const [showOriginal, setShowOriginal] = useState(false)
  const [hasChanges, setHasChanges] = useState(false)

  useEffect(() => {
    try {
      const data = JSON.parse(sessionStorage.getItem('previewData') || 'null')
      const content = sessionStorage.getItem('translatedContent')
      if (!data || !content) return
      const translated = SubtitleProcessor.parseSRT(content)
      if (!translated.length) return
      const original = sessionStorage.getItem('originalContent')
      const sources = original ? SubtitleProcessor.parseSubtitleFile(original, data.originalFile || 'original.srt') : []
      setOriginalEntries(sources)
      setEntries(pairOriginals(translated, sources))
      setPreviewData(data)
    } catch { setPreviewData(null) }
  }, [])

  const handleEntriesChange = (newEntries: SubtitleEntry[]) => {
    setEntries(newEntries)
    setHasChanges(true)
  }

  const handleSave = () => {
    try {
      sessionStorage.setItem('translatedContent', SubtitleProcessor.generateSRT(entries))
      setHasChanges(false)
      toast.success(tr("Changes saved successfully!"))
    } catch {
      toast.error(tr("Could not save on this device."))
    }
  }

  const handleDownload = () => {
    const srtContent = SubtitleProcessor.generateSRT(entries)

    // Create download
    const blob = new Blob([srtContent], { type: 'text/plain' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = previewData?.translatedFileName || 'translated_subtitles.srt'
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
  }

  // Show loading while auth is being checked
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <h1 className="text-3xl font-bold mb-4">{tr("Loading Preview...")}</h1>
          <p className="text-gray-600 mb-8">
            {tr("Please wait while we load your subtitle preview")}
          </p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="container py-8">
        <div className="max-w-4xl mx-auto text-center">
          <h1 className="text-3xl font-bold mb-4">{tr("Subtitle Preview")}</h1>
          <p className="text-gray-600 mb-8">
            {tr("Please log in to access the preview feature")}
          </p>
          <Button onClick={() => window.location.href = localPath('/login')}>
            {tr("Log In")}
          </Button>
        </div>
      </div>
    )
  }

  if (!previewData) {
    return (
      <div className="container py-8">
        <div className="max-w-4xl mx-auto text-center">
          <FileText className="h-16 w-16 text-gray-400 dark:text-muted-foreground mx-auto mb-4" />
          <h1 className="text-3xl font-bold mb-4">{tr("No Preview Data")}</h1>
          <p className="text-gray-600 dark:text-muted-foreground mb-8">
            {tr("No subtitle data found for preview. Please translate a file first.")}
          </p>
          <Button onClick={() => window.location.href = localPath('/translate')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            {tr("Back to Translation")}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="py-8 min-h-screen">
      <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl min-h-[calc(100vh-4rem)] flex flex-col">
        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="text-center lg:text-left">
              <div className="flex items-center justify-center lg:justify-start space-x-3 mb-2">
                <Eye className="h-8 w-8 text-blue-600" />
                <h1 className="text-3xl font-bold">{tr("Subtitle Preview & Editor")}</h1>
              </div>
              <p className="text-gray-600">
                {tr("Review and edit your translated subtitles before downloading")}
              </p>
            </div>

            <div className="flex items-center justify-center lg:justify-end space-x-4">
              <Button
                variant="outline"
                onClick={() => window.location.href = localPath('/translate')}
              >
                <ArrowLeft className="h-4 w-4 mr-2" />
                {tr("Back")}
              </Button>

              {hasChanges && (
                <Button onClick={handleSave}>
                  <Save className="h-4 w-4 mr-2" />
                  {tr("Save Changes")}
                </Button>
              )}

              <Button onClick={handleDownload}>
                <Download className="h-4 w-4 mr-2" />
                {tr("Download")}
              </Button>
            </div>
          </div>
        </div>

        {/* Translation Info */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">{tr("Translation Details")}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid md:grid-cols-4 gap-4 text-sm">
              <div>
                <span className="text-gray-500 dark:text-muted-foreground">{tr("Original File:")}</span>
                <div className="font-medium">{previewData.originalFile}</div>
              </div>
              <div>
                <span className="text-gray-500 dark:text-muted-foreground">{tr("Language:")}</span>
                <div className="font-medium flex items-center">
                  <Languages className="h-3 w-3 mr-1" />
                  {previewData.sourceLanguage} → {previewData.targetLanguage}
                </div>
              </div>
              <div>
                <span className="text-gray-500 dark:text-muted-foreground">{tr("AI Service:")}</span>
                <div className="font-medium flex items-center">
                  <Zap className="h-3 w-3 mr-1" />
                  {previewData.aiService === 'google' ? 'Google Gemini' : previewData.aiService === 'openai' ? 'OpenAI' : tr("Premium AI")}
                </div>
              </div>
              <div>
                <span className="text-gray-500">{tr("Subtitles:")}</span>
                <div className="font-medium">{entries.length} {tr("entries")}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Subtitle Editor */}
        <SubtitleEditor
          entries={entries}
          originalEntries={originalEntries}
          onEntriesChange={handleEntriesChange}
          showOriginal={showOriginal}
          onShowOriginalChange={setShowOriginal}
        />
      </div>
    </div>
  )
}
