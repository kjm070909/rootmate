function PickedPanel({
  currentLocation,
  endPlaceId,
  onChooseEnd,
  onChoosePin,
  onChooseStart,
  onClearEnd,
  onMoveToCurrentLocation,
  onRemovePlace,
  onResetPlaces,
  onShare,
  onToggleVisited,
  pinnedPositions,
  pinRange,
  places,
  shareMessage,
  sharePending,
  startPlaceId,
}) {
  const visitedCount = places.filter((place) => place.visitedAt).length
  const pinOptions = Array.from(
    { length: Math.max(0, pinRange.last - pinRange.first + 1) },
    (_, index) => pinRange.first + index,
  )

  return (
    <section className="picked-panel" id="picked">
      <div className="panel-head">
        <h2>
          {visitedCount
            ? `${visitedCount}/${places.length}곳 완료`
            : `담은 장소 ${places.length}곳`}
        </h2>
        <button
          type="button"
          className="button-text"
          onClick={onResetPlaces}
          disabled={!places.length}
        >
          전체 비우기
        </button>
      </div>

      {places.length ? (
        <ul className="picked-list">
          {places.map((place) => (
            <li key={place.id}>
              <label className="visit-check">
                <input
                  type="checkbox"
                  checked={Boolean(place.visitedAt)}
                  onChange={() => onToggleVisited(place.id)}
                  aria-label={`${place.name} 방문 완료`}
                />
                <span>{place.name}</span>
              </label>
              <div className="picked-actions">
                {place.id === startPlaceId ? <span className="start-tag">출발지</span> : null}
                {place.id === endPlaceId ? (
                  <>
                    <span className="start-tag">도착지</span>
                    <button
                      type="button"
                      className="button-text"
                      aria-label={`${place.name} 도착지 해제`}
                      onClick={onClearEnd}
                    >
                      해제
                    </button>
                  </>
                ) : null}
                {place.id !== startPlaceId && place.id !== endPlaceId && !place.visitedAt ? (
                  <>
                    {pinOptions.length ? (
                      <select
                        className="pin-select"
                        value={pinnedPositions[place.id] ?? ''}
                        onChange={(event) =>
                          onChoosePin(place.id, event.target.value ? Number(event.target.value) : null)
                        }
                        aria-label={`${place.name} 들를 순서`}
                      >
                        <option value="">순서 자동</option>
                        {pinOptions.map((position) => (
                          <option key={position} value={position}>
                            {position}번째
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <button
                      type="button"
                      className="button-text"
                      aria-label={`${place.name} 출발지로 지정`}
                      onClick={() => onChooseStart(place)}
                    >
                      출발지로
                    </button>
                    <button
                      type="button"
                      className="button-text"
                      aria-label={`${place.name} 도착지로 지정`}
                      onClick={() => onChooseEnd(place.id)}
                    >
                      도착지로
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                  className="button-text"
                  aria-label={`${place.name} 삭제`}
                  onClick={() => onRemovePlace(place.id)}
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">아직 담은 장소가 없습니다.</p>
      )}

      <button
        type="button"
        className="button-outline"
        onClick={onShare}
        disabled={!places.length || sharePending}
      >
        {sharePending ? '순서 계산 후 공유할 수 있어요' : '링크로 공유하기'}
      </button>
      <p className="share-message" role="status">
        {shareMessage}
      </p>
      <a className="button-outline" href="#courses">
        코스 저장하기
      </a>

      <button
        type="button"
        className="button-outline"
        onClick={onMoveToCurrentLocation}
        disabled={!currentLocation}
      >
        현재 위치로 이동
      </button>
    </section>
  )
}

export default PickedPanel
