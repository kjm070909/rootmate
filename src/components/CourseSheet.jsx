import { useEffect, useRef } from 'react'
import heroWide from '../assets/hero-wide.webp'
import { formatDistance, formatMinutes } from '../utils/format'
import { getSegmentGuideUrl } from '../utils/route'

// 손가락을 이만큼 움직이지 않고 떼면 끌기가 아니라 누른 것으로 본다
const TAP_SLOP = 6
const FULL_TOP_GAP = 76
const HALF_RATIO = 0.52
const DESKTOP_QUERY = '(min-width: 900px)'

function getStartLabel(start, currentLocation) {
  if (!start) {
    return '처음 담은 장소'
  }

  if (start.source === 'current') {
    return currentLocation ? '현재 위치' : '현재 위치 (확인되지 않음)'
  }

  return start.name
}

function Summary({ loading, keepOrder, placeCount, remainingCount, routeSummary }) {
  if (!placeCount) {
    return <span>장소를 담아 보세요</span>
  }

  if (!remainingCount) {
    return <span>{placeCount}곳 모두 들렀어요</span>
  }

  if (loading) {
    return <span>{keepOrder ? '도보 시간 계산 중' : '걷는 순서 찾는 중'}</span>
  }

  return (
    <span>
      <strong>도보 {formatMinutes(routeSummary.totalMinutes)}</strong> ·{' '}
      {formatDistance(routeSummary.totalDistance)} ·{' '}
      {remainingCount < placeCount ? `남은 ${remainingCount}곳` : `${placeCount}곳`}
    </span>
  )
}

function Welcome() {
  return (
    <div className="welcome">
      <img
        className="welcome-scene"
        src={heroWide}
        alt=""
        width="2560"
        height="1440"
        decoding="async"
      />
      <h1>오늘 한바퀴</h1>
      <p>
        가고 싶은 곳을 담으면 실제 도보 시간으로
        <br />
        들를 순서를 정리해 드려요.
      </p>
      <ol className="welcome-steps">
        <li>위 검색창에서 장소를 찾거나 지도를 눌러 담기</li>
        <li>정리된 순서대로 걷고, 들른 곳은 번호를 눌러 체크</li>
        <li>마음에 든 코스는 저장하거나 링크로 공유</li>
      </ol>
    </div>
  )
}

function PlaceBadges({ isEnd, isStart, pinnedPosition }) {
  return (
    <>
      {isStart ? <span className="badge badge-start">출발</span> : null}
      {isEnd ? <span className="badge badge-end">도착</span> : null}
      {pinnedPosition ? <span className="badge badge-pin">{pinnedPosition}번째 고정</span> : null}
    </>
  )
}

function CourseSheet({
  currentLocation,
  endPlaceId,
  keepOrder,
  notice,
  onClearStart,
  onOpenMenu,
  onReorder,
  onReset,
  onSave,
  onShare,
  onSnapChange,
  onStartFromCurrentLocation,
  onToggleVisited,
  optimizationError,
  optimizationLoading,
  optimizedRoute,
  pinnedPositions,
  places,
  routeOrigin,
  routeSummary,
  sheetRef,
  snap,
  start,
  startPlaceId,
}) {
  const headerRef = useRef(null)
  const dragRef = useRef(null)
  const visitedPlaces = places
    .filter((place) => place.visitedAt)
    .sort((a, b) => a.visitedAt - b.visitedAt)
  const visitedCount = visitedPlaces.length
  // 들른 장소에서 이어 걷는다면 그 장소가 이미 목록에 있으므로 출발 줄을 따로 두지 않는다
  const showOriginRow = routeOrigin && !visitedPlaces.includes(routeOrigin)

  // 접었을 때는 머리 부분만 보이도록, 머리 높이(안내 문구에 따라 바뀐다)를 CSS에 알려 준다
  useEffect(() => {
    const header = headerRef.current
    const sheet = sheetRef.current

    if (!header || !sheet) {
      return
    }

    const observer = new ResizeObserver(() => {
      sheet.style.setProperty('--sheet-head', `${header.offsetHeight}px`)
    })
    observer.observe(header)

    return () => observer.disconnect()
  }, [sheetRef])

  function getSnapHeights() {
    const sheet = sheetRef.current
    const dockSpace = parseFloat(getComputedStyle(sheet).paddingBottom) || 0
    const viewport = sheet.parentElement.clientHeight

    return {
      peek: headerRef.current.offsetHeight + dockSpace,
      half: viewport * HALF_RATIO,
      full: viewport - FULL_TOP_GAP,
    }
  }

  function handlePointerDown(event) {
    // 손잡이 말고 다른 버튼이나 링크를 누를 때는 끌지 않는다
    if (
      event.target.closest('button:not(.sheet-grab), a') ||
      window.matchMedia(DESKTOP_QUERY).matches
    ) {
      return
    }

    dragRef.current = {
      startY: event.clientY,
      startHeight: sheetRef.current.offsetHeight,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function handlePointerMove(event) {
    const drag = dragRef.current

    if (!drag) {
      return
    }

    const dy = event.clientY - drag.startY

    if (!drag.moved && Math.abs(dy) < TAP_SLOP) {
      return
    }

    const { peek, full } = getSnapHeights()
    const height = Math.min(full, Math.max(peek, drag.startHeight - dy))

    drag.moved = true
    sheetRef.current.classList.add('is-dragging')
    sheetRef.current.style.height = `${height}px`
  }

  function handlePointerUp() {
    const drag = dragRef.current

    if (!drag) {
      return
    }

    dragRef.current = null

    if (!drag.moved) {
      toggleSnap()
      return
    }

    const sheet = sheetRef.current
    const height = sheet.offsetHeight
    const heights = getSnapHeights()
    const nearest = Object.entries(heights).reduce((best, entry) =>
      Math.abs(entry[1] - height) < Math.abs(best[1] - height) ? entry : best,
    )[0]

    sheet.classList.remove('is-dragging')
    sheet.style.removeProperty('height')
    onSnapChange(nearest)
  }

  function toggleSnap() {
    onSnapChange(snap === 'peek' ? 'half' : 'peek')
  }

  return (
    <section className="sheet" ref={sheetRef} data-snap={snap} aria-label="오늘 코스">
      <div
        className="sheet-head"
        ref={headerRef}
        onPointerCancel={handlePointerUp}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        {/* 손가락이나 마우스는 끌기 처리에서 접고 펼치며, 키보드로 누를 때만 여기서 처리한다 */}
        <button
          type="button"
          className="sheet-grab"
          aria-expanded={snap !== 'peek'}
          aria-label={snap === 'peek' ? '코스 목록 펼치기' : '코스 목록 접기'}
          onClick={(event) => {
            if (event.detail === 0) {
              toggleSnap()
            }
          }}
        />
        <div className="sheet-summary">
          <p aria-live="polite">
            <Summary
              keepOrder={keepOrder}
              loading={optimizationLoading}
              placeCount={places.length}
              remainingCount={optimizedRoute.length}
              routeSummary={routeSummary}
            />
          </p>
          <button
            type="button"
            className="chip-button"
            onClick={onShare}
            disabled={!places.length || optimizationLoading}
          >
            공유
          </button>
        </div>
        {notice ? (
          <p className="sheet-notice" role="status">
            {notice}
          </p>
        ) : null}
      </div>

      <div className="sheet-body">
        {places.length ? (
          <>
            <div className="start-row">
              <p>
                <span>출발</span>
                <strong>{getStartLabel(start, currentLocation)}</strong>
              </p>
              {start ? (
                <button type="button" className="button-text" onClick={onClearStart}>
                  해제
                </button>
              ) : (
                <button
                  type="button"
                  className="button-text is-accent"
                  onClick={onStartFromCurrentLocation}
                  disabled={!currentLocation}
                >
                  현재 위치에서 출발
                </button>
              )}
            </div>

            {keepOrder && optimizedRoute.length > 1 ? (
              <div className="order-note">
                <p>불러온 코스의 순서 그대로예요. 새로 담은 장소는 맨 뒤에 붙어요.</p>
                <button type="button" className="button-outline" onClick={onReorder}>
                  도보 시간으로 다시 정리
                </button>
              </div>
            ) : null}

            {optimizationError ? <p className="route-status is-error">{optimizationError}</p> : null}

            <ol className="course-route">
              {visitedPlaces.map((place, index) => (
                <li key={place.id} className="stop is-visited">
                  <button
                    type="button"
                    className="stop-sign"
                    aria-label={`${place.name} 방문 취소`}
                    onClick={() => onToggleVisited(place.id)}
                  >
                    ✓
                  </button>
                  <span className="stop-name">
                    <span className="visually-hidden">{index + 1}번째, 들른 곳: </span>
                    {place.name}
                  </span>
                  <button
                    type="button"
                    className="stop-more"
                    aria-label={`${place.name} 메뉴`}
                    onClick={() => onOpenMenu(place.id)}
                  >
                    ⋯
                  </button>
                </li>
              ))}

              {showOriginRow ? (
                <li className="stop is-origin">
                  <span className="stop-sign" aria-hidden="true">
                    출발
                  </span>
                  <span className="stop-name">{routeOrigin.name}</span>
                </li>
              ) : null}

              {optimizedRoute.map((place, index) => {
                const from = index === 0 ? routeOrigin : optimizedRoute[index - 1]
                const number = visitedCount + index + 1
                const { segmentDistance, segmentMinutes } = place

                return (
                  <li key={place.id} className="stop-group">
                    {from ? (
                      <div className="leg">
                        <span>
                          {segmentMinutes == null
                            ? '도보 시간 미정'
                            : `도보 ${formatMinutes(segmentMinutes)} · ${formatDistance(segmentDistance)}`}
                        </span>
                        <a
                          href={getSegmentGuideUrl(from, place)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`${place.name}까지 카카오 길찾기`}
                        >
                          길찾기
                        </a>
                      </div>
                    ) : null}
                    <div className="stop">
                      <button
                        type="button"
                        className="stop-sign"
                        aria-label={`${number}번째 ${place.name} 방문 완료`}
                        onClick={() => onToggleVisited(place.id)}
                      >
                        {number}
                      </button>
                      <span className="stop-name">
                        {place.name}
                        <PlaceBadges
                          isEnd={place.id === endPlaceId}
                          isStart={!from || place.id === startPlaceId}
                          pinnedPosition={pinnedPositions[place.id]}
                        />
                      </span>
                      <button
                        type="button"
                        className="stop-more"
                        aria-label={`${place.name} 메뉴`}
                        onClick={() => onOpenMenu(place.id)}
                      >
                        ⋯
                      </button>
                    </div>
                  </li>
                )
              })}
            </ol>

            {!optimizedRoute.length ? (
              <p className="muted">담은 장소를 모두 들렀어요. 수고했어요!</p>
            ) : (
              <p className="sheet-hint">번호를 누르면 들른 곳으로 체크돼요.</p>
            )}

            <div className="sheet-actions">
              <button type="button" className="button-primary" onClick={onSave}>
                코스 저장
              </button>
              <button
                type="button"
                className="button-outline"
                onClick={onShare}
                disabled={optimizationLoading}
              >
                {optimizationLoading ? '순서 계산 후 공유' : '링크로 공유'}
              </button>
            </div>
            <button type="button" className="button-text sheet-reset" onClick={onReset}>
              전체 비우기
            </button>
          </>
        ) : (
          <Welcome />
        )}

        <p className="credit">
          도보 경로{' '}
          <a href="https://routing.openstreetmap.de/about.html" target="_blank" rel="noreferrer">
            FOSSGIS OSRM
          </a>
          , 지도 데이터 ©{' '}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
            OpenStreetMap 기여자
          </a>
        </p>
      </div>
    </section>
  )
}

export default CourseSheet
