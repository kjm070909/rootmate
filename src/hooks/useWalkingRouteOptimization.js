import { useEffect, useState } from 'react'
import {
  buildWalkingSegments,
  buildWalkingTimeMatrix,
  optimizePlacesByDurationMatrix,
} from '../utils/walkingRoute'

export function useWalkingRouteOptimization({ currentLocation, places }) {
  const [optimizedRoute, setOptimizedRoute] = useState([])
  const [routeSummary, setRouteSummary] = useState({ totalDistance: 0, totalMinutes: 0 })
  const [routePath, setRoutePath] = useState([])
  const [optimizationLoading, setOptimizationLoading] = useState(false)
  const [optimizationError, setOptimizationError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function optimize() {
      if (!places.length) {
        setOptimizedRoute([])
        setRouteSummary({ totalDistance: 0, totalMinutes: 0 })
        setRoutePath([])
        setOptimizationError('')
        setOptimizationLoading(false)
        return
      }

      if (places.length === 1 && !currentLocation) {
        setOptimizedRoute(places)
        setRouteSummary({ totalDistance: 0, totalMinutes: 0 })
        setRoutePath([])
        setOptimizationError('')
        setOptimizationLoading(false)
        return
      }

      setOptimizationLoading(true)
      setOptimizationError('')

      try {
        const startPoint = currentLocation ?? places[0]
        const candidates = currentLocation ? places : places.slice(1)
        const matrixPoints = [startPoint, ...candidates]
        const durationMatrix = await buildWalkingTimeMatrix(matrixPoints)
        const optimizedCandidates = optimizePlacesByDurationMatrix(startPoint, candidates, durationMatrix)
        const orderedPlaces = currentLocation ? optimizedCandidates : [places[0], ...optimizedCandidates]
        const segmentStart = currentLocation ?? orderedPlaces[0]
        const segmentPlaces = currentLocation ? orderedPlaces : orderedPlaces.slice(1)
        const segments = await buildWalkingSegments(segmentStart, segmentPlaces)

        if (cancelled) {
          return
        }

        const totalDistance = segments.reduce((sum, segment) => sum + segment.distance, 0)
        const totalMinutes = segments.reduce((sum, segment) => sum + segment.duration / 60, 0)
        const fullPath = segments.flatMap((segment, index) => {
          if (!segment.path.length) {
            return []
          }

          return index === 0 ? segment.path : segment.path.slice(1)
        })
        const decoratedRoute = orderedPlaces.map((place, index) => {
          const segment = currentLocation ? segments[index] : segments[index - 1]

          return {
            ...place,
            segmentDistance: segment?.distance ?? 0,
            segmentMinutes: (segment?.duration ?? 0) / 60,
          }
        })

        setOptimizedRoute(decoratedRoute)
        setRouteSummary({ totalDistance, totalMinutes })
        setRoutePath(fullPath)
      } catch (error) {
        if (cancelled) {
          return
        }

        setOptimizedRoute(currentLocation ? places : places.slice(0, 1))
        setRouteSummary({ totalDistance: 0, totalMinutes: 0 })
        setRoutePath([])
        setOptimizationError(
          error.message || '도보 경로 계산에 실패했습니다. 잠시 후 다시 시도해주세요.',
        )
      } finally {
        if (!cancelled) {
          setOptimizationLoading(false)
        }
      }
    }

    optimize()

    return () => {
      cancelled = true
    }
  }, [currentLocation, places])

  return {
    optimizationError,
    optimizationLoading,
    optimizedRoute,
    routePath,
    routeSummary,
  }
}
