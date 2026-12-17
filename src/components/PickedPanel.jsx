function PickedPanel({
  currentLocation,
  onChooseStart,
  onMoveToCurrentLocation,
  onRemovePlace,
  onResetPlaces,
  onShare,
  onToggleVisited,
  places,
  shareMessage,
  startPlaceId,
}) {
  const visitedCount = places.filter((place) => place.visitedAt).length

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
              {place.id === startPlaceId ? <span className="start-tag">출발지</span> : null}
              {place.id !== startPlaceId && !place.visitedAt ? (
                <button
                  type="button"
                  className="button-text"
                  aria-label={`${place.name} 출발지로 지정`}
                  onClick={() => onChooseStart(place)}
                >
                  출발지로
                </button>
              ) : null}
              <button
                type="button"
                className="button-text"
                aria-label={`${place.name} 삭제`}
                onClick={() => onRemovePlace(place.id)}
              >
                삭제
              </button>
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
        disabled={!places.length}
      >
        코스 공유
      </button>
      <p className="share-message" role="status">
        {shareMessage}
      </p>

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
