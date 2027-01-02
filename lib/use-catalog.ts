'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import useSWR from 'swr'
import type { Drama } from '@/lib/dramas'

export type TropeOption = { slug: string; name: string; dramaCount: number }

export type CatalogResponse = {
  dramas: Drama[]
  total: number
  page: number
  limit: number
  hasMore: boolean
  tropes?: TropeOption[]
}

export async function jsonFetcher<T>(url: string): Promise<T> {
  const response = await fetch(url)
  const json = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error((json as { error?: string }).error ?? 'Request failed')
  return json as T
}

type InitialFeed = { key: string; data: CatalogResponse }

// Public listings change slowly, so the first page of each listing is kept for
// the session. Switching tabs or shelves back and forth then reuses the data
// instead of asking the Worker for the same page again.
const feedCache = new Map<string, CatalogResponse>()

function rememberFeed(key: string, data: CatalogResponse) {
  if (feedCache.size > 40) feedCache.clear()
  feedCache.set(key, data)
}

type CatalogFeedParams = {
  section?: 'new' | 'short'
  trope?: string | null
  q?: string
  limit?: number
  enabled?: boolean
  initial?: InitialFeed | null
}

export function useCatalogFeed({
  section = 'new',
  trope = null,
  q = '',
  limit = 48,
  enabled = true,
  initial = null,
}: CatalogFeedParams) {
  const trimmedQuery = q.trim()
  const active = enabled && (trimmedQuery.length === 0 || trimmedQuery.length >= 2)
  const requestKey = `${section}|${trope ?? ''}|${trimmedQuery}|${limit}`
  const keyRef = useRef(requestKey)
  const bootRef = useRef<CatalogResponse | null>(
    (initial && initial.key === requestKey ? initial.data : null) ??
      feedCache.get(requestKey) ??
      null,
  )

  const [dramas, setDramas] = useState<Drama[]>(() => bootRef.current?.dramas ?? [])
  const [tropes, setTropes] = useState<TropeOption[]>(() => bootRef.current?.tropes ?? [])
  const [total, setTotal] = useState(() => bootRef.current?.total ?? 0)
  const [hasMore, setHasMore] = useState(() => bootRef.current?.hasMore ?? false)
  const [page, setPage] = useState(() => bootRef.current?.page ?? 0)
  const [loading, setLoading] = useState(() => active && !bootRef.current)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (nextPage: number, replace: boolean) => {
      const search = new URLSearchParams()
      search.set('section', section)
      search.set('page', String(nextPage))
      search.set('limit', String(limit))
      if (trope) search.set('trope', trope)
      if (trimmedQuery) search.set('q', trimmedQuery)

      const requestId = keyRef.current
      const response = await fetch(`/api/catalog?${search.toString()}`)
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error((json as { error?: string }).error ?? 'Could not load dramas.')
      if (requestId !== keyRef.current) return
      const data = json as CatalogResponse
      if (replace && data.page === 0) rememberFeed(requestId, data)
      setDramas((current) => (replace ? data.dramas : [...current, ...data.dramas]))
      setTotal(data.total)
      setHasMore(data.hasMore)
      setPage(data.page)
      if (replace && data.tropes) setTropes(data.tropes)
    },
    [section, trope, trimmedQuery, limit],
  )

  useEffect(() => {
    keyRef.current = requestKey
    if (bootRef.current) {
      const first = bootRef.current
      bootRef.current = null
      rememberFeed(requestKey, first)
      setDramas(first.dramas)
      setTropes(first.tropes ?? [])
      setTotal(first.total)
      setHasMore(first.hasMore)
      setPage(first.page)
      setError(null)
      setLoading(false)
      return
    }
    setDramas([])
    setPage(0)
    setTotal(0)
    setHasMore(false)
    setError(null)
    if (!active) {
      setLoading(false)
      return
    }
    setLoading(true)
    let cancelled = false
    load(0, true)
      .catch((loadError: Error) => {
        if (!cancelled) setError(loadError.message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [requestKey, active, load])

  const loadMore = useCallback(async () => {
    if (loadingMore || loading || !hasMore) return
    setLoadingMore(true)
    try {
      await load(page + 1, false)
    } catch {
      // Keep the already loaded page; the user can retry by pressing the button again.
    } finally {
      setLoadingMore(false)
    }
  }, [hasMore, load, loading, loadingMore, page])

  return { dramas, tropes, total, hasMore, loading, loadingMore, error, loadMore }
}

export function useTropes(initial?: TropeOption[]) {
  const { data } = useSWR<CatalogResponse>(
    '/api/catalog?limit=1&includeTropes=1',
    jsonFetcher,
    {
      fallbackData: initial
        ? { dramas: [], total: 0, page: 0, limit: 1, hasMore: false, tropes: initial }
        : undefined,
      revalidateOnMount: !initial,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
    },
  )
  return data?.tropes ?? []
}
