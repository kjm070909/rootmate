import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import Dock from './components/Dock'
import HeroPanel from './components/HeroPanel'
import KakaoMapView from './components/KakaoMapView'
import PickedPanel from './components/PickedPanel'
import RoutePanel from './components/RoutePanel'
import SearchPanel from './components/SearchPanel'
import { useCurrentLocation } from './hooks/useCurrentLocation'
import { useKakaoMap } from './hooks/useKakaoMap'
import { useWalkingRouteOptimization } from './hooks/useWalkingRouteOptimization'
import {
  buildShareUrl,
  clearSharedHash,
  loadSavedPlaces,
  loadSavedStart,
  readSharedPlaces,
  savePlaces,
  saveStart,
} from './utils/course'
import './App.css'

// 담아둔 장소가 있으면 공유 코스로 바로 덮어쓰지 않고 사용자에게 먼저 묻는다
function openSharedCourse(places) {
  const shared = readSharedPlaces()

  if (shared && !shared.length) {
    return { places, pendingCourse: null, message: '공유 링크를 읽을 수 없습니다.' }
  }

  if (shared && places.length) {
    return { places, pendingCourse: shared, message: '' }
  }

  return { places: shared ?? places, pendingCourse: null, message: '' }
}

function loadInitialState() {
  const saved = loadSavedPlaces()
  const opened = openSharedCourse(saved)

  // 공유 코스를 열었다면 이전 목록에 쓰던 출발지는 이어받지 않는다
  return { ...opened, start: opened.places === saved ? loadSavedStart() : null }
}

function isSameSpot(a, b) {
  return Math.abs(a.lat - b.lat) < 0.00001 && Math.abs(a.lng - b.lng) < 0.00001
}

// 출발지를 정한 뒤 장소를 방문했다면 그 장소에서 이어서 출발한다
function getLatestOrigin(startPoint, startedAt, visitedPlaces) {
  const lastVisited = visitedPlaces.reduce(
    (latest, place) => (!latest || place.visitedAt > latest.visitedAt ? place : latest),
    null,
  )

  if (!lastVisited || (startPoint && startedAt > lastVisited.visitedAt)) {
    return startPoint
  }

  return lastVisited
}

function App() {
  const [initial] = useState(loadInitialState)
  const [searchKeyword, setSearchKeyword] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [searchError, setSearchError] = useState('')
  const [places, setPlaces] = useState(initial.places)
  // null이면 처음 담은 장소에서 출발한다
  const [start, setStart] = useState(initial.start)
  const [pendingCourse, setPendingCourse] = useState(initial.pendingCourse)
  // 목록이 바뀌면 이전 안내가 사라지도록 어떤 목록에 대한 안내인지 함께 저장한다
  const [shareNotice, setShareNotice] = useState({
    places: initial.places,
    message: initial.message,
  })
  const { currentLocation } = useCurrentLocation()
  const visitedPlaces = useMemo(() => places.filter((place) => place.visitedAt), [places])
  const remainingPlaces = useMemo(() => places.filter((place) => !place.visitedAt), [places])
  const startPoint = start?.source === 'current' ? currentLocation : start
  // 현재 위치는 측정 시각보다 사용자가 고른 시각이 늦을 수 있다
  const startedAt = Math.max(start?.locatedAt ?? 0, startPoint?.locatedAt ?? 0)
  const latestOrigin = getLatestOrigin(startPoint, startedAt, visitedPlaces)
  const startPlaceId =
    start?.id &&
    latestOrigin === startPoint &&
    remainingPlaces.some((place) => place.id === start.id)
      ? start.id
      : null
  // 담은 장소에서 출발하면 별도 출발점 없이 그 장소를 첫 순서로 고정한다
  const routeOrigin = startPlaceId ? null : latestOrigin
  const orderedPlaces = useMemo(
    () =>
      startPlaceId
        ? [
            ...remainingPlaces.filter((place) => place.id === startPlaceId),
            ...remainingPlaces.filter((place) => place.id !== startPlaceId),
          ]
        : remainingPlaces,
    [remainingPlaces, startPlaceId],
  )
  const {
    optimizationError,
    optimizationLoading,
    optimizedRoute,
    routePath,
    routeSummary,
  } = useWalkingRouteOptimization({
    currentLocation: routeOrigin,
    places: orderedPlaces,
  })

  const {
    currentOrigin,
    mapElementRef,
    mapError,
    mapReady,
    searchPlaces,
    searching,
    moveToCurrentLocation,
  } = useKakaoMap({
    currentLocation,
    placeCount: places.length,
    routeOrigin,
    routePath,
    routePlaces: optimizedRoute,
    visitedPlaces,
    onMapPlaceAdd: addPlace,
  })

  useEffect(() => {
    savePlaces(places)
  }, [places])

  useEffect(() => {
    saveStart(start)
  }, [start])

  useEffect(() => {
    if (!pendingCourse) {
      clearSharedHash()
    }
  }, [pendingCourse])

  // 이미 열려 있는 탭에 공유 링크를 붙여넣으면 새로고침 없이 해시만 바뀐다
  const handleHashChange = useEffectEvent(() => {
    // 독 메뉴의 #find 같은 화면 이동은 공유 링크가 아니다
    if (!readSharedPlaces()) {
      return
    }

    const next = openSharedCourse(places)

    setPlaces(next.places)
    setPendingCourse(next.pendingCourse)
    setShareNotice({ places: next.places, message: next.message })

    if (next.places !== places) {
      setStart(null)
    }

    if (!next.pendingCourse) {
      clearSharedHash()
    }
  })

  useEffect(() => {
    const listener = () => handleHashChange()

    window.addEventListener('hashchange', listener)
    return () => window.removeEventListener('hashchange', listener)
  }, [])

  function addPlace(place) {
    setPlaces((prev) => {
      if (prev.some((item) => isSameSpot(item, place))) {
        return prev
      }

      // 출발지로 정한 곳을 담으면 같은 장소로 이어지도록 id를 맞춘다
      const id = start?.id && isSameSpot(start, place) ? start.id : crypto.randomUUID()

      return [...prev, { ...place, id }]
    })
  }

  function chooseStart(place) {
    const picked = remainingPlaces.find((item) => isSameSpot(item, place))
    const { name, lat, lng } = picked ?? place

    setStart({ id: picked?.id ?? crypto.randomUUID(), name, lat, lng, locatedAt: Date.now() })
  }

  function removePlace(id) {
    setPlaces((prev) => prev.filter((place) => place.id !== id))

    if (start?.id === id) {
      setStart(null)
    }
  }

  function toggleVisited(id) {
    const visitedAt = Date.now()

    setPlaces((prev) =>
      prev.map((place) =>
        place.id === id ? { ...place, visitedAt: place.visitedAt ? null : visitedAt } : place,
      ),
    )
  }

  function resetPlaces() {
    setPlaces([])
    setStart(null)
    setSearchResults([])
    setSearchError('')
  }

  function acceptSharedCourse() {
    setPlaces(pendingCourse)
    setStart(null)
    setPendingCourse(null)
  }

  async function shareCourse() {
    const url = buildShareUrl(places)

    // 데스크톱에서는 공유 창보다 링크 복사가 편하므로 터치 기기에서만 공유 창을 연다
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try {
        await navigator.share({ title: `도보 코스 ${places.length}곳`, url })
        return
      } catch (error) {
        if (error.name === 'AbortError') {
          return
        }
      }
    }

    try {
      await navigator.clipboard.writeText(url)
      setShareNotice({ places, message: '공유 링크를 복사했습니다.' })
    } catch {
      setShareNotice({ places, message: `아래 링크를 직접 복사해주세요. ${url}` })
    }
  }

  async function handleSearchSubmit(event) {
    event.preventDefault()

    if (!searchKeyword.trim()) {
      return
    }

    const { results, error } = await searchPlaces(searchKeyword)
    setSearchResults(results)
    setSearchError(error)
  }

  return (
    <div className="app-shell" id="top">
      {pendingCourse ? (
        <section className="course-banner" aria-label="공유받은 코스">
          <div>
            <strong>공유받은 코스 {pendingCourse.length}곳이 있습니다.</strong>
            <p>불러오면 지금 담아둔 장소 {places.length}곳은 사라집니다.</p>
          </div>
          <div className="banner-actions">
            <button type="button" className="button-primary" onClick={acceptSharedCourse}>
              공유 코스 불러오기
            </button>
            <button
              type="button"
              className="button-outline"
              onClick={() => setPendingCourse(null)}
            >
              내 목록 유지
            </button>
          </div>
        </section>
      ) : null}

      <HeroPanel
        optimizationLoading={optimizationLoading}
        placeCount={remainingPlaces.length}
        totalMinutes={routeSummary.totalMinutes}
      />

      <main className="workspace">
        <SearchPanel
          mapReady={mapReady}
          currentLocation={currentLocation}
          onAddPlace={addPlace}
          onChooseStart={chooseStart}
          onClearStart={() => setStart(null)}
          onStartFromCurrentLocation={() => setStart({ source: 'current', locatedAt: Date.now() })}
          onSearchKeywordChange={setSearchKeyword}
          onSubmit={handleSearchSubmit}
          searchError={searchError}
          searchKeyword={searchKeyword}
          searchResults={searchResults}
          searching={searching}
          start={start}
        />

        <KakaoMapView
          currentOrigin={currentOrigin}
          mapElementRef={mapElementRef}
          mapError={mapError}
          mapReady={mapReady}
        />

        <PickedPanel
          currentLocation={currentLocation}
          onChooseStart={chooseStart}
          onMoveToCurrentLocation={moveToCurrentLocation}
          onRemovePlace={removePlace}
          onResetPlaces={resetPlaces}
          onShare={shareCourse}
          onToggleVisited={toggleVisited}
          places={places}
          startPlaceId={startPlaceId}
          shareMessage={shareNotice.places === places ? shareNotice.message : ''}
        />

        <RoutePanel
          allVisited={places.length > 0 && !remainingPlaces.length}
          onToggleVisited={toggleVisited}
          optimizationError={optimizationError}
          optimizationLoading={optimizationLoading}
          optimizedRoute={optimizedRoute}
          routeOrigin={routeOrigin}
          routeSummary={routeSummary}
        />
      </main>

      <Dock placeCount={places.length} />
    </div>
  )
}

export default App
