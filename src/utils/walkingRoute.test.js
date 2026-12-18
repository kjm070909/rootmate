import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  RouteError,
  buildWalkingTimeMatrix,
  findUnreachableIndexes,
  optimizePlacesByDurationMatrix,
} from './walkingRoute'

// 매번 같은 값이 나오는 난수
function createRandom(seed) {
  let state = seed

  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 가는 시간과 오는 시간이 다른 무작위 시간표. 0번은 출발지
function randomMatrix(size, random) {
  return Array.from({ length: size }, (_, i) =>
    Array.from({ length: size }, (_, j) => (i === j ? 0 : Math.round(random() * 1000))),
  )
}

// 지도 위 점처럼 거리에 비례하는 시간표
function pointMatrix(size, random) {
  const points = Array.from({ length: size }, () => [random() * 2000, random() * 2000])
  return points.map(([x1, y1]) => points.map(([x2, y2]) => Math.hypot(x1 - x2, y1 - y2)))
}

function makePlaces(count) {
  return Array.from({ length: count }, (_, index) => ({ id: index + 1 }))
}

// 행렬 번호 순서의 총 시간. 출발지(0번)에서 시작한다
function totalDuration(matrix, order) {
  let total = 0
  let current = 0

  order.forEach((index) => {
    total += matrix[current][index]
    current = index
  })

  return total
}

function orderOf(places) {
  return places.map((place) => place.id)
}

// 모든 순서를 직접 세어 구한 최소 시간. slots[k]가 0 이상이면 k번째 장소(행렬 k+1번)는 그 자리에만 둔다
function bruteForceBest(matrix, count, slots = []) {
  const all = Array.from({ length: count }, (_, i) => i + 1)
  let best = Number.POSITIVE_INFINITY

  const visit = (order, used) => {
    if (order.length === count) {
      best = Math.min(best, totalDuration(matrix, order))
      return
    }

    // 이 자리에 고정한 장소가 있으면 그곳만, 없으면 고정하지 않은 곳만 놓을 수 있다
    const fixedHere = all.find((index) => slots[index - 1] === order.length)
    const candidates = fixedHere ? [fixedHere] : all.filter((index) => (slots[index - 1] ?? -1) === -1)

    candidates.forEach((index) => {
      if (!used.has(index)) {
        used.add(index)
        visit([...order, index], used)
        used.delete(index)
      }
    })
  }

  visit([], new Set())
  return best
}

// 비교용 Held-Karp. 근사 탐색이 정답에 얼마나 가까운지 재는 데 쓴다
function exactBest(matrix, count) {
  const states = 1 << count
  const cost = Array.from({ length: states }, () => new Array(count).fill(Number.POSITIVE_INFINITY))

  for (let last = 0; last < count; last += 1) {
    cost[1 << last][last] = matrix[0][last + 1]
  }

  for (let visited = 1; visited < states; visited += 1) {
    for (let last = 0; last < count; last += 1) {
      if (!(visited & (1 << last))) {
        continue
      }

      for (let next = 0; next < count; next += 1) {
        if (!(visited & (1 << next))) {
          const nextVisited = visited | (1 << next)
          cost[nextVisited][next] = Math.min(
            cost[nextVisited][next],
            cost[visited][last] + matrix[last + 1][next + 1],
          )
        }
      }
    }
  }

  return Math.min(...cost[states - 1])
}

// 마지막 장소만 마지막 자리에 고정한다
function endSlots(count) {
  return [...new Array(count - 1).fill(-1), count - 1]
}

// 무작위로 몇 곳을 서로 다른 자리에 고정한다
function randomSlots(count, random) {
  const slots = new Array(count).fill(-1)
  const freeSlots = Array.from({ length: count }, (_, i) => i)

  for (let place = 0; place < count; place += 1) {
    if (random() < 0.3) {
      const [slot] = freeSlots.splice(Math.floor(random() * freeSlots.length), 1)
      slots[place] = slot
    }
  }

  return slots
}

function expectSlots(result, slots) {
  slots.forEach((slot, place) => {
    if (slot !== -1) {
      expect(result[slot].id).toBe(place + 1)
    }
  })
}

function expectPermutation(result, count) {
  expect([...orderOf(result)].sort((a, b) => a - b)).toEqual(makePlaces(count).map((p) => p.id))
}

describe('optimizePlacesByDurationMatrix', () => {
  it('12곳 이하에서는 모든 순서를 센 결과와 같은 최소 시간을 낸다', () => {
    const random = createRandom(1)

    for (let trial = 0; trial < 200; trial += 1) {
      const count = 2 + (trial % 7)
      const matrix = randomMatrix(count + 1, random)
      const result = optimizePlacesByDurationMatrix(null, makePlaces(count), matrix)

      expectPermutation(result, count)
      expect(totalDuration(matrix, orderOf(result))).toBe(bruteForceBest(matrix, count))
    }
  })

  it('도착지를 고정하면 마지막에 두고, 그 조건에서 최소 시간을 낸다', () => {
    const random = createRandom(2)

    for (let trial = 0; trial < 100; trial += 1) {
      const count = 3 + (trial % 6)
      const matrix = randomMatrix(count + 1, random)
      const slots = endSlots(count)
      const result = optimizePlacesByDurationMatrix(null, makePlaces(count), matrix, slots)

      expectPermutation(result, count)
      expect(result.at(-1).id).toBe(count)
      expect(totalDuration(matrix, orderOf(result))).toBe(bruteForceBest(matrix, count, slots))
    }
  })

  it('중간 자리에 고정한 장소가 있어도 그 조건에서 최소 시간을 낸다', () => {
    const random = createRandom(7)

    for (let trial = 0; trial < 150; trial += 1) {
      const count = 3 + (trial % 6)
      const matrix = randomMatrix(count + 1, random)
      const slots = randomSlots(count, random)
      const result = optimizePlacesByDurationMatrix(null, makePlaces(count), matrix, slots)

      expectPermutation(result, count)
      expectSlots(result, slots)
      expect(totalDuration(matrix, orderOf(result))).toBe(bruteForceBest(matrix, count, slots))
    }
  })

  it('근사 탐색에서도 고정한 자리를 지킨다', () => {
    const random = createRandom(8)

    for (let trial = 0; trial < 20; trial += 1) {
      const count = 20 + trial
      const slots = randomSlots(count, random)
      const result = optimizePlacesByDurationMatrix(
        null,
        makePlaces(count),
        pointMatrix(count + 1, random),
        slots,
      )

      expectPermutation(result, count)
      expectSlots(result, slots)
    }
  })

  it('13곳 이상에서는 근사 탐색이 정답에 가깝다', () => {
    const random = createRandom(3)
    const ratios = []

    for (let trial = 0; trial < 20; trial += 1) {
      const count = 13 + (trial % 3)
      const matrix = pointMatrix(count + 1, random)
      const result = optimizePlacesByDurationMatrix(null, makePlaces(count), matrix)

      expectPermutation(result, count)
      ratios.push(totalDuration(matrix, orderOf(result)) / exactBest(matrix, count))
    }

    expect(Math.max(...ratios)).toBeLessThan(1.1)
    expect(ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length).toBeLessThan(1.03)
  })

  it('근사 탐색에서도 도착지는 마지막에 남는다', () => {
    const count = 30
    const matrix = pointMatrix(count + 1, createRandom(4))
    const result = optimizePlacesByDurationMatrix(null, makePlaces(count), matrix, endSlots(count))

    expectPermutation(result, count)
    expect(result.at(-1).id).toBe(count)
  })

  it('최대인 100곳도 오래 걸리지 않는다', () => {
    const count = 100
    const matrix = pointMatrix(count + 1, createRandom(5))
    const startedAt = performance.now()
    const result = optimizePlacesByDurationMatrix(null, makePlaces(count), matrix)

    expectPermutation(result, count)
    expect(performance.now() - startedAt).toBeLessThan(1000)
  })

  it('갈 수 없는 구간(null)이 있어도 그 구간을 피하는 순서를 찾는다', () => {
    // 출발지에서 2번으로는 못 가지만 1번을 거치면 갈 수 있다
    const matrix = [
      [0, 100, null],
      [100, 0, 100],
      [null, 100, 0],
    ]

    expect(orderOf(optimizePlacesByDurationMatrix(null, makePlaces(2), matrix))).toEqual([1, 2])
  })

  it('갈 수 없는 구간 때문에 완주할 순서가 없으면 근사 탐색으로 모든 장소를 담은 순서를 낸다', () => {
    // 1번과 2번 사이는 어느 방향으로도 못 간다
    const matrix = [
      [0, 100, 100],
      [100, 0, null],
      [100, null, 0],
    ]

    expectPermutation(optimizePlacesByDurationMatrix(null, makePlaces(2), matrix), 2)
  })

  it('13곳 이상에서도 갈 수 없는 구간을 피한다', () => {
    const count = 20
    const matrix = pointMatrix(count + 1, createRandom(6))
    // 1번에서 2번으로 가는 길만 끊는다
    matrix[1][2] = null
    const result = orderOf(optimizePlacesByDurationMatrix(null, makePlaces(count), matrix))

    expectPermutation(result.map((id) => ({ id })), count)
    expect(result.findIndex((id, index) => id === 1 && result[index + 1] === 2)).toBe(-1)
  })
})

describe('findUnreachableIndexes', () => {
  it('어느 곳에서도 닿을 수 없는 장소를 찾는다', () => {
    const matrix = [
      [0, 100, null],
      [100, 0, null],
      [null, null, 0],
    ]

    expect(findUnreachableIndexes(matrix)).toEqual([2])
  })

  it('다른 장소를 거쳐 닿을 수 있으면 갈 수 있는 장소로 본다', () => {
    const matrix = [
      [0, 100, null],
      [100, 0, 100],
      [null, 100, 0],
    ]

    expect(findUnreachableIndexes(matrix)).toEqual([])
  })
})

describe('도보 서버 요청', () => {
  const points = [
    { lat: 35.156, lng: 129.064 },
    { lat: 35.159, lng: 129.064 },
  ]

  // 요청 간격은 모듈 안에 마지막 요청 시각으로 남으므로, 테스트마다 시계를 앞 테스트보다 충분히 뒤로 둔다
  let clock = Date.now()

  beforeEach(() => {
    clock += 24 * 60 * 60 * 1000
    vi.useFakeTimers({ now: clock })
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  // 연결만 되고 답이 오지 않는 서버. 요청이 끊기면 그때 실패한다
  function hangingFetch() {
    return vi.fn(
      (url, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
  }

  it('서버가 답하지 않으면 한 번 다시 시도한 뒤 원인을 알려준다', async () => {
    const fetchMock = hangingFetch()
    vi.stubGlobal('fetch', fetchMock)

    const request = buildWalkingTimeMatrix(points)
    const outcome = expect(request).rejects.toThrow(
      new RouteError('도보 경로 서버가 응답하지 않아요. 잠시 후 다시 시도해주세요.'),
    )
    await vi.advanceTimersByTimeAsync(60000)
    await outcome

    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('다시 시도해서 답이 오면 그 결과를 쓴다', async () => {
    const durations = [
      [0, 300],
      [300, 0],
    ]
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ code: 'Ok', durations })))
    vi.stubGlobal('fetch', fetchMock)

    const request = buildWalkingTimeMatrix(points)
    await vi.advanceTimersByTimeAsync(10000)

    await expect(request).resolves.toEqual(durations)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('계산이 취소되면 다시 시도하지 않고 취소로 끝난다', async () => {
    const fetchMock = hangingFetch()
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()

    const request = buildWalkingTimeMatrix(points, controller.signal)
    const outcome = expect(request).rejects.not.toBeInstanceOf(RouteError)
    await vi.advanceTimersByTimeAsync(3000)
    controller.abort()
    await vi.advanceTimersByTimeAsync(60000)
    await outcome

    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
