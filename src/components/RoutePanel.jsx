import { formatDistance, formatMinutes } from '../utils/format'
import { getSegmentGuideUrl } from '../utils/route'

function RoutePanel({
  allVisited,
  onToggleVisited,
  optimizationError,
  optimizationLoading,
  optimizedRoute,
  routeOrigin,
  routeSummary,
}) {
  return (
    <section className="route-panel" id="route">
      <h2>추천 순서</h2>

      <dl className="route-summary">
        <div>
          <dt>도보 시간</dt>
          <dd>{formatMinutes(routeSummary.totalMinutes)}</dd>
        </div>
        <div>
          <dt>도보 거리</dt>
          <dd>{formatDistance(routeSummary.totalDistance)}</dd>
        </div>
      </dl>

      <div aria-live="polite">
        {optimizationLoading ? (
          <p className="route-status">도보 시간으로 순서를 계산하고 있습니다.</p>
        ) : null}
        {optimizationError ? <p className="route-status is-error">{optimizationError}</p> : null}
      </div>

      {optimizedRoute.length ? (
        <ol className="road">
          {routeOrigin ? (
            <li>
              <div className="road-stop">
                <span className="road-sign is-origin">출발</span>
                <strong>{routeOrigin.name}</strong>
              </div>
            </li>
          ) : null}
          {optimizedRoute.map((place, index) => {
            const from = index === 0 ? routeOrigin : optimizedRoute[index - 1]
            const { segmentDistance, segmentMinutes } = place

            return (
              <li key={place.id}>
                {from ? (
                  <div className="road-leg">
                    <span>
                      {segmentMinutes == null
                        ? '도보 시간 미정'
                        : `약 ${formatMinutes(segmentMinutes)}, ${formatDistance(segmentDistance)}`}
                    </span>
                    <a
                      className="button-outline"
                      href={getSegmentGuideUrl(from, place)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`${place.name}까지 카카오 길안내`}
                    >
                      카카오 길안내
                    </a>
                  </div>
                ) : null}
                <div className="road-stop">
                  <span className="road-sign">{index + 1}</span>
                  <strong>{place.name}</strong>
                  {from ? null : <span className="road-start">출발</span>}
                  <button
                    type="button"
                    className="button-text"
                    onClick={() => onToggleVisited(place.id)}
                    aria-label={`${place.name} 방문 완료`}
                  >
                    방문 완료
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="muted">
          {allVisited
            ? '담은 장소를 모두 방문했습니다.'
            : '장소를 담으면 걷는 순서와 구간별 길안내가 여기에 나옵니다.'}
        </p>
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
    </section>
  )
}

export default RoutePanel
