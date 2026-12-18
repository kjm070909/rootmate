import { useState } from 'react'
import { formatDate } from '../utils/format'

function BoardPanel({
  courses,
  error,
  hasMore,
  loading,
  onLoadMore,
  onOpen,
  onReload,
  onSearch,
  searched,
}) {
  const [keyword, setKeyword] = useState('')

  function handleSubmit(event) {
    event.preventDefault()
    onSearch(keyword)
  }

  return (
    <section className="board-panel" aria-labelledby="board-title">
      <h2 id="board-title">모두의 코스</h2>
      <form className="search-row" onSubmit={handleSubmit}>
        <input
          type="search"
          enterKeyHint="search"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="예: 서면"
          aria-label="코스 이름이나 장소로 찾기"
        />
        <button type="submit" className="button-primary">
          찾기
        </button>
      </form>

      <div aria-live="polite">
        {loading ? <p className="muted">코스를 불러오는 중입니다.</p> : null}
        {!loading && !error && !courses.length ? (
          <p className="muted">
            {searched
              ? '찾는 코스가 없습니다. 다른 이름이나 장소로 찾아보세요.'
              : '아직 올라온 코스가 없습니다. 첫 코스를 올려보세요.'}
          </p>
        ) : null}
        {!loading && error ? <p className="is-error">{error}</p> : null}
      </div>
      {!loading && error ? (
        <button type="button" className="button-outline" onClick={onReload}>
          다시 불러오기
        </button>
      ) : null}

      <ul className="course-list">
        {courses.map((course) => (
          <li key={course.id}>
            <strong>{course.title}</strong>
            <p className="muted">
              {course.nickname ? `${course.nickname}님, ` : ''}
              {course.places.length}곳, {formatDate(course.createdAt)}
            </p>
            <p className="course-stops">{course.places.map((place) => place.name).join(' → ')}</p>
            <button
              type="button"
              className="button-outline"
              aria-label={`${course.title} 코스 가져오기`}
              onClick={() => onOpen(course)}
            >
              이 코스 가져오기
            </button>
          </li>
        ))}
      </ul>

      {hasMore ? (
        <button type="button" className="button-outline" onClick={onLoadMore} disabled={loading}>
          코스 더 보기
        </button>
      ) : null}
    </section>
  )
}

export default BoardPanel
