import { useEffect, useState } from 'react'
import { fetchBoardCourses } from '../utils/courseBoard'
import { supabase } from '../utils/supabase'

const PAGE_SIZE = 12

export function useBoardCourses() {
  const [query, setQuery] = useState({ keyword: '', limit: PAGE_SIZE })
  // 어떤 요청의 결과인지 함께 저장해 불러오는 중인지 판단한다
  const [result, setResult] = useState({ query: null, courses: [], hasMore: false, error: '' })

  useEffect(() => {
    if (!supabase) {
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    fetchBoardCourses(query, signal)
      .then(({ courses, hasMore }) => {
        if (!signal.aborted) {
          setResult({ query, courses, hasMore, error: '' })
        }
      })
      .catch(() => {
        if (!signal.aborted) {
          setResult({
            query,
            courses: [],
            hasMore: false,
            error: '코스를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.',
          })
        }
      })

    return () => controller.abort()
  }, [query])

  return {
    boardCourses: result.courses,
    boardError: result.error,
    boardHasMore: result.hasMore,
    boardLoading: result.query !== query,
    boardSearched: Boolean(query.keyword.trim()),
    loadMoreCourses: () => setQuery((prev) => ({ ...prev, limit: prev.limit + PAGE_SIZE })),
    reloadCourses: () => setQuery((prev) => ({ ...prev })),
    searchCourses: (keyword) => setQuery({ keyword, limit: PAGE_SIZE }),
  }
}
