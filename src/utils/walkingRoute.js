import { getMatrixDuration } from './route'

// FOSSGIS 도보 라우팅 서버. 이용 정책: 초당 1회 이하, OpenStreetMap 출처 표시
const OSRM_BASE_URL = 'https://routing.openstreetmap.de/routed-foot'
const OSRM_PROFILE = 'foot'
const REQUEST_INTERVAL_MS = 1100
const BUSY_RETRY_DELAYS_MS = [3000, 6000]
const MAX_TABLE_POINTS = 100
// 서버가 바쁘면 연결만 되고 답이 오지 않는다. 브라우저 기본값(수십 초)까지 기다리지 않고 끊는다.
// 100곳 시간표도 보통 몇 초 안에 오므로 넉넉하게 잡았다
const REQUEST_TIMEOUT_MS = 15000
// 응답이 없거나 연결이 끊긴 요청을 다시 보내는 횟수
const NETWORK_RETRY_COUNT = 1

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

// 요청 하나를 보내고 본문까지 읽는다. 서버가 REQUEST_TIMEOUT_MS 안에 끝내지 않으면 끊는다.
// signal(사용자가 입력을 바꿔 계산이 취소된 경우)이 끊기면 함께 끊는다
async function requestOnce(url, signal) {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, REQUEST_TIMEOUT_MS)
  signal?.addEventListener('abort', abort, { once: true })

  try {
    const response = await fetch(url, { signal: controller.signal })
    // OSRM은 길이 없을 때 400과 함께 code를 보내므로 오류 응답도 본문을 읽어 본다
    const data = await response.json().catch(() => null)
    // 본문을 읽다가 끊긴 경우도 응답이 없던 것으로 본다
    controller.signal.throwIfAborted()

    return { status: response.status, ok: response.ok, data }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

// 연결이 안 되거나 제한 시간을 넘기면 NETWORK_RETRY_COUNT번 더 시도한다. 계산 취소는 그대로 던진다
async function requestWithRetry(url, signal) {
  for (let attempt = 0; ; attempt += 1) {
    await waitForRequestSlot(signal)

    try {
      return await requestOnce(url, signal)
    } catch (error) {
      signal?.throwIfAborted()

      if (attempt >= NETWORK_RETRY_COUNT) {
        throw new RouteError('도보 경로 서버가 응답하지 않아요. 잠시 후 다시 시도해주세요.', {
          cause: error,
        })
      }
    }
  }
}

async function fetchJson(url, signal) {
  let result = await requestWithRetry(url, signal)

  // 새로고침 직후처럼 요청이 몰려 거절되면 간격을 늘려 다시 시도한다
  for (const delay of BUSY_RETRY_DELAYS_MS) {
    if (result.status !== 429) {
      break
    }

    await new Promise((resolve) => setTimeout(resolve, delay))
    result = await requestWithRetry(url, signal)
  }

  if (result.status === 429) {
    throw new RouteError('도보 경로 서버가 혼잡합니다. 잠시 후 다시 시도해주세요.')
  }

  const { data } = result

  if (data?.code === 'NoRoute') {
    throw new RouteError('걸어서 이어지는 길을 찾지 못한 구간이 있어요. 장소를 바꿔 보세요.')
  }

  if (!result.ok || !data) {
    throw new RouteError(`도보 경로 API 호출 실패 (${result.status})`)
  }

  if (data.code && data.code !== 'Ok') {
    throw new RouteError(`도보 경로 API 오류: ${data.code}`)
  }

  return data
}

export async function buildWalkingTimeMatrix(points, signal) {
  if (points.length <= 1) {
    return [[0]]
  }

  // OSRM table 요청의 기본 좌표 한도. 넘기면 서버가 거절하므로 미리 안내한다
  if (points.length > MAX_TABLE_POINTS) {
    throw new RouteError(
      `출발지를 포함해 ${MAX_TABLE_POINTS}곳까지 순서를 계산할 수 있어요. 들른 곳은 표시해 주세요.`,
    )
  }

  const coordinates = toCoordinateString(points)
  const url = `${OSRM_BASE_URL}/table/v1/${OSRM_PROFILE}/${coordinates}`
  const data = await fetchJson(url, signal)

  if (!data.durations) {
    throw new RouteError('도보 시간 행렬을 받지 못했습니다.')
  }

  return data.durations
}

// 걸어서 갈 수 없는 구간(서버가 null을 준 칸)은 이 시간으로 계산한다.
// Infinity끼리는 크기를 비교할 수 없어 순서를 고칠 수 없으므로, 아주 큰 유한값으로 두고 최대한 피하게 한다
const UNREACHABLE_DURATION = 1e9
// 이만큼(초) 넘게 줄어야 순서를 바꾼다. 미세한 차이로 순서가 흔들리지 않게 한다
const MIN_IMPROVEMENT = 1
// 근사 탐색은 출발지에서 가까운 몇 곳을 각각 첫 장소로 두고 시작해 본 뒤 가장 빠른 결과를 고른다
const HEURISTIC_START_COUNT = 8
// Or-opt에서 한 번에 옮겨 보는 연속 장소 수
const OR_OPT_MAX_SEGMENT = 3

function legDuration(matrix, from, to) {
  if (to === undefined) {
    return 0
  }

  const value = getMatrixDuration(matrix, from, to)
  return Number.isFinite(value) ? value : UNREACHABLE_DURATION
}

// 출발지(행렬 0번)에서 다른 장소를 거쳐서라도 걸어서 닿을 수 없는 행렬 번호들
export function findUnreachableIndexes(durationMatrix) {
  const size = durationMatrix.length
  const reached = new Array(size).fill(false)
  const queue = [0]
  reached[0] = true

  for (let head = 0; head < queue.length; head += 1) {
    const from = queue[head]

    for (let to = 0; to < size; to += 1) {
      if (!reached[to] && Number.isFinite(getMatrixDuration(durationMatrix, from, to))) {
        reached[to] = true
        queue.push(to)
      }
    }
  }

  return reached.flatMap((isReached, index) => (isReached ? [] : [index]))
}

// 이 개수 이하면 모든 순서를 비교해 가장 빠른 순서를 정확히 구한다.
// 계산량은 2^n × n², 메모리는 2^n × n 칸이라 장소가 하나 늘 때마다 두 배 넘게 커진다.
// 15 이상은 휴대폰에서 눈에 띄게 느려지고, 20이면 메모리가 수백 MB이므로 올리지 말 것.
// previous를 Int8Array에, 방문 집합을 32비트 정수에 담으므로 어떤 경우에도 30을 넘으면 안 된다.
// 자리를 고정한 장소는 고를 순서가 없으므로 FREE 한도에 세지 않고, 전체는 TOTAL까지만 받는다
const EXACT_SEARCH_MAX_FREE_PLACES = 12
const EXACT_SEARCH_MAX_TOTAL_PLACES = 15

// slots[k]는 k번째 장소(행렬 k+1번)가 들어가야 할 자리(0부터)이고, 고정하지 않았으면 -1이다
function canTakeSlot(slots, takenSlots, place, slot) {
  return slots[place] === slot || (slots[place] === -1 && !takenSlots[slot])
}

// Held-Karp 동적 계획법: cost[visited][last] = 출발지에서 visited 집합을 모두 들르고 last에서 끝나는 최소 시간.
// 모든 순서를 직접 세면 n!이지만, 이 방식은 2^n × n² 번이면 끝난다. 출발지로 돌아오지 않는다.
// visited에 든 장소 수가 곧 다음 장소의 자리이므로, 자리를 고정한 장소는 그 자리에서만 들른다
function findExactOrder(placeCount, durationMatrix, slots, takenSlots) {
  const stateCount = 1 << placeCount
  const cost = new Float64Array(stateCount * placeCount).fill(Number.POSITIVE_INFINITY)
  const previous = new Int8Array(stateCount * placeCount).fill(-1)
  const visitedCount = new Uint8Array(stateCount)

  for (let visited = 1; visited < stateCount; visited += 1) {
    visitedCount[visited] = visitedCount[visited >> 1] + (visited & 1)
  }

  for (let last = 0; last < placeCount; last += 1) {
    if (canTakeSlot(slots, takenSlots, last, 0)) {
      cost[(1 << last) * placeCount + last] = getMatrixDuration(durationMatrix, 0, last + 1)
    }
  }

  for (let visited = 1; visited < stateCount; visited += 1) {
    const slot = visitedCount[visited]

    for (let last = 0; last < placeCount; last += 1) {
      const current = cost[visited * placeCount + last]

      if (!(visited & (1 << last)) || current === Number.POSITIVE_INFINITY) {
        continue
      }

      for (let next = 0; next < placeCount; next += 1) {
        if (visited & (1 << next) || !canTakeSlot(slots, takenSlots, next, slot)) {
          continue
        }

        const nextVisited = visited | (1 << next)
        const candidate = current + getMatrixDuration(durationMatrix, last + 1, next + 1)

        if (candidate < cost[nextVisited * placeCount + next]) {
          cost[nextVisited * placeCount + next] = candidate
          previous[nextVisited * placeCount + next] = last
        }
      }
    }
  }

  const allVisited = stateCount - 1
  let bestLast = -1
  let bestCost = Number.POSITIVE_INFINITY

  for (let last = 0; last < placeCount; last += 1) {
    const total = cost[allVisited * placeCount + last]

    if (total < bestCost) {
      bestCost = total
      bestLast = last
    }
  }

  // 걸어서 갈 수 없는 구간 때문에 완주할 수 있는 순서가 없으면 근사 탐색에 맡긴다
  if (bestLast === -1) {
    return null
  }

  const order = []
  let visited = allVisited
  let last = bestLast

  while (last !== -1) {
    order.push(last)
    const before = previous[visited * placeCount + last]
    visited &= ~(1 << last)
    last = before
  }

  return order.reverse()
}

// 출발지(0번)에서 시작해 자리마다, 고정한 장소가 있으면 그곳을, 없으면 남은 곳 중 가장 빨리 갈 수 있는 곳을 고른다.
// 첫 번째 자유 자리는 firstStop으로 정한다. fixedAt[자리]는 그 자리에 고정한 행렬 번호이고, 없으면 -1이다
function buildNearestNeighborOrder(matrix, fixedAt, freeIndexes, firstStop) {
  const remaining = freeIndexes.filter((index) => index !== firstStop)
  const order = []
  let current = 0
  let usedFirst = firstStop === undefined

  fixedAt.forEach((fixed) => {
    if (fixed !== -1) {
      current = fixed
    } else if (!usedFirst) {
      usedFirst = true
      current = firstStop
    } else {
      let best = 0

      for (let i = 1; i < remaining.length; i += 1) {
        if (legDuration(matrix, current, remaining[i]) < legDuration(matrix, current, remaining[best])) {
          best = i
        }
      }

      ;[current] = remaining.splice(best, 1)
    }

    order.push(current)
  })

  return order
}

function getSequenceDuration(matrix, sequence) {
  let total = 0

  for (let i = 0; i < sequence.length - 1; i += 1) {
    total += legDuration(matrix, sequence[i], sequence[i + 1])
  }

  return total
}

// 2-opt: sequence[i..j] 구간을 뒤집어 빨라지면 바꾼다. 고정한 장소가 든 구간은 뒤집지 않는다.
// 가는 시간과 오는 시간이 다를 수 있어, 앞뒤로 누적한 시간으로 뒤집힌 안쪽 구간까지 한 번에 비교한다
function tryTwoOpt(matrix, sequence, hasFixed) {
  const lastIndex = sequence.length - 1
  const forward = [0]
  const backward = [0]

  for (let k = 0; k < lastIndex; k += 1) {
    forward.push(forward[k] + legDuration(matrix, sequence[k], sequence[k + 1]))
    backward.push(backward[k] + legDuration(matrix, sequence[k + 1], sequence[k]))
  }

  for (let i = 1; i < lastIndex; i += 1) {
    const before = sequence[i - 1]

    for (let j = i + 1; j <= lastIndex; j += 1) {
      if (hasFixed(i, j)) {
        break
      }

      const after = sequence[j + 1]
      const oldDuration =
        legDuration(matrix, before, sequence[i]) +
        (forward[j] - forward[i]) +
        legDuration(matrix, sequence[j], after)
      const newDuration =
        legDuration(matrix, before, sequence[j]) +
        (backward[j] - backward[i]) +
        legDuration(matrix, sequence[i], after)

      if (newDuration + MIN_IMPROVEMENT < oldDuration) {
        sequence.splice(i, j - i + 1, ...sequence.slice(i, j + 1).reverse())
        return true
      }
    }
  }

  return false
}

// Or-opt: 연속한 1~3곳을 빼서 다른 자리에 끼워 넣어 빨라지면 옮긴다.
// 옮기면 사이에 있던 장소의 자리가 밀리므로, 그 사이에 고정한 장소가 있으면 옮기지 않는다
function tryOrOpt(matrix, sequence, hasFixed) {
  const lastIndex = sequence.length - 1

  for (let length = 1; length <= OR_OPT_MAX_SEGMENT; length += 1) {
    for (let i = 1; i + length - 1 <= lastIndex; i += 1) {
      const k = i + length - 1
      const prev = sequence[i - 1]
      const next = sequence[k + 1]
      const removeGain =
        legDuration(matrix, prev, sequence[i]) +
        legDuration(matrix, sequence[k], next) -
        legDuration(matrix, prev, next)

      for (let p = 0; p <= lastIndex; p += 1) {
        // p 바로 뒤에 끼워 넣는다. 구간 안이나 원래 자리는 건너뛴다
        if ((p >= i - 1 && p <= k) || (p < i ? hasFixed(p + 1, k) : hasFixed(i, p))) {
          continue
        }

        const a = sequence[p]
        const b = sequence[p + 1]
        const insertCost =
          legDuration(matrix, a, sequence[i]) +
          legDuration(matrix, sequence[k], b) -
          legDuration(matrix, a, b)

        if (insertCost + MIN_IMPROVEMENT < removeGain) {
          const segment = sequence.splice(i, length)
          sequence.splice(p < i ? p + 1 : p - length + 1, 0, ...segment)
          return true
        }
      }
    }
  }

  return false
}

// 장소가 많을 때의 근사 탐색: 최근접 이웃으로 시작해 2-opt와 Or-opt로 더 줄일 수 없을 때까지 고친다.
// 첫 장소를 바꿔 가며 여러 번 시도해 한 번의 시작에 결과가 좌우되지 않게 한다. 결과는 행렬 번호 순서
function findHeuristicOrder(placeCount, matrix, slots) {
  const fixedAt = new Array(placeCount).fill(-1)
  slots.forEach((slot, place) => {
    if (slot !== -1) {
      fixedAt[slot] = place + 1
    }
  })

  const freeIndexes = slots.flatMap((slot, place) => (slot === -1 ? [place + 1] : []))
  // 첫 자리가 고정이면 첫 장소를 바꿔 볼 필요가 없다
  const firstStops =
    fixedAt[0] === -1
      ? [...freeIndexes]
          .sort((a, b) => legDuration(matrix, 0, a) - legDuration(matrix, 0, b))
          .slice(0, HEURISTIC_START_COUNT)
      : [undefined]
  // fixedCount[k]: 경로(맨 앞은 출발지) 0..k-1번째 중 고정한 자리 수. 자리는 움직이지 않으므로 한 번만 센다
  const fixedCount = [0, 0]
  fixedAt.forEach((fixed, slot) => fixedCount.push(fixedCount[slot + 1] + (fixed === -1 ? 0 : 1)))
  const hasFixed = (from, to) => fixedCount[to + 1] - fixedCount[from] > 0
  let bestOrder = null
  let bestDuration = Number.POSITIVE_INFINITY

  firstStops.forEach((firstStop) => {
    const sequence = [0, ...buildNearestNeighborOrder(matrix, fixedAt, freeIndexes, firstStop)]

    while (tryTwoOpt(matrix, sequence, hasFixed) || tryOrOpt(matrix, sequence, hasFixed)) {
      // 더 줄일 수 없을 때까지 반복한다
    }

    const duration = getSequenceDuration(matrix, sequence)

    if (duration < bestDuration) {
      bestDuration = duration
      bestOrder = sequence.slice(1)
    }
  })

  return bestOrder
}

// durationMatrix는 [출발지, ...places] 순서로 만든 행렬이다.
// fixedSlots[k]가 0 이상이면 places[k]를 그 자리(0부터)에 고정하고 나머지 순서만 정한다.
// 고정한 자리는 서로 겹치지 않고 places.length보다 작아야 한다
export function optimizePlacesByDurationMatrix(startPoint, places, durationMatrix, fixedSlots = []) {
  const slots = places.map((_, index) => fixedSlots[index] ?? -1)
  const takenSlots = new Array(places.length).fill(false)
  slots.forEach((slot) => {
    if (slot !== -1) {
      takenSlots[slot] = true
    }
  })
  const freeCount = slots.filter((slot) => slot === -1).length

  if (places.length <= 1) {
    return places
  }

  if (
    freeCount <= EXACT_SEARCH_MAX_FREE_PLACES &&
    places.length <= EXACT_SEARCH_MAX_TOTAL_PLACES
  ) {
    const exactOrder = findExactOrder(places.length, durationMatrix, slots, takenSlots)

    if (exactOrder) {
      return exactOrder.map((index) => places[index])
    }
  }

  // 장소가 많거나, 걸어서 갈 수 없는 구간 때문에 완주할 수 있는 순서가 없을 때
  return findHeuristicOrder(places.length, durationMatrix, slots).map((index) => places[index - 1])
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
