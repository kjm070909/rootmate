import { useEffect, useEffectEvent, useMemo, useState } from 'react'
import CoursesPanel from './components/CoursesPanel'
import Dock from './components/Dock'
import HeroPanel from './components/HeroPanel'
import KakaoMapView from './components/KakaoMapView'
import PickedPanel from './components/PickedPanel'
import RoutePanel from './components/RoutePanel'
import SearchPanel from './components/SearchPanel'
import { useCurrentLocation } from './hooks/useCurrentLocation'
import { useKakaoMap } from './hooks/useKakaoMap'
import { useWalkingRouteOptimization } from './hooks/useWalkingRouteOptimization'
import { MAX_COURSE_PLACES } from './constants/course'
import {
  buildShareUrl,
  clearSharedHash,
  loadSavedEnd,
  loadSavedKeepOrder,
  loadSavedPins,
  loadSavedPlaces,
  loadSavedStart,
  readSharedCourse,
  saveEnd,
  saveKeepOrder,
  savePins,
  savePlaces,
  saveStart,
  toCourseData,
} from './utils/course'
import './App.css'

// 담아둔 장소가 있으면 공유 코스로 바로 덮어쓰지 않고 사용자에게 먼저 묻는다
function openSharedCourse(places, keepOrder) {
  const shared = readSharedCourse()
  const current = { places, keepOrder, pendingCourse: null, message: '' }

  if (!shared) {
    return current
  }

  if (!shared.places.length) {
    return { ...current, message: '공유 링크를 읽을 수 없습니다.' }
  }

  if (places.length) {
    return { ...current, pendingCourse: shared }
  }

  return { ...shared, pendingCourse: null, message: getImportMessage(shared) }
}

function getCourseName({ title }) {
  return title ? `'${title}' 코스` : '공유받은 코스'
}

function getImportMessage(course) {
  return `${getCourseName(course)} ${course.places.length}곳을 불러왔습니다. 장소를 빼거나 더해서 바꿀 수 있습니다.`
}

function loadInitialState() {
  const saved = loadSavedPlaces()
  const opened = openSharedCourse(saved, loadSavedKeepOrder())

  // 공유 코스를 열었다면 이전 목록에 쓰던 출발지, 도착지, 고정 순서는 이어받지 않는다
  const kept = opened.places === saved

  return {
    ...opened,
    start: kept ? loadSavedStart() : null,
    endId: kept ? loadSavedEnd() : null,
    pins: kept ? loadSavedPins() : {},
  }
}

function withoutPin(pins, id) {
  if (!(id in pins)) {
    return pins
  }

  const next = { ...pins }
  delete next[id]
  return next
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
  // 공유받은 코스는 만든 사람의 순서를 그대로 따라간다
  const [keepOrder, setKeepOrder] = useState(initial.keepOrder)
  // null이면 처음 담은 장소에서 출발한다
  const [start, setStart] = useState(initial.start)
  // 마지막에 들를 장소의 id. null이면 도착지도 도보 시간으로 정한다
  const [endId, setEndId] = useState(initial.endId)
  // 꼭 그 순서에 들를 장소: { 장소 id: 코스에서 몇 번째인지(1부터, 들른 곳 포함) }
  const [pins, setPins] = useState(initial.pins)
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
  // 이미 들렀거나 출발지로 정한 장소는 도착지가 될 수 없다
  const endPlaceId =
    endId && endId !== startPlaceId && remainingPlaces.some((place) => place.id === endId)
      ? endId
      : null
  // 담은 장소에서 출발하면 별도 출발점 없이 그 장소를 첫 순서로 고정한다.
  // 도착지는 맨 뒤로 보내, 출발지를 따로 정하지 않았을 때 도착지에서 출발하는 일이 없게 한다
  const routeOrigin = startPlaceId ? null : latestOrigin
  const hasRouteOrigin = Boolean(routeOrigin)
  const visitedCount = visitedPlaces.length
  // 경로 번호(0부터)로 바꾼 고정 순서. 도착지는 마지막 번호이다.
  // 첫 장소에서 출발하면 0번은 출발 장소이므로 고정할 수 없고, 이미 지난 번호나 겹치는 번호는 쓰지 않는다
  const fixedPositions = useMemo(() => {
    const lastIndex = remainingPlaces.length - 1
    const positions = endPlaceId ? { [endPlaceId]: lastIndex } : {}

    if (keepOrder) {
      return positions
    }

    const taken = new Set(Object.values(positions))

    remainingPlaces.forEach(({ id }) => {
      const index = (pins[id] ?? 0) - 1 - visitedCount

      if (
        pins[id] &&
        id !== startPlaceId &&
        id !== endPlaceId &&
        index >= (hasRouteOrigin ? 0 : 1) &&
        index <= lastIndex &&
        !taken.has(index)
      ) {
        positions[id] = index
        taken.add(index)
      }
    })

    return positions
  }, [endPlaceId, hasRouteOrigin, keepOrder, pins, remainingPlaces, startPlaceId, visitedCount])
  // 화면에 보여 줄 고정 순서: { 장소 id: 코스에서 몇 번째인지 }. 도착지는 따로 표시한다
  const pinnedPositions = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(fixedPositions)
          .filter(([id]) => id !== endPlaceId)
          .map(([id, index]) => [id, index + 1 + visitedCount]),
      ),
    [endPlaceId, fixedPositions, visitedCount],
  )
  // 고를 수 있는 순서 범위(코스 기준). 출발 장소와 도착지 자리는 뺀다
  const pinRange = {
    first: visitedCount + (hasRouteOrigin ? 1 : 2),
    last: visitedCount + remainingPlaces.length - (endPlaceId ? 1 : 0),
  }
  // 첫 장소에서 출발할 때 고정한 장소가 출발 장소가 되지 않도록, 고정하지 않은 곳을 앞에 둔다
  const orderedPlaces = useMemo(() => {
    const isFixed = (place) => place.id in fixedPositions

    return [
      ...remainingPlaces.filter((place) => place.id === startPlaceId),
      ...remainingPlaces.filter((place) => place.id !== startPlaceId && !isFixed(place)),
      ...remainingPlaces.filter((place) => isFixed(place) && place.id !== endPlaceId),
      ...remainingPlaces.filter((place) => place.id === endPlaceId),
    ]
  }, [endPlaceId, fixedPositions, remainingPlaces, startPlaceId])
  const {
    optimizationError,
    optimizationLoading,
    optimizedRoute,
    routePath,
    routeSummary,
  } = useWalkingRouteOptimization({
    currentLocation: routeOrigin,
    fixedPositions,
    keepOrder,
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
    saveKeepOrder(keepOrder)
  }, [keepOrder])

  useEffect(() => {
    saveStart(start)
  }, [start])

  useEffect(() => {
    saveEnd(endId)
  }, [endId])

  useEffect(() => {
    savePins(pins)
  }, [pins])

  useEffect(() => {
    if (!pendingCourse) {
      clearSharedHash()
    }
  }, [pendingCourse])

  // 이미 열려 있는 탭에 공유 링크를 붙여넣으면 새로고침 없이 해시만 바뀐다
  const handleHashChange = useEffectEvent(() => {
    // 독 메뉴의 #find 같은 화면 이동은 공유 링크가 아니다
    if (!readSharedCourse()) {
      return
    }

    const next = openSharedCourse(places, keepOrder)

    setPlaces(next.places)
    setKeepOrder(next.keepOrder)
    setPendingCourse(next.pendingCourse)
    setShareNotice({ places: next.places, message: next.message })

    if (next.places !== places) {
      setStart(null)
      setEndId(null)
      setPins({})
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
    // 저장·공유 형식이 받는 수를 넘으면 담지 않는다. 안내는 목록이 바뀌면 사라진다
    if (places.length >= MAX_COURSE_PLACES && !places.some((item) => isSameSpot(item, place))) {
      setShareNotice({
        places,
        message: `장소는 ${MAX_COURSE_PLACES}곳까지 담을 수 있어요. 들른 곳을 지우고 담아 주세요.`,
      })
      return
    }

    setPlaces((prev) => {
      if (prev.length >= MAX_COURSE_PLACES || prev.some((item) => isSameSpot(item, place))) {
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

    if (picked && picked.id === endId) {
      setEndId(null)
    }

    if (picked) {
      setPins((prev) => withoutPin(prev, picked.id))
    }
  }

  // 도착지를 정하면 그곳을 마지막에 두고 나머지 순서를 다시 계산한다
  function chooseEnd(id) {
    setEndId(id)
    setKeepOrder(false)
    setPins((prev) => withoutPin(prev, id))

    if (start?.id === id) {
      setStart(null)
    }
  }

  function removePlace(id) {
    setPlaces((prev) => prev.filter((place) => place.id !== id))

    if (start?.id === id) {
      setStart(null)
    }

    if (endId === id) {
      setEndId(null)
    }

    setPins((prev) => withoutPin(prev, id))

    // 목록을 다 비운 뒤 새로 담는 장소는 공유받은 코스가 아니다
    if (places.length === 1) {
      setKeepOrder(false)
    }
  }

  // position(코스에서 몇 번째)에 그 장소를 고정한다. null이면 고정을 푼다. 같은 순서에 있던 장소는 풀린다
  function choosePin(id, position) {
    setPins((prev) => {
      const next = Object.fromEntries(
        Object.entries(withoutPin(prev, id)).filter(([, value]) => value !== position),
      )

      return position ? { ...next, [id]: position } : next
    })

    if (position) {
      setKeepOrder(false)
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
    setKeepOrder(false)
    setStart(null)
    setEndId(null)
    setPins({})
    setSearchResults([])
    setSearchError('')
  }

  function applyCourse(course) {
    setPlaces(course.places)
    setKeepOrder(course.keepOrder)
    setShareNotice({ places: course.places, message: getImportMessage(course) })
    setStart(course.start ? { ...course.start, locatedAt: Date.now() } : null)
    setEndId(null)
    setPins({})
    setPendingCourse(null)
    document.getElementById('route')?.scrollIntoView()
  }

  function openCourse(course) {
    if (!places.length) {
      applyCourse(course)
      return
    }

    setPendingCourse(course)
    window.scrollTo({ top: 0 })
  }

  function createCourseData() {
    // 이미 들른 곳은 들른 순서로, 남은 곳은 화면에 보이는 순서로 담는다
    const walkingOrder = [
      ...[...visitedPlaces].sort((a, b) => a.visitedAt - b.visitedAt),
      ...optimizedRoute,
    ]

    // 순서 계산에 실패했다면 코스를 여는 쪽에서 다시 계산하게 한다
    return toCourseData(walkingOrder, keepOrder || !optimizationError)
  }

  // 목록에 없는 출발지는 내 보관함에만 저장하고 링크와 게시판에는 넣지 않는다
  function createSavedCourse() {
    const startIsPlace = places.some((place) => place.id === start?.id)

    return { course: createCourseData(), start: startIsPlace ? null : start }
  }

  async function shareCourse() {
    const url = buildShareUrl(createCourseData())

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
        <section className="course-banner" aria-label="불러올 코스">
          <div>
            <strong>
              {getCourseName(pendingCourse)} {pendingCourse.places.length}곳을 불러올까요?
            </strong>
            <ol className="course-preview" aria-label="불러올 코스의 장소">
              {pendingCourse.places.map((place) => (
                <li key={place.id}>{place.name}</li>
              ))}
            </ol>
            <p>불러오면 지금 담아둔 장소 {places.length}곳은 사라집니다.</p>
          </div>
          <div className="banner-actions">
            <button type="button" className="button-primary" onClick={() => applyCourse(pendingCourse)}>
              이 코스 불러오기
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

      <main>
        <div className="workspace">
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
            endPlaceId={endPlaceId}
            onChooseEnd={chooseEnd}
            onChoosePin={choosePin}
            onChooseStart={chooseStart}
            onClearEnd={() => setEndId(null)}
            onMoveToCurrentLocation={moveToCurrentLocation}
            onRemovePlace={removePlace}
            onResetPlaces={resetPlaces}
            onShare={shareCourse}
            onToggleVisited={toggleVisited}
            pinnedPositions={pinnedPositions}
            pinRange={pinRange}
            places={places}
            startPlaceId={startPlaceId}
            sharePending={optimizationLoading}
            shareMessage={shareNotice.places === places ? shareNotice.message : ''}
          />

          <RoutePanel
            allVisited={places.length > 0 && !remainingPlaces.length}
            endPlaceId={endPlaceId}
            keepOrder={keepOrder}
            onReorder={() => setKeepOrder(false)}
            onToggleVisited={toggleVisited}
            optimizationError={optimizationError}
            optimizationLoading={optimizationLoading}
            optimizedRoute={optimizedRoute}
            numberOffset={visitedCount}
            pinnedPositions={pinnedPositions}
            routeOrigin={routeOrigin}
            routeSummary={routeSummary}
          />
        </div>

        <CoursesPanel
          canSave={places.length > 0}
          createCourse={createSavedCourse}
          onOpenCourse={openCourse}
          orderPending={optimizationLoading}
        />
      </main>

      <Dock placeCount={places.length} />
    </div>
  )
}

export default App
