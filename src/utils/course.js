const STORAGE_KEY = 'rootmate:places'
const START_STORAGE_KEY = 'rootmate:start'
const HASH_PREFIX = '#course='
const MAX_SHARED_PLACES = 100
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

export function loadSavedStart() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(START_STORAGE_KEY))

    // 현재 위치는 좌표 대신 선택 여부만 저장하고 열 때마다 새로 확인한다
    if (saved?.source === 'current') {
      return { source: 'current' }
    }

    return isValidPlace(saved) && typeof saved.id === 'string' ? saved : null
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

// 해시는 서버로 전송되지 않으므로 코스 내용이 호스팅 서버에 남지 않는다
export function buildShareUrl(places) {
  const compact = places.map(({ name, lat, lng }) => [
    name.slice(0, MAX_NAME_LENGTH),
    Number(lat.toFixed(6)),
    Number(lng.toFixed(6)),
  ])
  const { origin, pathname } = window.location

  return `${origin}${pathname}${HASH_PREFIX}${encodeBase64Url(JSON.stringify(compact))}`
}

// 공유 링크가 아니면 null, 공유 링크지만 읽을 수 없으면 빈 배열을 반환한다
export function readSharedPlaces() {
  const { hash } = window.location

  if (!hash.startsWith(HASH_PREFIX)) {
    return null
  }

  try {
    const places = JSON.parse(decodeBase64Url(hash.slice(HASH_PREFIX.length))).map(
      ([name, lat, lng]) => ({ id: crypto.randomUUID(), name, lat, lng, source: 'shared' }),
    )
    const valid =
      places.length <= MAX_SHARED_PLACES &&
      places.every((place) => isValidPlace(place) && place.name.length <= MAX_NAME_LENGTH)

    return valid ? places : []
  } catch {
    return []
  }
}

export function clearSharedHash() {
  if (window.location.hash.startsWith(HASH_PREFIX)) {
    const { pathname, search } = window.location
    window.history.replaceState(null, '', `${pathname}${search}`)
  }
}
