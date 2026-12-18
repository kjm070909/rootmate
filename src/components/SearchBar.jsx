function SearchBar({
  isAdded,
  mapReady,
  onAddPlace,
  onChooseStart,
  onClose,
  onKeywordChange,
  onSubmit,
  searchError,
  keyword,
  results,
  searching,
}) {
  const open = results.length > 0 || Boolean(searchError)

  return (
    <>
      <form
        className="search-bar"
        role="search"
        onSubmit={onSubmit}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open) {
            onClose()
          }
        }}
      >
        <label className="visually-hidden" htmlFor="keyword">
          어디에 들를까요?
        </label>
        <input
          id="keyword"
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={keyword}
          onChange={(event) => onKeywordChange(event.target.value)}
          placeholder="어디에 들를까요? 예: 성수동 소품샵"
        />
        {open ? (
          <button type="button" className="search-icon-button" aria-label="검색 결과 닫기" onClick={onClose}>
            ✕
          </button>
        ) : (
          <button
            type="submit"
            className="search-icon-button is-primary"
            disabled={!mapReady || searching}
            aria-label="검색"
          >
            {searching ? '…' : '검색'}
          </button>
        )}
      </form>

      {open ? (
        <div className="search-results">
          {searchError ? (
            <p className="is-error" role="alert">
              {searchError}
            </p>
          ) : (
            <ul aria-label={`검색 결과 ${results.length}곳`}>
              {results.map((result) => {
                const added = isAdded(result)

                return (
                  <li key={result.id}>
                    <span className="result-text">
                      <strong>{result.name}</strong>
                      <span>{result.address}</span>
                    </span>
                    <button
                      type="button"
                      className="button-text"
                      aria-label={`${result.name}에서 출발`}
                      onClick={() => onChooseStart(result)}
                    >
                      출발지로
                    </button>
                    <button
                      type="button"
                      className={added ? 'add-button is-added' : 'add-button'}
                      disabled={added}
                      aria-label={added ? `${result.name} 담음` : `${result.name} 담기`}
                      onClick={() => onAddPlace(result)}
                    >
                      {added ? '담음 ✓' : '+ 담기'}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <p className="search-tip">지도를 눌러서 원하는 곳을 바로 담을 수도 있어요.</p>
        </div>
      ) : null}
    </>
  )
}

export default SearchBar
