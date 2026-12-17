import { getMatrixDuration } from './route'

// FOSSGIS 도보 라우팅 서버. 이용 정책: 초당 1회 이하, OpenStreetMap 출처 표시
const OSRM_BASE_URL = 'https://routing.openstreetmap.de/routed-foot'
const OSRM_PROFILE = 'foot'
const REQUEST_INTERVAL_MS = 1100
const BUSY_RETRY_DELAYS_MS = [3000, 6000]

// 사용자에게 그대로 보여줄 수 있는 오류
export class RouteError extends Error {}

let lastRequestAt = 0

async function waitForRequestSlot(signal) {
  let delay = lastRequestAt + REQUEST_INTERVAL_MS - Date.now()

  while (delay > 0) {
    await new Promise((resolve) => setTimeout(resolve, delay))
    signal?.throwIfAborted()
    delay = lastRequestAt + REQUEST_INTERVAL_MS - Date.now()
  }

  signal?.throwIfAborted()
  lastRequestAt = Date.now()
}

function toCoordinateString(points) {
  return points.map((point) => `${point.lng},${point.lat}`).join(';')
}

async function fetchJson(url, signal) {
  await waitForRequestSlot(signal)

  let response = await fetch(url, { signal })

  // 새로고침 직후처럼 요청이 몰려 거절되면 간격을 늘려 다시 시도한다
  for (const delay of BUSY_RETRY_DELAYS_MS) {
    if (response.status !== 429) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, delay))
    await waitForRequestSlot(signal)
    response = await fetch(url, { signal })
  }

  if (response.status === 429) {
    throw new RouteError('도보 경로 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.')
  }

  if (!response.ok) {
    throw new RouteError(`도보 경로 API 호출 실패 (${response.status})`)
  }

  const data = await response.json()

  if (data.code && data.code !== 'Ok') {
    throw new RouteError(`도보 경로 API 오류: ${data.code}`)
  }

  return data
}

export async function buildWalkingTimeMatrix(points, signal) {
  if (points.length <= 1) {
    return [[0]]
  }

  const coordinates = toCoordinateString(points)
  const url = `${OSRM_BASE_URL}/table/v1/${OSRM_PROFILE}/${coordinates}`
  const data = await fetchJson(url, signal)

  if (!data.durations) {
    throw new RouteError('도보 시간 행렬을 받지 못했습니다.')
  }

  return data.durations
}

function getRouteDurationFromMatrix(matrix, indexedRoute) {
  let total = 0
  let currentIndex = 0

  indexedRoute.forEach((entry) => {
    total += getMatrixDuration(matrix, currentIndex, entry.matrixIndex)
    currentIndex = entry.matrixIndex
  })

  return total
}

export function optimizePlacesByDurationMatrix(startPoint, places, durationMatrix) {
  if (places.length <= 1) {
    return places
  }

  const indexedPlaces = places.map((place, index) => ({ place, matrixIndex: index + 1 }))
  const route = []
  let currentIndex = 0
  const remaining = [...indexedPlaces]

  while (remaining.length) {
    let bestIndex = 0
    let bestDuration = getMatrixDuration(durationMatrix, currentIndex, remaining[0].matrixIndex)

    for (let i = 1; i < remaining.length; i += 1) {
      const candidateDuration = getMatrixDuration(durationMatrix, currentIndex, remaining[i].matrixIndex)

      if (candidateDuration < bestDuration) {
        bestDuration = candidateDuration
        bestIndex = i
      }
    }

    const [nextStop] = remaining.splice(bestIndex, 1)
    route.push(nextStop)
    currentIndex = nextStop.matrixIndex
  }

  let improved = true
  while (improved) {
    improved = false

    for (let i = 0; i < route.length - 1; i += 1) {
      for (let j = i + 1; j < route.length; j += 1) {
        const candidate = [
          ...route.slice(0, i),
          ...route.slice(i, j + 1).reverse(),
          ...route.slice(j + 1),
        ]

        if (
          getRouteDurationFromMatrix(durationMatrix, candidate) + 1 <
          getRouteDurationFromMatrix(durationMatrix, route)
        ) {
          route.splice(0, route.length, ...candidate)
          improved = true
        }
      }
    }
  }

  return route.map((entry) => entry.place)
}

// 모든 경유지를 한 번에 요청하고, 구간별 값은 legs에서 읽는다
export async function buildWalkingRoute(points, signal) {
  if (points.length <= 1) {
    return { legs: [], path: [] }
  }

  const coordinates = toCoordinateString(points)
  const url = `${OSRM_BASE_URL}/route/v1/${OSRM_PROFILE}/${coordinates}?overview=full&geometries=geojson&steps=false`
  const data = await fetchJson(url, signal)
  const route = data.routes?.[0]

  if (!route) {
    throw new RouteError('도보 경로 상세 정보를 받지 못했습니다.')
  }

  return {
    legs: route.legs.map((leg) => ({ distance: leg.distance ?? 0, duration: leg.duration ?? 0 })),
    path: (route.geometry?.coordinates ?? []).map(([lng, lat]) => ({ lat, lng })),
  }
}
