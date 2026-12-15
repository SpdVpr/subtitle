'use client'

import { useAuth } from '@/hooks/useAuth'
import dynamic from 'next/dynamic'
import type { ReactNode } from 'react'

const ReturningHome = dynamic(() => import('./returning-home').then(m => m.ReturningHome))

export function HomeEntry({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  return user ? <ReturningHome key={user.uid} uid={user.uid} /> : children
}
