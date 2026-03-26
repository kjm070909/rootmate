import { getMatrixDuration } from './route'

const OSRM_BASE_URL = 'https://router.project-osrm.org'
const OSRM_PROFILE = 'foot'

function toCoordinateString(points) {
  return points.map((point) => `${point.lng},${point.lat}`).join(';')
}

async function fetchJson(url) {
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`도보 경로 API 호출 실패 (${response.status})`)
  }

  const data = await response.json()

  if (data.code && data.code !== 'Ok') {
    throw new Error(`도보 경로 API 오류: ${data.code}`)
  }

  return data
}

export async function buildWalkingTimeMatrix(points) {
  if (points.length <= 1) {
    return [[0]]
  }

  const coordinates = toCoordinateString(points)
  const url = `${OSRM_BASE_URL}/table/v1/${OSRM_PROFILE}/${coordinates}`
  const data = await fetchJson(url)

  if (!data.durations) {
    throw new Error('도보 시간 행렬을 받지 못했습니다.')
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

export async function buildWalkingSegments(startPoint, orderedPlaces) {
  if (!orderedPlaces.length) {
    return []
  }

  const segments = []
  let from = startPoint

  for (const place of orderedPlaces) {
    const coordinates = toCoordinateString([from, place])
    const url = `${OSRM_BASE_URL}/route/v1/${OSRM_PROFILE}/${coordinates}?overview=full&geometries=geojson&steps=false`
    const data = await fetchJson(url)
    const route = data.routes?.[0]

    if (!route) {
      throw new Error('도보 경로 상세 정보를 받지 못했습니다.')
    }

    segments.push({
      from,
      to: place,
      distance: route.distance ?? 0,
      duration: route.duration ?? 0,
      path: (route.geometry?.coordinates ?? []).map(([lng, lat]) => ({ lat, lng })),
    })

    from = place
  }

  return segments
}
