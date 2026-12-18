function Dock({ placeCount }) {
  return (
    <nav className="dock" aria-label="화면 이동">
      <a className="dock-mark" href="#top" aria-label="맨 위로">
        한바퀴
      </a>
      <a className="dock-link" href="#find">
        찾기
      </a>
      <a className="dock-link" href="#picked">
        담은 곳
        {placeCount ? <span className="dock-count">{placeCount}</span> : null}
      </a>
      <a className="dock-link" href="#route">
        순서
      </a>
      <a className="dock-link" href="#courses">
        코스
      </a>
      <a className="dock-cta" href="#map">
        지도
      </a>
    </nav>
  )
}

export default Dock
