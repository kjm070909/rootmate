import { MAX_COURSE_PLACES } from '../constants/course'

const STORAGE_KEY = 'rootmate:places'
const START_STORAGE_KEY = 'rootmate:start'
const END_STORAGE_KEY = 'rootmate:end'
const PINS_STORAGE_KEY = 'rootmate:pins'
const KEEP_ORDER_STORAGE_KEY = 'rootmate:keep-order'
const COURSES_STORAGE_KEY = 'rootmate:courses'
const HASH_PREFIX = '#course='
const MAX_NAME_LENGTH = 100

// 저장소와 공유 링크는 외부 입력이므로 화면과 지도에 쓰기 전에 형태를 확인한다
function isValidPlace(place) {
  return (
    typeof place?.name === 'string' &&
    place.name.length > 0 &&
    Number.isFinite(place.lat) &&
    Math.abs(place.lat) <= 90 &&
    Number.isFinite(place.lng) &&
    Math.abs(place.lng) <= 180
  )
}

export function loadSavedPlaces() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY))

    return Array.isArray(saved)
      ? saved.filter((place) => isValidPlace(place) && typeof place.id === 'string')
      : []
  } catch {
    return []
  }
}

export function savePlaces(places) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(places))
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 저장 없이 계속 동작한다
  }
}

export function parseStart(saved) {
  // 현재 위치는 좌표 대신 선택 여부만 저장하고 열 때마다 새로 확인한다
  if (saved?.source === 'current') {
    return { source: 'current' }
  }

  return isValidPlace(saved) && typeof saved.id === 'string' ? saved : null
}

export function loadSavedStart() {
  try {
    return parseStart(JSON.parse(window.localStorage.getItem(START_STORAGE_KEY)))
  } catch {
    return null
  }
}

export function saveStart(start) {
  try {
    window.localStorage.setItem(START_STORAGE_KEY, JSON.stringify(start))
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 저장 없이 계속 동작한다
  }
}

// 도착지는 담은 장소 중 하나의 id로만 저장한다
export function loadSavedEnd() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(END_STORAGE_KEY))

    return typeof saved === 'string' ? saved : null
  } catch {
    return null
  }
}

export function saveEnd(endId) {
  try {
    window.localStorage.setItem(END_STORAGE_KEY, JSON.stringify(endId))
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 저장 없이 계속 동작한다
  }
}

// 순서를 고정한 장소: { 장소 id: 코스에서 몇 번째인지(1부터) }
export function loadSavedPins() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(PINS_STORAGE_KEY))

    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
      return {}
    }

    return Object.fromEntries(
      Object.entries(saved).filter(
        ([, position]) =>
          Number.isInteger(position) && position >= 1 && position <= MAX_COURSE_PLACES,
      ),
    )
  } catch {
    return {}
  }
}

export function savePins(pins) {
  try {
    window.localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(pins))
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 저장 없이 계속 동작한다
  }
}

export function loadSavedKeepOrder() {
  try {
    return window.localStorage.getItem(KEEP_ORDER_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function saveKeepOrder(keepOrder) {
  try {
    window.localStorage.setItem(KEEP_ORDER_STORAGE_KEY, String(keepOrder))
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 저장 없이 계속 동작한다
  }
}

function encodeBase64Url(text) {
  const binary = Array.from(new TextEncoder().encode(text), (byte) =>
    String.fromCharCode(byte),
  ).join('')

  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function decodeBase64Url(encoded) {
  const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'))

  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)))
}

// 링크, 보관함, 게시판이 함께 쓰는 형식. keepOrder는 places가 걷는 순서대로 정렬되어
// 있어 받는 사람도 그대로 따라간다는 뜻이다
export function toCourseData(places, keepOrder) {
  return {
    keepOrder,
    places: places.map(({ name, lat, lng }) => [
      name.slice(0, MAX_NAME_LENGTH),
      Number(lat.toFixed(6)),
      Number(lng.toFixed(6)),
    ]),
  }
}

// 읽을 수 없는 코스면 null을 반환한다
export function parseCourse(data) {
  try {
    // 예전 공유 링크는 순서 정보 없이 배열만 담고 있어 받은 쪽에서 순서를 계산한다
    const keepOrder = !Array.isArray(data) && data.keepOrder === true
    const places = (Array.isArray(data) ? data : data.places).map(([name, lat, lng]) => ({
      id: crypto.randomUUID(),
      name,
      lat,
      lng,
      source: 'shared',
    }))
    const valid =
      places.length > 0 &&
      places.length <= MAX_COURSE_PLACES &&
      places.every((place) => isValidPlace(place) && place.name.length <= MAX_NAME_LENGTH)

    return valid ? { places, keepOrder } : null
  } catch {
    return null
  }
}

// 해시는 서버로 전송되지 않으므로 코스 내용이 호스팅 서버에 남지 않는다
export function buildShareUrl(courseData) {
  const { origin, pathname } = window.location

  return `${origin}${pathname}${HASH_PREFIX}${encodeBase64Url(JSON.stringify(courseData))}`
}

// 공유 링크가 아니면 null, 공유 링크지만 읽을 수 없으면 places가 빈 코스를 반환한다
export function readSharedCourse() {
  const { hash } = window.location

  if (!hash.startsWith(HASH_PREFIX)) {
    return null
  }

  try {
    const data = JSON.parse(decodeBase64Url(hash.slice(HASH_PREFIX.length)))

    return parseCourse(data) ?? { places: [], keepOrder: false }
  } catch {
    return { places: [], keepOrder: false }
  }
}

export function loadSavedCourses() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(COURSES_STORAGE_KEY))

    return Array.isArray(saved)
      ? saved
          .filter(
            (item) =>
              typeof item?.id === 'string' &&
              typeof item.title === 'string' &&
              Number.isFinite(item.savedAt) &&
              !Array.isArray(item.course) &&
              parseCourse(item.course),
          )
          .map((item) => ({ ...item, start: parseStart(item.start) }))
      : []
  } catch {
    return []
  }
}

// 다른 탭에서 저장한 코스를 덮어쓰지 않도록 매번 저장소에서 다시 읽는다.
// 저장하지 못하면 null을 반환한다
export function updateSavedCourses(update) {
  const next = update(loadSavedCourses())

  try {
    window.localStorage.setItem(COURSES_STORAGE_KEY, JSON.stringify(next))
    return next
  } catch {
    return null
  }
}

export function clearSharedHash() {
  if (window.location.hash.startsWith(HASH_PREFIX)) {
    const { pathname, search } = window.location
    window.history.replaceState(null, '', `${pathname}${search}`)
  }
}
