import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { DEFAULT_CENTER, DEFAULT_LEVEL, KAKAO_MAP_KEY, NEARBY_LEVEL } from '../constants/map'
import { escapeHtml, loadKakaoMapScript } from '../utils/kakaoMap'

const DOUBLE_CLICK_MS = 300

function createPinSvg(label, background) {
  const safeLabel = String(label).slice(0, 3)

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="44" height="56" viewBox="0 0 44 56">
      <path d="M22 54c8-12.2 16-21.3 16-31C38 11.4 30.6 4 22 4S6 11.4 6 23c0 9.7 8 18.8 16 31Z" fill="${background}" />
      <circle cx="22" cy="22" r="12" fill="#fff" />
      <text x="22" y="27" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="${background}">${safeLabel}</text>
    </svg>
  `.trim()
}

function createMarkerImage(kakao, label, background) {
  const svg = createPinSvg(label, background)
  const encoded = `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`

  return new kakao.maps.MarkerImage(encoded, new kakao.maps.Size(44, 56), {
    offset: new kakao.maps.Point(22, 56),
  })
}

function createLabelOverlayContent(name) {
  return `
    <div style="padding:6px 10px;border-radius:999px;background:#2b1f20;white-space:nowrap;transform:translateY(-38px);">
      <strong style="font-size:12px;color:#f6ebcc;">${escapeHtml(name)}</strong>
    </div>
  `
}

export function useKakaoMap({
  currentLocation,
  getFitPadding,
  onMapPlaceAdd,
  placeCount,
  routeOrigin,
  routePath,
  routePlaces: visiblePlaces,
  visitedPlaces,
}) {
  const mapElementRef = useRef(null)
  const mapRef = useRef(null)
  const markersRef = useRef([])
  const labelOverlaysRef = useRef([])
  const routeLineRef = useRef(null)
  const currentMarkerRef = useRef(null)
  const placesCountRef = useRef(0)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState('')
  const [searching, setSearching] = useState(false)
  const initializedRef = useRef(false)
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173'
  const handleMapPlaceAdd = useEffectEvent(onMapPlaceAdd)
  // 지도 위에 떠 있는 검색창과 코스 시트에 가리지 않게 경로를 맞춘다
  const readFitPadding = useEffectEvent(getFitPadding)

  useEffect(() => {
    placesCountRef.current = placeCount
  }, [placeCount])

  useEffect(() => {
    let cancelled = false

    loadKakaoMapScript(KAKAO_MAP_KEY)
      .then((kakao) => {
        if (cancelled || !mapElementRef.current || initializedRef.current) {
          return
        }

        const initialCenter = currentLocation ?? DEFAULT_CENTER
        const map = new kakao.maps.Map(mapElementRef.current, {
          center: new kakao.maps.LatLng(initialCenter.lat, initialCenter.lng),
          level: currentLocation ? NEARBY_LEVEL : DEFAULT_LEVEL,
        })

        mapRef.current = map
        initializedRef.current = true
        setMapReady(true)
        setMapError('')

        // 더블클릭은 지도 확대이므로, 잠시 기다려 한 번만 눌렀을 때 장소를 추가한다
        let clickTimer = null

        kakao.maps.event.addListener(map, 'click', (mouseEvent) => {
          if (clickTimer) {
            clearTimeout(clickTimer)
            clickTimer = null
            return
          }

          const latLng = mouseEvent.latLng

          clickTimer = setTimeout(() => {
            clickTimer = null
            handleMapPlaceAdd({
              name: `직접 추가한 장소 ${placesCountRef.current + 1}`,
              lat: latLng.getLat(),
              lng: latLng.getLng(),
              source: 'manual',
            })
          }, DOUBLE_CLICK_MS)
        })
      })
      .catch((error) => {
        if (cancelled) {
          return
        }

        if (error.message === 'missing-app-key') {
          setMapError('카카오맵 JavaScript 키가 `.env`에 없습니다.')
          return
        }

        setMapError(
          `카카오맵 스크립트를 불러오지 못했습니다. 카카오 디벨로퍼스 Web 플랫폼에 현재 주소(${currentOrigin})가 등록되어 있고 Kakao Map 사용 설정이 켜져 있는지 확인해주세요.`,
        )
      })

    return () => {
      cancelled = true
    }
  }, [currentOrigin, currentLocation])

  useEffect(() => {
    const map = mapRef.current
    const kakao = window.kakao

    if (!map || !kakao?.maps || !currentLocation || visiblePlaces.length) {
      return
    }

    map.setCenter(new kakao.maps.LatLng(currentLocation.lat, currentLocation.lng))
  }, [currentLocation, mapReady, visiblePlaces.length])

  useEffect(() => {
    const map = mapRef.current
    const kakao = window.kakao

    if (!map || !kakao?.maps) {
      return
    }

    markersRef.current.forEach((marker) => marker.setMap(null))
    markersRef.current = []
    labelOverlaysRef.current.forEach((overlay) => overlay.setMap(null))
    labelOverlaysRef.current = []

    if (routeLineRef.current) {
      routeLineRef.current.setMap(null)
      routeLineRef.current = null
    }

    if (currentMarkerRef.current) {
      currentMarkerRef.current.setMap(null)
      currentMarkerRef.current = null
    }

    const bounds = new kakao.maps.LatLngBounds()
    const linePath = []

    if (currentLocation) {
      const currentPosition = new kakao.maps.LatLng(currentLocation.lat, currentLocation.lng)
      const currentMarker = new kakao.maps.Marker({
        map,
        position: currentPosition,
        image: createMarkerImage(kakao, '현', '#1f6feb'),
        zIndex: 1000,
      })

      currentMarkerRef.current = currentMarker

      // 출발지가 아니면 멀리 있는 현재 위치 때문에 지도가 축소되지 않게 한다
      if (
        routeOrigin === currentLocation ||
        (!routeOrigin && !visiblePlaces.length && !visitedPlaces.length)
      ) {
        bounds.extend(currentPosition)
      }
    }

    if (routeOrigin && routeOrigin !== currentLocation && !visitedPlaces.includes(routeOrigin)) {
      const position = new kakao.maps.LatLng(routeOrigin.lat, routeOrigin.lng)

      markersRef.current.push(
        new kakao.maps.Marker({
          map,
          position,
          image: createMarkerImage(kakao, '출', '#2b1f20'),
          title: `출발지: ${routeOrigin.name}`,
          zIndex: 1900,
        }),
      )
      labelOverlaysRef.current.push(
        new kakao.maps.CustomOverlay({
          map,
          position,
          yAnchor: 1.7,
          zIndex: 2900,
          content: createLabelOverlayContent(routeOrigin.name),
        }),
      )
      bounds.extend(position)
    }

    visitedPlaces.forEach((place) => {
      const position = new kakao.maps.LatLng(place.lat, place.lng)

      markersRef.current.push(
        new kakao.maps.Marker({
          map,
          position,
          image: createMarkerImage(kakao, '✓', '#8a8178'),
          title: `방문 완료: ${place.name}`,
          zIndex: 1500,
        }),
      )

      // 남은 장소가 있으면 앞으로 갈 구간에 맞춰 지도를 보여준다
      if (place === routeOrigin || !visiblePlaces.length) {
        bounds.extend(position)
      }
    })

    visiblePlaces.forEach((place, index) => {
      const position = new kakao.maps.LatLng(place.lat, place.lng)
      // 목록과 같은 번호를 쓰도록 들른 곳 수만큼 더한다
      const number = visitedPlaces.length + index + 1
      const marker = new kakao.maps.Marker({
        map,
        position,
        image: createMarkerImage(kakao, number, '#b8391a'),
        title: `${number}. ${place.name}`,
        zIndex: 2000 + index,
      })

      const labelOverlay = new kakao.maps.CustomOverlay({
        map,
        position,
        yAnchor: 1.7,
        zIndex: 3000 + index,
        content: createLabelOverlayContent(place.name),
      })

      markersRef.current.push(marker)
      labelOverlaysRef.current.push(labelOverlay)
      bounds.extend(position)
    })

    if (routePath.length >= 2) {
      routePath.forEach((point) => {
        linePath.push(new kakao.maps.LatLng(point.lat, point.lng))
      })
    } else {
      if (routeOrigin) {
        linePath.push(new kakao.maps.LatLng(routeOrigin.lat, routeOrigin.lng))
      }

      visiblePlaces.forEach((place) => {
        linePath.push(new kakao.maps.LatLng(place.lat, place.lng))
      })
    }

    if (linePath.length >= 2) {
      routeLineRef.current = new kakao.maps.Polyline({
        map,
        path: linePath,
        strokeWeight: 5,
        strokeColor: '#b8391a',
        strokeOpacity: 0.85,
        strokeStyle: 'solid',
        zIndex: 500,
      })
    }

    if (!bounds.isEmpty()) {
      const { top, right, bottom, left } = readFitPadding()
      map.setBounds(bounds, top, right, bottom, left)
    }
  }, [currentLocation, mapReady, routeOrigin, routePath, visiblePlaces, visitedPlaces])

  useEffect(() => {
    const map = mapRef.current
    const kakao = window.kakao

    if (!map || !kakao?.maps) {
      return
    }

    function refreshMarkerVisibility() {
      markersRef.current.forEach((marker) => marker.setMap(map))
      labelOverlaysRef.current.forEach((overlay) => overlay.setMap(map))

      if (currentMarkerRef.current) {
        currentMarkerRef.current.setMap(map)
      }
    }

    kakao.maps.event.addListener(map, 'zoom_changed', refreshMarkerVisibility)
    kakao.maps.event.addListener(map, 'idle', refreshMarkerVisibility)

    return () => {
      kakao.maps.event.removeListener(map, 'zoom_changed', refreshMarkerVisibility)
      kakao.maps.event.removeListener(map, 'idle', refreshMarkerVisibility)
    }
  }, [mapReady])

  // 반응형 레이아웃에서 지도 영역 크기가 바뀌면 타일을 다시 맞추고 중심을 유지한다
  useEffect(() => {
    const map = mapRef.current
    const element = mapElementRef.current

    if (!map || !element) {
      return
    }

    const observer = new ResizeObserver(() => {
      const center = map.getCenter()
      map.relayout()
      map.setCenter(center)
    })
    observer.observe(element)

    return () => observer.disconnect()
  }, [mapReady])

  async function searchPlaces(keyword) {
    if (!window.kakao?.maps?.services || !mapRef.current) {
      return { results: [], error: '지도가 아직 준비되지 않았습니다.' }
    }

    setSearching(true)

    const response = await new Promise((resolve) => {
      const placesService = new window.kakao.maps.services.Places()

      placesService.keywordSearch(keyword, (data, status) => {
        const { Status } = window.kakao.maps.services

        if (status !== Status.OK) {
          resolve({
            results: [],
            error:
              status === Status.ZERO_RESULT
                ? '검색 결과가 없습니다. 다른 검색어를 입력해보세요.'
                : '검색에 실패했습니다. 잠시 후 다시 시도해주세요.',
          })
          return
        }

        resolve({
          error: '',
          results: data.slice(0, 8).map((item) => ({
            id: item.id,
            name: item.place_name,
            address: item.road_address_name || item.address_name,
            lat: Number(item.y),
            lng: Number(item.x),
            source: 'search',
          })),
        })
      })
    })

    setSearching(false)
    return response
  }

  function moveToCurrentLocation() {
    if (!currentLocation || !mapRef.current || !window.kakao?.maps) {
      return
    }

    mapRef.current.setLevel(Math.min(mapRef.current.getLevel(), NEARBY_LEVEL))
    mapRef.current.panTo(new window.kakao.maps.LatLng(currentLocation.lat, currentLocation.lng))
  }

  // 고른 장소를 가까이 보여 준다
  function focusPlace(place) {
    if (!mapRef.current || !window.kakao?.maps) {
      return
    }

    mapRef.current.setLevel(Math.min(mapRef.current.getLevel(), NEARBY_LEVEL - 1))
    mapRef.current.panTo(new window.kakao.maps.LatLng(place.lat, place.lng))
  }

  return {
    currentOrigin,
    focusPlace,
    mapElementRef,
    mapError,
    mapReady,
    moveToCurrentLocation,
    searchPlaces,
    searching,
  }
}
