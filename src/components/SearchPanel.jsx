function getStartLabel(start, currentLocation) {
  if (!start) {
    return '처음 담은 장소'
  }

  if (start.source === 'current') {
    return currentLocation ? '현재 위치' : '현재 위치 (확인되지 않음)'
  }

  return start.name
}

function SearchPanel({
  currentLocation,
  mapReady,
  onAddPlace,
  onChooseStart,
  onClearStart,
  onSearchKeywordChange,
  onStartFromCurrentLocation,
  onSubmit,
  searchError,
  searchKeyword,
  searchResults,
  searching,
  start,
}) {
  return (
    <section className="find-panel" id="find">
      <form onSubmit={onSubmit}>
        <label htmlFor="keyword">어디에 들를까요?</label>
        <div className="search-row">
          <input
            id="keyword"
            type="search"
            enterKeyHint="search"
            value={searchKeyword}
            onChange={(event) => onSearchKeywordChange(event.target.value)}
            placeholder="예: 성수동 소품샵"
          />
          <button type="submit" className="button-primary" disabled={!mapReady || searching}>
            {searching ? '검색 중' : '검색'}
          </button>
        </div>
      </form>

      <div className="start-row">
        <p role="status">
          <span>출발지</span>
          <strong>{getStartLabel(start, currentLocation)}</strong>
        </p>
        {start ? (
          <button type="button" className="button-text" onClick={onClearStart}>
            지정 해제
          </button>
        ) : (
          <button
            type="button"
            className="button-text"
            onClick={onStartFromCurrentLocation}
            disabled={!currentLocation}
          >
            현재 위치로
          </button>
        )}
      </div>

      {searchResults.length ? (
        <ul className="result-list" aria-label={`검색 결과 ${searchResults.length}곳`}>
          {searchResults.map((result) => (
            <li key={result.id}>
              <button type="button" className="result-item" onClick={() => onAddPlace(result)}>
                <span className="result-text">
                  <strong>{result.name}</strong>
                  <span>{result.address}</span>
                </span>
                <span className="result-add">담기</span>
              </button>
              <button
                type="button"
                className="result-start"
                aria-label={`${result.name} 출발지로 지정`}
                onClick={() => onChooseStart(result)}
              >
                출발지로
              </button>
            </li>
          ))}
        </ul>
      ) : searchError ? (
        <p className="is-error" role="alert">
          {searchError}
        </p>
      ) : (
        <p className="muted">검색해서 담거나, 지도를 눌러 바로 추가하세요.</p>
      )}
    </section>
  )
}

export default SearchPanel
