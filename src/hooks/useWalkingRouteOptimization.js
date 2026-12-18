import { useEffect, useMemo, useState } from 'react'
import {
  RouteError,
  buildWalkingRoute,
  buildWalkingTimeMatrix,
  findUnreachableIndexes,
  optimizePlacesByDurationMatrix,
} from '../utils/walkingRoute'

const FALLBACK_ERROR = '도보 경로 계산에 실패했습니다. 잠시 후 다시 시도해주세요.'
const MAX_LISTED_NAMES = 3

function formatPlaceNames(names) {
  const listed = names.slice(0, MAX_LISTED_NAMES).join(', ')
  return names.length > MAX_LISTED_NAMES ? `${listed} 외 ${names.length - MAX_LISTED_NAMES}곳` : listed
}

const NO_FIXED_POSITIONS = {}

// fixedPositions는 { 장소 id: 결과 경로에서의 번호(0부터) }이다. 그 장소는 그 번호에만 들른다.
// 번호는 서로 겹치지 않아야 하고, 현재 위치 없이 첫 장소에서 출발하면 0번(출발 장소)은 고정할 수 없다
export function useWalkingRouteOptimization({
  currentLocation,
  fixedPositions = NO_FIXED_POSITIONS,
  keepOrder,
  places,
}) {
  // 어떤 입력으로 계산한 결과인지 함께 저장해, 이전 결과가 화면에 남지 않게 한다
  const [result, setResult] = useState(null)
  const needsRoute = places.length > 1 || (places.length === 1 && Boolean(currentLocation))
  const isCurrent =
    result?.places === places &&
    result?.currentLocation === currentLocation &&
    result?.fixedPositions === fixedPositions &&
    result?.keepOrder === keepOrder

  useEffect(() => {
    if (!needsRoute) {
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    async function optimize() {
      try {
        const startPoint = currentLocation ?? places[0]
        const stops = currentLocation ? places : places.slice(1)
        let ordered = stops

        if (!keepOrder) {
          const matrix = await buildWalkingTimeMatrix([startPoint, ...stops], signal)
          // 행렬 0번은 출발지, 1번부터 stops이다
          const unreachable = findUnreachableIndexes(matrix).map((index) => stops[index - 1].name)

          // 모든 장소에 닿지 못하면 장소보다 출발지가 고립된 경우이다
          if (unreachable.length > 1 && unreachable.length === stops.length) {
            throw new RouteError('출발지에서 걸어서 갈 수 있는 장소가 없어요. 출발지를 바꿔 보세요.')
          }

          if (unreachable.length) {
            throw new RouteError(`걸어서 갈 수 없는 장소가 있어요: ${formatPlaceNames(unreachable)}`)
          }

          // 경로 번호를 stops 안의 자리로 바꾼다. 출발 장소는 stops에 없으므로 한 칸 당긴다
          const offset = currentLocation ? 0 : 1
          const fixedSlots = stops.map((place) => {
            const slot = (fixedPositions[place.id] ?? -1) - offset
            return slot >= 0 && slot < stops.length ? slot : -1
          })

          ordered = optimizePlacesByDurationMatrix(startPoint, stops, matrix, fixedSlots)
        }

        const { legs, path } = await buildWalkingRoute([startPoint, ...ordered], signal)
        const orderedPlaces = currentLocation ? ordered : [startPoint, ...ordered]
        const route = orderedPlaces.map((place, index) => {
          const leg = legs[currentLocation ? index : index - 1]

          return {
            ...place,
            segmentDistance: leg?.distance ?? 0,
            segmentMinutes: (leg?.duration ?? 0) / 60,
          }
        })
        const summary = {
          totalDistance: legs.reduce((sum, leg) => sum + leg.distance, 0),
          totalMinutes: legs.reduce((sum, leg) => sum + leg.duration / 60, 0),
        }

        if (!signal.aborted) {
          setResult({
            places,
            currentLocation,
            fixedPositions,
            keepOrder,
            route,
            path,
            summary,
            error: '',
          })
        }
      } catch (error) {
        if (!signal.aborted) {
          setResult({
            places,
            currentLocation,
            fixedPositions,
            keepOrder,
            route: null,
            error: error instanceof RouteError ? error.message : FALLBACK_ERROR,
          })
        }
      }
    }

    optimize()

    return () => {
      controller.abort()
    }
  }, [currentLocation, fixedPositions, keepOrder, needsRoute, places])

  // 계산 전이거나 실패했으면 담은 장소 전체를 그대로 보여준다
  const fallback = useMemo(
    () => ({
      route: needsRoute
        ? places
        : places.map((place) => ({ ...place, segmentDistance: 0, segmentMinutes: 0 })),
      path: [],
      summary: needsRoute
        ? { totalDistance: null, totalMinutes: null }
        : { totalDistance: 0, totalMinutes: 0 },
    }),
    [needsRoute, places],
  )
  const current = needsRoute && isCurrent ? result : null
  const shown = current?.route ? current : fallback

  return {
    optimizationError: current?.error ?? '',
    optimizationLoading: needsRoute && !isCurrent,
    optimizedRoute: shown.route,
    routePath: shown.path,
    routeSummary: shown.summary,
  }
}
