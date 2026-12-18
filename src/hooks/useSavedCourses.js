import { useEffect, useState } from 'react'
import { loadSavedCourses, updateSavedCourses } from '../utils/course'
import { addAccountCourses, deleteAccountCourse, fetchAccountCourses } from '../utils/courseBoard'

// 로그인하면 계정에, 아니면 이 브라우저에 코스를 저장한다
export function useSavedCourses(userId) {
  const [localCourses, setLocalCourses] = useState(loadSavedCourses)
  const [request, setRequest] = useState({})
  // 누구의 어떤 요청 결과인지 함께 저장해 다른 계정의 코스가 남지 않게 한다
  const [account, setAccount] = useState({ userId: null, request: null, courses: [], failed: false })
  const ownsResult = account.userId === userId

  useEffect(() => {
    if (!userId) {
      return
    }

    let cancelled = false

    fetchAccountCourses()
      .then((courses) => {
        if (!cancelled) {
          setAccount({ userId, request, courses, failed: false })
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAccount((prev) => ({
            userId,
            request,
            courses: prev.userId === userId ? prev.courses : [],
            failed: true,
          }))
        }
      })

    return () => {
      cancelled = true
    }
  }, [request, userId])

  const reloadSaved = () => setRequest({})

  function updateLocal(update) {
    const next = updateSavedCourses(update)

    if (!next) {
      throw new Error('storage unavailable')
    }

    setLocalCourses(next)
  }

  async function addCourse(course) {
    if (!userId) {
      updateLocal((courses) => [course, ...courses])
      return
    }

    await addAccountCourses([course])
    reloadSaved()
  }

  async function deleteCourse(id) {
    if (!userId) {
      updateLocal((courses) => courses.filter((course) => course.id !== id))
      return
    }

    await deleteAccountCourse(id)
    reloadSaved()
  }

  async function moveLocalToAccount() {
    const moving = loadSavedCourses()
    const movingIds = new Set(moving.map((course) => course.id))

    await addAccountCourses(moving)
    updateLocal((courses) => courses.filter((course) => !movingIds.has(course.id)))
    reloadSaved()
  }

  return {
    addCourse,
    deleteCourse,
    localCount: localCourses.length,
    moveLocalToAccount,
    reloadSaved,
    savedCourses: userId ? (ownsResult ? account.courses : []) : localCourses,
    savedFailed: Boolean(userId) && ownsResult && account.failed,
    savedLoading: Boolean(userId) && (!ownsResult || account.request !== request),
  }
}
