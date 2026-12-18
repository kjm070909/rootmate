import { useEffect, useRef } from 'react'

function PlaceMenu({
  endPlaceId,
  onChooseEnd,
  onChoosePin,
  onChooseStart,
  onClearEnd,
  onClearStart,
  onClose,
  onFocus,
  onRemove,
  onToggleVisited,
  pinnedPositions,
  pinRange,
  place,
  position,
  startPlaceId,
}) {
  const dialogRef = useRef(null)
  const isStart = place.id === startPlaceId
  const isEnd = place.id === endPlaceId
  const visited = Boolean(place.visitedAt)
  const pinOptions = Array.from(
    { length: Math.max(0, pinRange.last - pinRange.first + 1) },
    (_, index) => pinRange.first + index,
  )
  const canPin = !visited && !isStart && !isEnd && pinOptions.length > 0

  useEffect(() => {
    const dialog = dialogRef.current

    dialog.showModal()
    return () => dialog.close()
  }, [])

  // 항목을 고르면 메뉴를 닫는다
  function run(action) {
    return () => {
      action()
      onClose()
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="place-menu"
      aria-labelledby="place-menu-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        // 메뉴 바깥의 어두운 부분을 누르면 닫는다
        if (event.target === event.currentTarget) {
          onClose()
        }
      }}
    >
      <div className="place-menu-inner">
        <span className="sheet-grab" aria-hidden="true" />
        <h2 id="place-menu-title">
          {place.name}
          <small>{visited ? '들른 곳' : position ? `지금 ${position}번째` : ''}</small>
        </h2>

        <ul className="menu-list">
          <li>
            <button type="button" onClick={run(() => onToggleVisited(place.id))}>
              <span aria-hidden="true">✓</span>
              {visited ? '방문 취소' : '방문 완료로 표시'}
            </button>
          </li>
          {!visited ? (
            <li>
              <button
                type="button"
                onClick={run(isStart ? onClearStart : () => onChooseStart(place))}
              >
                <span aria-hidden="true">⚑</span>
                {isStart ? '출발지 해제' : '여기서 출발'}
              </button>
            </li>
          ) : null}
          {!visited ? (
            <li>
              <button type="button" onClick={run(isEnd ? onClearEnd : () => onChooseEnd(place.id))}>
                <span aria-hidden="true">⚐</span>
                {isEnd ? '도착지 해제' : '마지막에 들르기'}
              </button>
            </li>
          ) : null}
          {canPin ? (
            <li className="menu-pin">
              <span className="menu-pin-label">
                <span aria-hidden="true">#</span>몇 번째에 들를까요?
              </span>
              <div className="pin-chips" role="group" aria-label={`${place.name} 들를 순서`}>
                <button
                  type="button"
                  aria-pressed={!pinnedPositions[place.id]}
                  onClick={run(() => onChoosePin(place.id, null))}
                >
                  자동
                </button>
                {pinOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={pinnedPositions[place.id] === option}
                    onClick={run(() => onChoosePin(place.id, option))}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </li>
          ) : null}
          <li>
            <button type="button" onClick={run(() => onFocus(place))}>
              <span aria-hidden="true">◎</span>
              지도에서 보기
            </button>
          </li>
          <li>
            <button type="button" className="is-danger" onClick={run(() => onRemove(place.id))}>
              <span aria-hidden="true">✕</span>
              코스에서 빼기
            </button>
          </li>
        </ul>
      </div>
    </dialog>
  )
}

export default PlaceMenu
