function HeroPanel() {
  return (
    <section className="hero-panel">
      <div>
        <p className="eyebrow">Seomyeon Route Planner</p>
        <h1>소품샵 동선을 실제 도보 시간 기준으로 정리해보세요.</h1>
        <p className="hero-copy">
          카카오맵 위에서 장소를 추가하면 현재 위치를 기준으로 실제 도보 이동시간에 맞춰
          방문 순서를 다시 정리하고, 각 구간별 카카오 길안내 링크까지 바로 열 수 있게
          구성한 React 웹앱입니다.
        </p>
      </div>

      <div className="hero-card">
        <strong>이렇게 사용하면 됩니다</strong>
        <p>1. 검색하거나 지도 클릭으로 장소 담기</p>
        <p>2. 도보 시간 기준 추천 순서 확인하기</p>
        <p>3. 각 구간의 카카오 길안내 열기</p>
      </div>
    </section>
  )
}

export default HeroPanel
