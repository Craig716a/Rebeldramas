'use client'

import { createContext, useContext, type ReactNode } from 'react'
import type { Tab } from '@/components/bottom-nav'
import type { ViewerAction, ViewerState } from '@/lib/types'

export type OptimisticUpdater = (state: ViewerState) => ViewerState
export type RunAction = (
  action: ViewerAction,
  optimistic?: OptimisticUpdater,
  options?: { silent?: boolean },
) => Promise<boolean>
export type Notify = (message: string, tone?: 'info' | 'success' | 'error') => void

export type ViewerContextValue = {
  state: ViewerState
  tab: Tab
  navigate: (tab: Tab) => void
  runAction: RunAction
  notify: Notify
  openVip: () => void
  launchDrama: (dramaId: string, episode?: number) => void
}

const ViewerContext = createContext<ViewerContextValue | null>(null)

export function ViewerProvider({
  value,
  children,
}: {
  value: ViewerContextValue
  children: ReactNode
}) {
  return <ViewerContext.Provider value={value}>{children}</ViewerContext.Provider>
}

export function useViewer(): ViewerContextValue {
  const context = useContext(ViewerContext)
  if (!context) throw new Error('useViewer must be used inside ViewerProvider')
  return context
}
