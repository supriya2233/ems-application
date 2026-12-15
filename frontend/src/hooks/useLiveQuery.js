import { useCallback, useEffect, useRef, useState } from 'react'

import { useLiveRefresh } from '../components/live/liveEventsContext'

/*
 * Shared async data hook with automatic live-event refresh and
 * stale-request cancellation.
 *
 *   const { data, loading, error, reload, setData } = useLiveQuery(
 *     () => getEmployees(),
 *     ['employees', 'departments']
 *   )
 */
export function useLiveQuery(fetcher, modules = null, initialData = null) {
  const [data, setData] = useState(initialData)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [manualTick, setManualTick] = useState(0)

  const fetcherRef = useRef(fetcher)
  useEffect(() => {
    fetcherRef.current = fetcher
  })

  const refreshKey = useLiveRefresh(modules)

  const reload = useCallback(() => {
    setError('')
    setManualTick((n) => n + 1)
  }, [])

  useEffect(() => {
    let ignore = false

    Promise.resolve()
      .then(() => fetcherRef.current())
      .then((result) => {
        if (ignore) return
        setData(result)
        setError('')
      })
      .catch((err) => {
        if (ignore) return
        setError(err?.message || 'Failed to load data.')
      })
      .finally(() => {
        if (!ignore) setLoading(false)
      })

    return () => {
      ignore = true
    }
  }, [refreshKey, manualTick])

  return { data, setData, loading, error, reload }
}
