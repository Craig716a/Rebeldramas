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

type CatalogFeedParams = {
  section?: 'new' | 'short'
  trope?: string | null
  q?: string
  limit?: number
  enabled?: boolean
}

export function useCatalogFeed({
  section = 'new',
  trope = null,
  q = '',
  limit = 48,
  enabled = true,
}: CatalogFeedParams) {
  const trimmedQuery = q.trim()
  const active = enabled && (trimmedQuery.length === 0 || trimmedQuery.length >= 2)
  const requestKey = `${section}|${trope ?? ''}|${trimmedQuery}|${limit}`
  const keyRef = useRef(requestKey)

  const [dramas, setDramas] = useState<Drama[]>([])
  const [tropes, setTropes] = useState<TropeOption[]>([])
  const [total, setTotal] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [page, setPage] = useState(0)
  const [loading, setLoading] = useState(active)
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
      if (replace) search.set('includeTropes', '1')

      const requestId = keyRef.current
      const response = await fetch(`/api/catalog?${search.toString()}`)
      const json = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error((json as { error?: string }).error ?? 'Could not load dramas.')
      if (requestId !== keyRef.current) return
      const data = json as CatalogResponse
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

export function useTropes() {
  const { data } = useSWR<CatalogResponse>('/api/catalog?limit=1&includeTropes=1', jsonFetcher, {
    revalidateOnFocus: false,
  })
  return data?.tropes ?? []
}
