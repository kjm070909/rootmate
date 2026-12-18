import { useState } from 'react'
import { MAX_TITLE_LENGTH, MIN_PUBLISH_PLACES } from '../constants/course'
import { formatDate } from '../utils/format'

function SavedPanel({
  busy,
  canPublish,
  canSave,
  courses,
  failed,
  loading,
  localCount,
  message,
  onDelete,
  onMoveLocal,
  onOpen,
  onPublish,
  onReload,
  onSave,
  onUnpublish,
  orderPending,
  signedIn,
}) {
  const [title, setTitle] = useState('')
  // 되돌리기 어려운 동작은 한 번 더 확인한다: { id, action: 'publish' | 'delete' }
  const [confirming, setConfirming] = useState(null)

  async function handleSubmit(event) {
    event.preventDefault()

    if (await onSave(title.trim())) {
      setTitle('')
    }
  }

  function handleConfirm(course) {
    setConfirming(null)

    if (confirming.action === 'publish') {
      onPublish(course)
    } else {
      onDelete(course)
    }
  }

  return (
    <section className="saved-panel" aria-labelledby="saved-title">
      <h2 id="saved-title">내 코스</h2>
      <form className="search-row" onSubmit={handleSubmit}>
        <input
          type="text"
          value={title}
          maxLength={MAX_TITLE_LENGTH}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="예: 서면 카페 한바퀴"
          aria-label="저장할 코스 이름"
        />
        <button
          type="submit"
          className="button-primary"
          disabled={!canSave || busy || orderPending || !title.trim()}
        >
          {orderPending ? '계산 중' : '저장'}
        </button>
      </form>
      <p className="muted">
        {canSave
          ? `지금 담은 장소와 순서를 이름 붙여 저장합니다. ${signedIn ? '내 계정에 보관됩니다.' : '이 브라우저에만 보관됩니다.'}`
          : '장소를 담으면 코스로 저장할 수 있습니다.'}
      </p>
      <p className="share-message" role="status">
        {message}
      </p>

      {signedIn && localCount ? (
        <div className="account-row">
          <p>로그인하기 전에 이 브라우저에 저장한 코스 {localCount}개가 있습니다.</p>
          <button type="button" className="button-outline" disabled={busy} onClick={onMoveLocal}>
            내 계정으로 옮기기
          </button>
        </div>
      ) : null}
      {loading && !courses.length ? <p className="muted">내 코스를 불러오는 중입니다.</p> : null}
      {failed && !loading ? (
        <div className="account-row">
          <p className="is-error">내 코스를 불러오지 못했습니다.</p>
          <button type="button" className="button-outline" onClick={onReload}>
            다시 불러오기
          </button>
        </div>
      ) : null}

      <ul className="course-list">
        {courses.map((course) => (
          <li key={course.id}>
            <strong>{course.title}</strong>
            <p className="muted">
              {course.course.places.length}곳, {formatDate(course.savedAt)}
              {course.published ? ', 게시판에 공개 중' : ''}
            </p>
            <p className="course-stops">
              {course.course.places.map(([name]) => name).join(' → ')}
            </p>

            {confirming?.id === course.id ? (
              <>
                <p>
                  {confirming.action === 'publish'
                    ? '닉네임과 코스 이름, 장소 이름과 위치가 모든 사람에게 공개됩니다. 올릴까요?'
                    : course.published
                      ? '저장한 코스를 삭제할까요? 게시판에서도 내려가며 되돌릴 수 없습니다.'
                      : '저장한 코스를 삭제할까요? 되돌릴 수 없습니다.'}
                </p>
                <div className="course-actions">
                  <button
                    type="button"
                    className="button-primary"
                    disabled={busy}
                    onClick={() => handleConfirm(course)}
                  >
                    {confirming.action === 'publish' ? '올리기' : '삭제하기'}
                  </button>
                  <button
                    type="button"
                    className="button-outline"
                    onClick={() => setConfirming(null)}
                  >
                    취소
                  </button>
                </div>
              </>
            ) : (
              <div className="course-actions">
                <button
                  type="button"
                  className="button-outline"
                  aria-label={`${course.title} 불러오기`}
                  onClick={() => onOpen(course)}
                >
                  불러오기
                </button>
                {course.published ? (
                  <button
                    type="button"
                    className="button-outline"
                    aria-label={`${course.title} 게시판에서 내리기`}
                    disabled={busy}
                    onClick={() => onUnpublish(course)}
                  >
                    게시판에서 내리기
                  </button>
                ) : null}
                {canPublish &&
                !course.published &&
                course.course.places.length >= MIN_PUBLISH_PLACES ? (
                  <button
                    type="button"
                    className="button-outline"
                    aria-label={`${course.title} 게시판에 올리기`}
                    disabled={busy}
                    onClick={() => setConfirming({ id: course.id, action: 'publish' })}
                  >
                    게시판에 올리기
                  </button>
                ) : null}
                <button
                  type="button"
                  className="button-text"
                  aria-label={`${course.title} 삭제`}
                  disabled={busy}
                  onClick={() => setConfirming({ id: course.id, action: 'delete' })}
                >
                  삭제
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default SavedPanel
