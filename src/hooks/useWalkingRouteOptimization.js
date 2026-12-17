import { useEffect, useMemo, useState } from 'react'
import {
  RouteError,
  buildWalkingRoute,
  buildWalkingTimeMatrix,
  optimizePlacesByDurationMatrix,
} from '../utils/walkingRoute'

const FALLBACK_ERROR = '도보 경로 계산에 실패했습니다. 잠시 후 다시 시도해주세요.'

export function useWalkingRouteOptimization({ currentLocation, places }) {
  // 어떤 입력으로 계산한 결과인지 함께 저장해, 이전 결과가 화면에 남지 않게 한다
  const [result, setResult] = useState(null)
  const needsRoute = places.length > 1 || (places.length === 1 && Boolean(currentLocation))
  const isCurrent = result?.places === places && result?.currentLocation === currentLocation

  useEffect(() => {
    if (!needsRoute) {
      return
    }

    const controller = new AbortController()
    const { signal } = controller

    async function optimize() {
      try {
        const startPoint = currentLocation ?? places[0]
        const candidates = currentLocation ? places : places.slice(1)
        const durationMatrix = await buildWalkingTimeMatrix([startPoint, ...candidates], signal)
        const optimized = optimizePlacesByDurationMatrix(startPoint, candidates, durationMatrix)
        const { legs, path } = await buildWalkingRoute([startPoint, ...optimized], signal)
        const orderedPlaces = currentLocation ? optimized : [startPoint, ...optimized]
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
          setResult({ places, currentLocation, route, path, summary, error: '' })
        }
      } catch (error) {
        if (!signal.aborted) {
          setResult({
            places,
            currentLocation,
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
  }, [currentLocation, needsRoute, places])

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
