import { useState } from 'react'
import { useAccount } from '../hooks/useAccount'
import { useBoardCourses } from '../hooks/useBoardCourses'
import { useSavedCourses } from '../hooks/useSavedCourses'
import { parseCourse } from '../utils/course'
import { publishCourse, unpublishCourse } from '../utils/courseBoard'
import { supabase } from '../utils/supabase'
import AccountPanel from './AccountPanel'
import BoardPanel from './BoardPanel'
import SavedPanel from './SavedPanel'

// 화면을 바꿔도 로그인, 내 코스, 게시판 상태가 남도록 늘 그려 두고 view에 맞는 부분만 보여 준다
function CoursesPanel({ canSave, createCourse, onOpenCourse, orderPending, view }) {
  const account = useAccount()
  const saved = useSavedCourses(account.userId)
  const board = useBoardCourses()
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(action, success, failure) {
    setBusy(true)
    setMessage('')

    try {
      await action()
      setMessage(success)
      return true
    } catch {
      setMessage(`${failure} 잠시 후 다시 시도해주세요.`)
      return false
    } finally {
      setBusy(false)
    }
  }

  function saveCourse(title) {
    const course = { ...createCourse(), id: crypto.randomUUID(), title, savedAt: Date.now() }

    return run(
      () => saved.addCourse(course),
      `'${title}' 코스를 저장했습니다.`,
      '코스를 저장하지 못했습니다.',
    )
  }

  function deleteCourse({ id, published, title }) {
    return run(
      async () => {
        await saved.deleteCourse(id)

        if (published) {
          board.reloadCourses()
        }
      },
      `'${title}' 코스를 삭제했습니다.`,
      '코스를 삭제하지 못했습니다.',
    )
  }

  function runBoardAction(action, course, success, failure) {
    return run(
      async () => {
        await action(course)
        saved.reloadSaved()
        board.reloadCourses()
      },
      success,
      failure,
    )
  }

  async function changeNickname(nickname) {
    const changed = await account.changeNickname(nickname)

    // 이미 올린 코스의 작성자 표시도 함께 바뀐다
    if (changed) {
      board.reloadCourses()
    }

    return changed
  }

  async function withdraw() {
    const done = await account.withdraw()

    // 탈퇴한 사람이 올린 코스가 게시판에서 사라진다
    if (done) {
      board.reloadCourses()
    }

    return done
  }

  return (
    <>
      <div className="page-view courses-panel" hidden={view !== 'mine'}>
        {supabase ? <AccountPanel account={{ ...account, changeNickname, withdraw }} /> : null}

        <SavedPanel
          busy={busy || account.accountLoading}
          canPublish={Boolean(account.nickname)}
          canSave={canSave}
          courses={saved.savedCourses}
          failed={saved.savedFailed}
          loading={saved.savedLoading}
          localCount={saved.localCount}
          message={message}
          onDelete={deleteCourse}
          onMoveLocal={() =>
            run(saved.moveLocalToAccount, '코스를 계정으로 옮겼습니다.', '코스를 옮기지 못했습니다.')
          }
          onOpen={({ course, start, title }) =>
            onOpenCourse({ ...parseCourse(course), start, title })
          }
          onPublish={(course) =>
            runBoardAction(
              publishCourse,
              course,
              `'${course.title}' 코스를 게시판에 올렸습니다.`,
              '코스를 올리지 못했습니다.',
            )
          }
          onReload={saved.reloadSaved}
          onSave={saveCourse}
          onUnpublish={(course) =>
            runBoardAction(
              unpublishCourse,
              course,
              `'${course.title}' 코스를 게시판에서 내렸습니다.`,
              '코스를 내리지 못했습니다.',
            )
          }
          orderPending={orderPending}
          signedIn={Boolean(account.userId)}
        />
      </div>

      <div className="page-view courses-panel" hidden={view !== 'explore'}>
        {supabase ? (
          <BoardPanel
            courses={board.boardCourses}
            error={board.boardError}
            hasMore={board.boardHasMore}
            loading={board.boardLoading}
            onLoadMore={board.loadMoreCourses}
            onOpen={({ places, keepOrder, title }) => onOpenCourse({ places, keepOrder, title })}
            onReload={board.reloadCourses}
            onSearch={board.searchCourses}
            searched={board.boardSearched}
          />
        ) : import.meta.env.DEV ? (
          <section className="board-panel">
            <h2>모두의 코스</h2>
            <p className="muted">
              <code>.env</code>에 <code>VITE_SUPABASE_URL</code>과{' '}
              <code>VITE_SUPABASE_ANON_KEY</code>를 넣으면 카카오 로그인과 게시판이 켜집니다. 설정
              방법은 README에 있습니다. 배포된 화면에는 이 안내가 나오지 않습니다.
            </p>
          </section>
        ) : null}
      </div>
    </>
  )
}

export default CoursesPanel
