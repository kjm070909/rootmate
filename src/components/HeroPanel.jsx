import heroTall from '../assets/hero-tall.webp'
import heroWide from '../assets/hero-wide.webp'
import { formatMinutes } from '../utils/format'

function HeroTagline({ optimizationLoading, placeCount, totalMinutes }) {
  if (!placeCount) {
    return (
      <>
        장소 <em>골라 담고</em> 순서대로 <em>걷기</em>
      </>
    )
  }

  if (optimizationLoading) {
    return (
      <>
        장소 {placeCount}곳 <em>순서 찾는 중</em>
      </>
    )
  }

  if (!totalMinutes) {
    return (
      <>
        장소 {placeCount}곳 <em>담았어요</em>
      </>
    )
  }

  return (
    <>
      장소 {placeCount}곳 <em>걸어서</em> {formatMinutes(totalMinutes)}
    </>
  )
}

function HeroPanel({ optimizationLoading, placeCount, totalMinutes }) {
  return (
    <header className="hero">
      <picture>
        <source media="(max-aspect-ratio: 1/1)" srcSet={heroTall} width="1080" height="1800" />
        <img
          className="hero-scene"
          src={heroWide}
          alt=""
          width="2560"
          height="1440"
          fetchPriority="high"
        />
      </picture>

      <div className="hero-poster">
        <div className="hero-title-row">
          <span className="hero-flank">출발</span>
          <h1>
            <span>오늘</span> <span>한바퀴</span>
          </h1>
          <span className="hero-flank">도착</span>
        </div>
        <p className="hero-tagline">
          <HeroTagline
            optimizationLoading={optimizationLoading}
            placeCount={placeCount}
            totalMinutes={totalMinutes}
          />
        </p>
        <p className="hero-copy">
          가고 싶은 곳을 담으면
          <br />
          실제 도보 시간으로 방문 순서를 정리해 드려요
        </p>
      </div>
    </header>
  )
}

export default HeroPanel
