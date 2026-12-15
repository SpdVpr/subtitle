'use client'

import { useState, useCallback } from 'react'

type Phase = 'initializing' | 'analyzing' | 'researching' | 'analyzing_content' | 'translating' | 'finalizing' | 'completed' | 'error'
export type TranslationProgress = {
  stage: Phase; progress: number; details?: string; isActive: boolean
  context?: { title?: string; setting?: string; style?: string; characters?: string[]; fallback?: boolean }
  terms?: string[]
}

// The server can deliver several events in the same read. Apply every
// transition in order, and keep metadata private to this translation tab.
export function nextProgress(previous: TranslationProgress, stage: Phase, value: number, details?: string): TranslationProgress {
  const state: TranslationProgress = {
    ...(stage === 'initializing' ? {} : previous),
    stage, progress: value, isActive: stage !== 'completed' && stage !== 'error',
    details: stage === 'error' ? details : undefined,
  }
  if (!details || !['researching', 'analyzing_content'].includes(stage)) return state
  const json = details.match(/\x60\x60\x60json\s*([\s\S]*?)\s*\x60\x60\x60/)?.[1]
  if (!json) return state
  try {
    const data = JSON.parse(json)
    if (stage === 'researching') {
      state.context = { title: data.title, style: data.style, setting: data.setting, characters: data.characters, fallback: data.fallback }
    } else state.terms = data.culturalElementsFound
  } catch { /* Optional display information must not fail the job. */ }
  return state
}

export function useTranslationProgress() {
  const [progress, setProgress] = useState<TranslationProgress>({ stage: 'initializing', progress: 0, isActive: false })
  const startProgress = useCallback(() => {
    setProgress({ stage: 'initializing', progress: 0, isActive: true })
  }, [])
  const updateProgress = useCallback((stage: Phase, value: number, details?: string) => {
    setProgress(old => nextProgress(old, stage, value, details))
  }, [])
  const completeProgress = useCallback(() => {
    setProgress(old => nextProgress(old, 'completed', 100))
  }, [])
  const errorProgress = useCallback((error: string) => {
    setProgress({ stage: 'error', progress: 0, isActive: false, details: error })
  }, [])
  const resetProgress = useCallback(() => {
    setProgress({ stage: 'initializing', progress: 0, isActive: false })
  }, [])
  return { progress, startProgress, updateProgress, completeProgress, errorProgress, resetProgress }
}
