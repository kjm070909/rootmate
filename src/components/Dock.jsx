const VIEWS = [
  { id: 'plan', label: '코스 만들기' },
  { id: 'mine', label: '내 코스' },
  { id: 'explore', label: '둘러보기' },
]

function Dock({ onChange, placeCount, showExplore, view }) {
  return (
    <nav className="dock" aria-label="화면 전환">
      {VIEWS.filter(({ id }) => id !== 'explore' || showExplore).map(({ id, label }) => (
        <button
          key={id}
          type="button"
          className={id === view ? 'dock-tab is-active' : 'dock-tab'}
          aria-current={id === view ? 'page' : undefined}
          onClick={() => onChange(id)}
        >
          {label}
          {id === 'plan' && placeCount ? <span className="dock-count">{placeCount}</span> : null}
        </button>
      ))}
    </nav>
  )
}

export default Dock
