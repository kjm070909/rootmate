import { formatDistance, formatMinutes } from '../utils/format'
import { getSegmentGuideUrl } from '../utils/route'

function RoutePanel({
  currentLocation,
  optimizationError,
  optimizationLoading,
  optimizedRoute,
  routeSummary,
}) {
  return (
    <>
      <div className="map-toolbar">
        <div>
          <p className="eyebrow">Walking Route Summary</p>
          <h2>추천 방문 순서</h2>
        </div>

        <div className="summary-metrics">
          <div>
            <span>도보 거리</span>
            <strong>{formatDistance(routeSummary.totalDistance)}</strong>
          </div>
          <div>
            <span>도보 시간</span>
            <strong>{formatMinutes(routeSummary.totalMinutes)}</strong>
          </div>
        </div>
      </div>

      {optimizationLoading ? (
        <p className="helper-text">
          도보 실제 이동시간을 기준으로 방문 순서를 다시 계산하고 있습니다.
        </p>
      ) : null}

      {optimizationError ? <p className="helper-text error-text">{optimizationError}</p> : null}

      <div className="route-list">
        {optimizedRoute.length ? (
          optimizedRoute.map((place, index) => {
            const from = index === 0 ? currentLocation : optimizedRoute[index - 1]
            const segmentDistance = place.segmentDistance ?? 0
            const segmentMinutes = place.segmentMinutes ?? 0

            return (
              <article key={place.id} className="route-item">
                <div className="route-index">{index + 1}</div>
                <div className="route-content">
                  <strong>{place.name}</strong>
                  <span>
                    이전 지점에서 {formatDistance(segmentDistance)} / 약 {formatMinutes(segmentMinutes)}
                  </span>
                </div>

                {from ? (
                  <a href={getSegmentGuideUrl(from, place)} target="_blank" rel="noreferrer">
                    카카오 길안내
                  </a>
                ) : (
                  <span className="chip">출발점</span>
                )}
              </article>
            )
          })
        ) : (
          <p className="empty-text">
            장소를 1곳 이상 추가하면 추천 방문 순서와 이동 링크가 표시됩니다.
          </p>
        )}
      </div>
    </>
  )
}

export default RoutePanel
