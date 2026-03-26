import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { DEFAULT_CENTER, KAKAO_MAP_KEY } from '../constants/map'
import { escapeHtml, loadKakaoMapScript } from '../utils/kakaoMap'

function createPinSvg(label, background) {
  const safeLabel = String(label).slice(0, 2)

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
    <div style="padding:6px 10px;border-radius:999px;background:#ffffff;border:2px solid rgba(188,68,28,.24);box-shadow:0 10px 20px rgba(115,77,42,.18);white-space:nowrap;transform:translateY(-10px);">
      <strong style="font-size:12px;color:#26170f;">${escapeHtml(name)}</strong>
    </div>
  `
}

export function useKakaoMap({
  currentLocation,
  onMapPlaceAdd,
  placeCount,
  places,
  routePath,
  routePlaces,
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
  const visiblePlaces = useMemo(
    () => (routePlaces.length ? routePlaces : places),
    [places, routePlaces],
  )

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
          level: 4,
        })

        mapRef.current = map
        initializedRef.current = true
        setMapReady(true)
        setMapError('')

        kakao.maps.event.addListener(map, 'click', (mouseEvent) => {
          const latLng = mouseEvent.latLng

          handleMapPlaceAdd({
            id: crypto.randomUUID(),
            name: `직접 추가한 장소 ${placesCountRef.current + 1}`,
            lat: latLng.getLat(),
            lng: latLng.getLng(),
            source: 'manual',
          })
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
  }, [currentOrigin, handleMapPlaceAdd, currentLocation])

  useEffect(() => {
    const map = mapRef.current
    const kakao = window.kakao

    if (!map || !kakao?.maps || !currentLocation || visiblePlaces.length) {
      return
    }

    map.setCenter(new kakao.maps.LatLng(currentLocation.lat, currentLocation.lng))
  }, [currentLocation, visiblePlaces.length])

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
      bounds.extend(currentPosition)
    }

    visiblePlaces.forEach((place, index) => {
      const position = new kakao.maps.LatLng(place.lat, place.lng)
      const marker = new kakao.maps.Marker({
        map,
        position,
        image: createMarkerImage(kakao, index + 1, '#bc441c'),
        title: `${index + 1}. ${place.name}`,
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
    } else if (currentLocation) {
      linePath.push(new kakao.maps.LatLng(currentLocation.lat, currentLocation.lng))
      visiblePlaces.forEach((place) => {
        linePath.push(new kakao.maps.LatLng(place.lat, place.lng))
      })
    } else {
      visiblePlaces.forEach((place) => {
        linePath.push(new kakao.maps.LatLng(place.lat, place.lng))
      })
    }

    if (linePath.length >= 2) {
      routeLineRef.current = new kakao.maps.Polyline({
        map,
        path: linePath,
        strokeWeight: 5,
        strokeColor: '#d34a24',
        strokeOpacity: 0.85,
        strokeStyle: 'solid',
        zIndex: 500,
      })
    }

    if (!bounds.isEmpty()) {
      map.setBounds(bounds, 80, 80, 80, 80)
    }
  }, [currentLocation, routePath, visiblePlaces])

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

  async function searchPlaces(keyword) {
    if (!keyword.trim()) {
      return []
    }

    if (!window.kakao?.maps?.services || !mapRef.current) {
      setMapError('지도가 아직 준비되지 않았습니다.')
      return []
    }

    setSearching(true)
    setMapError('')

    const results = await new Promise((resolve) => {
      const placesService = new window.kakao.maps.services.Places()

      placesService.keywordSearch(keyword, (data, status) => {
        if (status !== window.kakao.maps.services.Status.OK) {
          setMapError('검색 결과를 찾지 못했습니다.')
          resolve([])
          return
        }

        resolve(
          data.slice(0, 8).map((item) => ({
            id: item.id,
            name: item.place_name,
            address: item.road_address_name || item.address_name,
            lat: Number(item.y),
            lng: Number(item.x),
            source: 'search',
          })),
        )
      })
    })

    setSearching(false)
    return results
  }

  function moveToCurrentLocation() {
    if (!currentLocation || !mapRef.current || !window.kakao?.maps) {
      return
    }

    mapRef.current.panTo(new window.kakao.maps.LatLng(currentLocation.lat, currentLocation.lng))
  }

  return {
    currentOrigin,
    mapElementRef,
    mapError,
    mapReady,
    moveToCurrentLocation,
    searchPlaces,
    searching,
  }
}
