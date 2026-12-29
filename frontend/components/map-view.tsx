"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Compass, Loader2, MapPin, Plus, Search, X } from "lucide-react"
import type { Place } from "@/lib/trip-data"
import { tripService, type PlaceSearchItem } from "@/lib/trip-service"
import { loadGoogleMapsScript } from "@/lib/google-maps-loader"
import { showToast } from "@/components/ui/system-alert"

let sessionMapLoadAuthorized = false

const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 }

// 배경 지도를 앱의 따뜻한 오프화이트(#F4F3EE) 무채색 톤으로 눌러 핀과 브랜드 경로선이 돋보이도록 구성
const WANDER_MAP_STYLES = [
  { elementType: "geometry", stylers: [{ color: "#F4F3EE" }] },
  { elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#8A8A85" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#F4F3EE" }] },
  { featureType: "poi", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: "#E6EDE3" }] },
  { featureType: "transit", stylers: [{ visibility: "off" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#E8E6DF" }] },
  { featureType: "road", elementType: "labels.text.fill", stylers: [{ color: "#A3A39C" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#DCE7E8" }] },
  { featureType: "administrative", elementType: "geometry.stroke", stylers: [{ color: "#D6D4CC" }] },
]

// 무채색 지도 위에서 선택 핀(채워진 에메랄드)과 비활성 핀(흰 바탕 + 에메랄드 테두리/숫자)이 한눈에 구분되도록 구성
function buildPinMarkerIcon(order: number, isActive: boolean) {
  const size = isActive ? 46 : 36
  const fill = isActive ? "%231A9E7A" : "%23FFFFFF"
  const stroke = isActive ? "%23FFFFFF" : "%231A9E7A"
  const strokeWidth = isActive ? "3" : "2.8"
  const textColor = isActive ? "%23FFFFFF" : "%23148466"
  const fontSize = isActive ? 16 : 13.5
  const r = isActive ? 17 : 14.5
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}' viewBox='0 0 44 44'>
    <defs>
      <filter id='s' x='-30%' y='-30%' width='160%' height='160%'>
        <feDropShadow dx='0' dy='2' stdDeviation='2.4' flood-color='%23000000' flood-opacity='0.24'/>
      </filter>
    </defs>
    <circle filter='url(%23s)' cx='22' cy='22' r='${r}' fill='${fill}' stroke='${stroke}' stroke-width='${strokeWidth}'/>
    <text x='22' y='22.5' dominant-baseline='central' text-anchor='middle' fill='${textColor}' font-family='sans-serif' font-size='${fontSize}' font-weight='900'>${order}</text>
  </svg>`
  return {
    url: `data:image/svg+xml;charset=UTF-8,${svg.replace(/\s+/g, " ").trim()}`,
    size,
  }
}

// 클러스터 배지: 일반 원형 순번 핀과 확실히 구분되도록 둥근 알약(Pill) + 밀크 말차 크림 톤 + "N곳" 표기
function buildClusterMarkerIcon(count: number, hasActive: boolean) {
  const width = 58
  const height = 34
  const bg = hasActive ? "%23E6F4EC" : "%23F4F9F6"
  const border = hasActive ? "%23148466" : "%2368B89A"
  const text = "%23146C53"
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 58 34'>
    <defs>
      <filter id='c' x='-20%' y='-20%' width='140%' height='160%'>
        <feDropShadow dx='0' dy='2' stdDeviation='2' flood-color='%23000000' flood-opacity='0.2'/>
      </filter>
    </defs>
    <rect filter='url(%23c)' x='3' y='3' width='52' height='28' rx='14' fill='${bg}' stroke='${border}' stroke-width='2.2'/>
    <text x='29' y='17.5' dominant-baseline='central' text-anchor='middle' fill='${text}' font-family='sans-serif' font-size='12' font-weight='900'>${count}곳</text>
  </svg>`
  return {
    url: `data:image/svg+xml;charset=UTF-8,${svg.replace(/\s+/g, " ").trim()}`,
    width,
    height,
  }
}

function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = 256 * Math.pow(2, zoom)
  const sinLat = Math.sin((lat * Math.PI) / 180)
  const clampedSin = Math.max(-0.9999, Math.min(0.9999, sinLat))
  const x = ((lng + 180) / 360) * scale
  const y = (0.5 - Math.log((1 + clampedSin) / (1 - clampedSin)) / (4 * Math.PI)) * scale
  return { x, y }
}

function pixelDistanceBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
  zoom: number
): number {
  const p1 = latLngToWorldPixel(a.lat, a.lng, zoom)
  const p2 = latLngToWorldPixel(b.lat, b.lng, zoom)
  return Math.hypot(p1.x - p2.x, p1.y - p2.y)
}

function buildPreviewPinIcon() {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40' viewBox='0 0 44 44'>
    <defs>
      <filter id='p' x='-30%' y='-30%' width='160%' height='160%'>
        <feDropShadow dx='0' dy='2' stdDeviation='2.4' flood-color='%23000000' flood-opacity='0.26'/>
      </filter>
    </defs>
    <circle filter='url(%23p)' cx='22' cy='22' r='15' fill='%23F59E0B' stroke='%23FFFFFF' stroke-width='3'/>
    <circle cx='22' cy='22' r='5' fill='%23FFFFFF'/>
  </svg>`
  return `data:image/svg+xml;charset=UTF-8,${svg.replace(/\s+/g, " ").trim()}`
}

function parseTimeToMinutes(raw?: string): number | null {
  if (!raw) return null
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null
  return hh * 60 + mm
}

function getLocalDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

// 현재 날짜·시각 기준으로 진행 중인 구간 인덱스(i -> i+1) 계산 (해당 없으면 -1)
function findActiveSegmentIndex(
  orderedPlaces: Place[],
  dayDate: string | undefined,
  now: Date
): number {
  if (!dayDate || orderedPlaces.length < 2) return -1
  if (dayDate.trim() !== getLocalDateKey(now)) return -1

  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  for (let i = 0; i < orderedPlaces.length - 1; i++) {
    const startMin = parseTimeToMinutes(orderedPlaces[i].time)
    const endMin = parseTimeToMinutes(orderedPlaces[i + 1].time)
    if (startMin !== null && endMin !== null && nowMinutes >= startMin && nowMinutes < endMin) {
      return i
    }
  }
  return -1
}

export function MapView({
  places,
  activeId,
  onSelect,
  destination,
  activeDay = 1,
  dayDate,
  readOnly = false,
  onOpenAddModalWithPlace,
  fitBoundsPadding,
  panToActiveOnChange = false,
}: {
  places: Place[]
  activeId: string | null
  onSelect: (id: string) => void
  destination?: string
  activeDay?: number
  dayDate?: string
  readOnly?: boolean
  onOpenAddModalWithPlace?: (place: PlaceSearchItem) => void
  fitBoundsPadding?: { top: number; right: number; bottom: number; left: number }
  panToActiveOnChange?: boolean
}) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || ""
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])
  const polylinesRef = useRef<any[]>([])
  const previewMarkerRef = useRef<any>(null)
  const onSelectRef = useRef(onSelect)

  useEffect(() => {
    onSelectRef.current = onSelect
  }, [onSelect])

  const [mapMode, setMapMode] = useState<"loading" | "google" | "fallback">(
    apiKey ? "loading" : "fallback"
  )
  const [fallbackReason, setFallbackReason] = useState<string | null>(null)
  const [mapZoom, setMapZoom] = useState<number>(14)
  const [now, setNow] = useState<Date>(() => new Date())

  // 1분마다 현재 시각을 갱신해 진행 중인 일정 구간 점선 강조를 자동 반영
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  // 지도 상단 장소 검색 상태
  const [searchQuery, setSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<PlaceSearchItem[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const [previewPlace, setPreviewPlace] = useState<PlaceSearchItem | null>(null)

  const geoPlaces = useMemo(
    () =>
      places.filter(
        (p) =>
          typeof p.latitude === "number" &&
          !Number.isNaN(p.latitude) &&
          typeof p.longitude === "number" &&
          !Number.isNaN(p.longitude)
      ),
    [places]
  )

  const activeGeoSegmentIndex = useMemo(
    () => findActiveSegmentIndex(geoPlaces, dayDate, now),
    [geoPlaces, dayDate, now]
  )

  const activeFallbackSegmentIndex = useMemo(
    () => findActiveSegmentIndex(places, dayDate, now),
    [places, dayDate, now]
  )

  // 1. Google Maps SDK 초기화 (Redis 일일 지도 로드 쿼터 확인 후 로드)
  useEffect(() => {
    if (!apiKey) {
      setMapMode("fallback")
      return
    }

    let cancelled = false

    async function initGoogleMap() {
      try {
        if (!sessionMapLoadAuthorized && !readOnly) {
          await tripService.authorizeMapLoad()
          sessionMapLoadAuthorized = true
        }
        const gmaps = await loadGoogleMapsScript(apiKey)
        if (cancelled || !mapContainerRef.current) return

        const initialCenter =
          geoPlaces.length > 0
            ? { lat: geoPlaces[0].latitude as number, lng: geoPlaces[0].longitude as number }
            : DEFAULT_CENTER

        const mapInstance = new gmaps.Map(mapContainerRef.current, {
          center: initialCenter,
          zoom: 14,
          disableDefaultUI: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          styles: WANDER_MAP_STYLES,
        })
        mapInstance.addListener("zoom_changed", () => {
          const z = mapInstance.getZoom()
          if (typeof z === "number") {
            setMapZoom(z)
          }
        })
        mapInstanceRef.current = mapInstance
        setMapZoom(14)
        setMapMode("google")
      } catch (err: any) {
        if (cancelled) return
        const status = err?.response?.status
        if (status === 429) {
          const msg =
            err?.response?.data?.message || "오늘 지도 일일 한도에 도달해 기본 지도로 표시합니다."
          setFallbackReason(msg)
          showToast(msg, "warning")
        }
        setMapMode("fallback")
      }
    }

    initGoogleMap()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey, readOnly])

  const lastFitKeyRef = useRef<string>("")
  // 저사양 PC에서도 부담 없는 1회성(180ms) 클러스터 합침/갈라짐 위치 보간을 위한 이전 표시 좌표 캐시
  const prevRenderedPosRef = useRef<Map<string, { lat: number; lng: number }>>(new Map())

  // 2. 원형 핀 마커(축소 시 겹침 자동 클러스터링 + 180ms 초경량 보간) + 구간별 점선 동선
  useEffect(() => {
    if (mapMode !== "google" || !mapInstanceRef.current) return
    const gmaps = (window as any).google?.maps
    if (!gmaps) return

    markersRef.current.forEach((m) => m.setMap(null))
    markersRef.current = []
    polylinesRef.current.forEach((line) => line.setMap(null))
    polylinesRef.current = []

    const map = mapInstanceRef.current
    const bounds = new gmaps.LatLngBounds()
    const path: { lat: number; lng: number }[] = []

    geoPlaces.forEach((p) => {
      const pos = { lat: p.latitude as number, lng: p.longitude as number }
      path.push(pos)
      bounds.extend(pos)
    })

    // 2-1. 가장 가까운 쌍부터 계층적으로 병합 (최대 상한선 MAX_CLUSTER_SIZE 적용)
    type PinCluster = {
      items: { place: Place; idx: number; pos: { lat: number; lng: number } }[]
      center: { lat: number; lng: number }
    }
    const MAX_CLUSTER_SIZE = 10
    const PIN_MERGE_PX = 40
    const PILL_MERGE_PX = 52

    const clusters: PinCluster[] = geoPlaces.map((p, idx) => ({
      items: [{ place: p, idx, pos: path[idx] }],
      center: path[idx],
    }))

    while (clusters.length > 1) {
      let bestI = -1
      let bestJ = -1
      let bestDist = Infinity

      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          const combinedSize = clusters[i].items.length + clusters[j].items.length
          if (combinedSize > MAX_CLUSTER_SIZE) continue
          const threshold =
            clusters[i].items.length > 1 || clusters[j].items.length > 1
              ? PILL_MERGE_PX
              : PIN_MERGE_PX
          const d = pixelDistanceBetween(clusters[i].center, clusters[j].center, mapZoom)
          if (d < threshold && d < bestDist) {
            bestDist = d
            bestI = i
            bestJ = j
          }
        }
      }

      if (bestI < 0 || bestJ < 0) break

      const mergedItems = [...clusters[bestI].items, ...clusters[bestJ].items]
      const n = mergedItems.length
      clusters[bestI] = {
        items: mergedItems,
        center: {
          lat: mergedItems.reduce((s, it) => s + it.pos.lat, 0) / n,
          lng: mergedItems.reduce((s, it) => s + it.pos.lng, 0) / n,
        },
      }
      clusters.splice(bestJ, 1)
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches

    const prevPositions = prevRenderedPosRef.current
    const nextPositions = new Map<string, { lat: number; lng: number }>()
    const transitions: {
      marker: any
      from: { lat: number; lng: number }
      to: { lat: number; lng: number }
      fromOpacity: number
      toOpacity: number
      removeOnEnd?: boolean
    }[] = []
    const tempGhostMarkers: any[] = []

    clusters.forEach((cluster) => {
      if (cluster.items.length === 1) {
        const { place: p, idx, pos } = cluster.items[0]
        const isActive = activeId === p.id
        const displayOrder = p.order || idx + 1
        const pin = buildPinMarkerIcon(displayOrder, isActive)

        const prevPos = prevPositions.get(p.id)
        const shouldAnimate =
          !prefersReducedMotion &&
          Boolean(prevPos) &&
          (Math.abs(prevPos!.lat - pos.lat) > 0.00001 || Math.abs(prevPos!.lng - pos.lng) > 0.00001)

        const marker = new gmaps.Marker({
          map,
          position: shouldAnimate ? prevPos : pos,
          opacity: shouldAnimate ? 0.25 : 1,
          title: `${displayOrder}. ${p.name}`,
          zIndex: isActive ? 100 : 10 + idx,
          icon: {
            url: pin.url,
            scaledSize: new gmaps.Size(pin.size, pin.size),
            anchor: new gmaps.Point(pin.size / 2, pin.size / 2),
          },
        })
        marker.addListener("click", () => onSelectRef.current(p.id))
        markersRef.current.push(marker)

        if (shouldAnimate && prevPos) {
          transitions.push({
            marker,
            from: prevPos,
            to: pos,
            fromOpacity: 0.25,
            toOpacity: 1,
          })
        }
        nextPositions.set(p.id, pos)
      } else {
        const hasActive = cluster.items.some((it) => it.place.id === activeId)
        const iconSpec = buildClusterMarkerIcon(cluster.items.length, hasActive)
        const namesTooltip = cluster.items
          .map((it) => `${it.place.order || it.idx + 1}. ${it.place.name}`)
          .join(", ")

        // 이전 프레임에서 개별 위치에 있던 핀들이 클러스터 중심으로 부드럽게 모여들며 페이드아웃
        let hadSpreadMembers = false
        if (!prefersReducedMotion) {
          cluster.items.forEach((it) => {
            const prevPos = prevPositions.get(it.place.id)
            if (
              prevPos &&
              (Math.abs(prevPos.lat - cluster.center.lat) > 0.00001 ||
                Math.abs(prevPos.lng - cluster.center.lng) > 0.00001)
            ) {
              hadSpreadMembers = true
              const pin = buildPinMarkerIcon(it.place.order || it.idx + 1, activeId === it.place.id)
              const ghost = new gmaps.Marker({
                map,
                position: prevPos,
                opacity: 0.9,
                clickable: false,
                zIndex: 40,
                icon: {
                  url: pin.url,
                  scaledSize: new gmaps.Size(pin.size, pin.size),
                  anchor: new gmaps.Point(pin.size / 2, pin.size / 2),
                },
              })
              tempGhostMarkers.push(ghost)
              transitions.push({
                marker: ghost,
                from: prevPos,
                to: cluster.center,
                fromOpacity: 0.9,
                toOpacity: 0,
                removeOnEnd: true,
              })
            }
          })
        }

        const clusterMarker = new gmaps.Marker({
          map,
          position: cluster.center,
          opacity: hadSpreadMembers ? 0.15 : 1,
          title: `${namesTooltip} (클릭하여 확대)`,
          zIndex: hasActive ? 120 : 50,
          icon: {
            url: iconSpec.url,
            scaledSize: new gmaps.Size(iconSpec.width, iconSpec.height),
            anchor: new gmaps.Point(iconSpec.width / 2, iconSpec.height / 2),
          },
        })
        clusterMarker.addListener("click", () => {
          const cBounds = new gmaps.LatLngBounds()
          cluster.items.forEach((it) => cBounds.extend(it.pos))
          const ne = cBounds.getNorthEast()
          const sw = cBounds.getSouthWest()
          if (ne && sw && Math.abs(ne.lat() - sw.lat()) < 0.0002 && Math.abs(ne.lng() - sw.lng()) < 0.0002) {
            map.panTo(cluster.center)
            map.setZoom(Math.min(18, (map.getZoom() || 14) + 2))
          } else {
            map.fitBounds(cBounds, {
              top: fitBoundsPadding?.top ?? 96,
              right: fitBoundsPadding?.right ?? 72,
              bottom: fitBoundsPadding?.bottom ?? 72,
              left: fitBoundsPadding?.left ?? 72,
            })
          }
        })
        markersRef.current.push(clusterMarker)

        if (hadSpreadMembers) {
          transitions.push({
            marker: clusterMarker,
            from: cluster.center,
            to: cluster.center,
            fromOpacity: 0.15,
            toOpacity: 1,
          })
        }
        cluster.items.forEach((it) => nextPositions.set(it.place.id, cluster.center))
      }
    })

    prevRenderedPosRef.current = nextPositions

    let rafId: number | null = null
    if (transitions.length > 0) {
      const durationMs = 220
      const startTime = performance.now()
      const step = (nowTs: number) => {
        const rawT = Math.min(1, (nowTs - startTime) / durationMs)
        const eased = 1 - Math.pow(1 - rawT, 3) // easeOutCubic
        for (const tr of transitions) {
          if (tr.from !== tr.to) {
            tr.marker.setPosition({
              lat: tr.from.lat + (tr.to.lat - tr.from.lat) * eased,
              lng: tr.from.lng + (tr.to.lng - tr.from.lng) * eased,
            })
          }
          tr.marker.setOpacity(tr.fromOpacity + (tr.toOpacity - tr.fromOpacity) * eased)
        }
        if (rawT < 1) {
          rafId = window.requestAnimationFrame(step)
        } else {
          for (const tr of transitions) {
            if (tr.removeOnEnd) {
              tr.marker.setMap(null)
            }
          }
          rafId = null
        }
      }
      rafId = window.requestAnimationFrame(step)
    }

    // 2-2. 점선 동선: 두 핀 간 화면 거리가 56px 이상으로 충분히 보일 때만 자연스럽게 표시
    let activeDashLine: any = null
    const MIN_DASH_VISIBLE_PX = 56

    for (let i = 0; i < path.length - 1; i++) {
      const distPx = pixelDistanceBetween(path[i], path[i + 1], mapZoom)
      if (distPx < MIN_DASH_VISIBLE_PX) {
        continue
      }

      const segPath = [path[i], path[i + 1]]
      const isLiveSegment = i === activeGeoSegmentIndex

      if (isLiveSegment) {
        const glowLine = new gmaps.Polyline({
          map,
          path: segPath,
          geodesic: false,
          strokeColor: "#1A9E7A",
          strokeOpacity: 0.2,
          strokeWeight: 9,
          zIndex: 2,
        })
        const dashLine = new gmaps.Polyline({
          map,
          path: segPath,
          geodesic: false,
          strokeOpacity: 0,
          zIndex: 3,
          icons: [
            {
              icon: {
                path: "M 0,-1.4 0,1.4",
                strokeColor: "#0F7659",
                strokeOpacity: 1,
                strokeWeight: 4,
                scale: 3.2,
              },
              offset: "0px",
              repeat: "16px",
            },
          ],
        })
        activeDashLine = dashLine
        polylinesRef.current.push(glowLine, dashLine)
      } else {
        const dashLine = new gmaps.Polyline({
          map,
          path: segPath,
          geodesic: false,
          strokeOpacity: 0,
          zIndex: 1,
          icons: [
            {
              icon: {
                path: "M 0,-1 0,1",
                strokeColor: "#1A9E7A",
                strokeOpacity: 0.55,
                strokeWeight: 2.8,
                scale: 2.4,
              },
              offset: "0px",
              repeat: "13px",
            },
          ],
        })
        polylinesRef.current.push(dashLine)
      }
    }

    let animTimer: number | null = null
    if (activeDashLine) {
      let offsetPx = 0
      animTimer = window.setInterval(() => {
        offsetPx = (offsetPx + 1) % 16
        const icons = activeDashLine.get("icons")
        if (icons && icons[0]) {
          icons[0].offset = `${offsetPx}px`
          activeDashLine.set("icons", icons)
        }
      }, 75)
    }

    // 장소 목록 또는 모바일 시트 패딩이 바뀔 때 자동 fitBounds (보이는 영역 가운데 정렬)
    const padTop = fitBoundsPadding?.top ?? 96
    const padRight = fitBoundsPadding?.right ?? 56
    const padBottom = fitBoundsPadding?.bottom ?? 56
    const padLeft = fitBoundsPadding?.left ?? 56
    const fitKey = `${geoPlaces.map((p) => `${p.id}:${p.latitude},${p.longitude}`).join("|")}@@${padTop},${padRight},${padBottom},${padLeft}`
    if (fitKey !== lastFitKeyRef.current && !previewPlace) {
      lastFitKeyRef.current = fitKey
      if (path.length === 1) {
        map.setCenter(path[0])
        map.setZoom(15)
        if (padBottom > padTop) {
          map.panBy(0, Math.round((padBottom - padTop) / 2))
        }
      } else if (path.length >= 2) {
        map.fitBounds(bounds, {
          top: padTop,
          right: padRight,
          bottom: padBottom,
          left: padLeft,
        })
      }
    }

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
      tempGhostMarkers.forEach((g) => g.setMap(null))
      if (animTimer !== null) {
        window.clearInterval(animTimer)
      }
    }
  }, [mapMode, geoPlaces, activeId, previewPlace, activeGeoSegmentIndex, mapZoom, fitBoundsPadding])

  // 모바일 접힘 카드 스와이프 시 선택된 핀으로 지도 부드럽게 이동
  const lastPannedActiveIdRef = useRef<string | null>(null)
  useEffect(() => {
    if (!panToActiveOnChange || mapMode !== "google" || !mapInstanceRef.current || !activeId) {
      return
    }
    if (lastPannedActiveIdRef.current === activeId) return
    lastPannedActiveIdRef.current = activeId
    const target = geoPlaces.find((p) => p.id === activeId)
    if (!target || typeof target.latitude !== "number" || typeof target.longitude !== "number") {
      return
    }
    const map = mapInstanceRef.current
    map.panTo({ lat: target.latitude, lng: target.longitude })
    const padTop = fitBoundsPadding?.top ?? 96
    const padBottom = fitBoundsPadding?.bottom ?? 56
    if (padBottom > padTop) {
      map.panBy(0, Math.round((padBottom - padTop) / 2))
    }
  }, [panToActiveOnChange, mapMode, activeId, geoPlaces, fitBoundsPadding])

  // 3. 검색 미리보기 핀 표시
  useEffect(() => {
    if (mapMode !== "google" || !mapInstanceRef.current) return
    const gmaps = (window as any).google?.maps
    if (!gmaps) return

    if (previewMarkerRef.current) {
      previewMarkerRef.current.setMap(null)
      previewMarkerRef.current = null
    }

    if (
      previewPlace &&
      typeof previewPlace.latitude === "number" &&
      typeof previewPlace.longitude === "number"
    ) {
      const pos = { lat: previewPlace.latitude, lng: previewPlace.longitude }
      previewMarkerRef.current = new gmaps.Marker({
        map: mapInstanceRef.current,
        position: pos,
        title: previewPlace.name,
        zIndex: 200,
        icon: {
          url: buildPreviewPinIcon(),
          scaledSize: new gmaps.Size(40, 40),
          anchor: new gmaps.Point(20, 20),
        },
      })
      mapInstanceRef.current.panTo(pos)
      mapInstanceRef.current.setZoom(15)
    }
  }, [mapMode, previewPlace])

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = searchQuery.trim()
    if (trimmed.length < 2) {
      showToast("검색어를 2글자 이상 입력해 주세요.", "warning")
      return
    }
    setIsSearching(true)
    setShowDropdown(true)
    try {
      const res = await tripService.searchPlaces(trimmed, destination)
      if (!res.configured) {
        setSearchResults([])
        showToast("백엔드 Google Places API 키가 아직 설정되지 않았습니다.", "warning")
        return
      }
      setSearchResults(res.results || [])
      if ((res.results || []).length === 0) {
        showToast("검색 결과가 없습니다. 다른 키워드로 시도해 주세요.", "info")
      }
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        "장소 검색에 실패했습니다."
      showToast(msg, err?.response?.status === 429 ? "warning" : "error")
      setSearchResults([])
    } finally {
      setIsSearching(false)
    }
  }

  function handleOpenAddModalForPreview() {
    if (!previewPlace || !onOpenAddModalWithPlace) return
    onOpenAddModalWithPlace(previewPlace)
    setPreviewPlace(null)
    setShowDropdown(false)
  }

  const points = places.map((p) => `${p.x},${p.y}`).join(" ")

  return (
    <section
      aria-label="동선 지도"
      className="relative isolate h-full w-full overflow-hidden bg-map select-none"
    >
      {/* 실제 Google Maps 캔버스 */}
      <div
        ref={mapContainerRef}
        className={`absolute inset-0 h-full w-full ${
          mapMode === "google" ? "block" : "hidden"
        }`}
      />

      {/* 지도 로딩 중: 무채색 지도(#F4F3EE) 톤에 맞춘 스켈레톤 */}
      {mapMode === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#F4F3EE]">
          <div
            aria-hidden
            className="absolute inset-0 opacity-60"
            style={{
              backgroundImage:
                "linear-gradient(90deg, transparent calc(50% - 2px), #FFFFFF calc(50% - 2px), #FFFFFF calc(50% + 2px), transparent calc(50% + 2px)), linear-gradient(0deg, transparent calc(50% - 2px), #FFFFFF calc(50% - 2px), #FFFFFF calc(50% + 2px), transparent calc(50% + 2px))",
              backgroundSize: "110px 110px",
            }}
          />
          <div className="relative flex items-center gap-2 rounded-full border border-[#E2E2DA] bg-white/90 px-3.5 py-1.5 text-xs font-bold text-[#6B6B72] shadow-xs backdrop-blur-xs">
            <Loader2 className="size-3.5 animate-spin text-[#1A9E7A]" />
            <span>지도를 불러오는 중...</span>
          </div>
        </div>
      )}

      {/* 폴백 스타일 지도 (API 키 미설정 또는 일일 한도 초과 시에만 노출) */}
      {mapMode === "fallback" && (
        <>
          <div
            aria-hidden
            className="absolute inset-0"
            style={{
              backgroundImage:
                "linear-gradient(90deg, transparent calc(50% - 4px), var(--map-road) calc(50% - 4px), var(--map-road) calc(50% + 4px), transparent calc(50% + 4px)), linear-gradient(0deg, transparent calc(50% - 4px), var(--map-road) calc(50% - 4px), var(--map-road) calc(50% + 4px), transparent calc(50% + 4px))",
              backgroundSize: "96px 96px",
            }}
          />
          <div
            aria-hidden
            className="absolute -left-10 top-[34%] h-6 w-[140%] -rotate-6 rounded-full bg-map-road"
          />
          <div
            aria-hidden
            className="absolute left-[10%] top-[16%] size-28 rounded-3xl bg-primary/12"
          />
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-[34%] bg-map-river"
            style={{
              clipPath:
                "polygon(0 44%, 24% 28%, 55% 48%, 82% 32%, 100% 44%, 100% 100%, 0 100%)",
            }}
          />

          <svg
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            {places.slice(0, -1).map((p, i) => {
              const next = places[i + 1]
              const isLiveSeg = i === activeFallbackSegmentIndex
              return (
                <line
                  key={`${p.id}-${next.id}`}
                  x1={p.x}
                  y1={p.y}
                  x2={next.x}
                  y2={next.y}
                  stroke={isLiveSeg ? "#0F7659" : "#1A9E7A"}
                  strokeWidth={isLiveSeg ? 1.4 : 0.8}
                  strokeDasharray={isLiveSeg ? "2.4 1.4" : "1.8 1.6"}
                  strokeLinecap="round"
                  opacity={isLiveSeg ? 1 : 0.55}
                />
              )
            })}
          </svg>

          {places.map((p, idx) => {
            const isActive = activeId === p.id
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onSelect(p.id)}
                className="absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none cursor-pointer group"
                style={{ left: `${p.x}%`, top: `${p.y}%`, zIndex: isActive ? 30 : 10 }}
                aria-label={p.name}
              >
                {isActive && (
                  <span
                    aria-hidden
                    className="absolute left-1/2 top-1/2 -z-10 size-12 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-[#1A9E7A]/35"
                  />
                )}
                <span
                  className={`flex items-center justify-center rounded-full border-2 border-white text-sm font-extrabold shadow-md transition-transform ${
                    isActive
                      ? "size-10 scale-110 bg-[#158063] text-white"
                      : "size-8 bg-[#1A9E7A] text-white group-hover:scale-105"
                  }`}
                >
                  {p.order || idx + 1}
                </span>
                <span
                  className={`absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-xl border px-2.5 py-1 text-xs font-bold shadow-xs transition ${
                    isActive
                      ? "border-[#1A9E7A] bg-white text-[#18181B]"
                      : "border-[#E2E2DA] bg-white/95 text-[#52525B]"
                  }`}
                >
                  {p.name}
                </span>
              </button>
            )
          })}
        </>
      )}

      {/* 상단 오버레이: 우측 장소 검색 바 (모바일에서는 2줄 플로팅 헤더와 겹치지 않도록 데스크톱 전용) */}
      <div className="pointer-events-none hidden lg:flex absolute inset-x-4 top-4 z-20 items-start justify-end gap-2.5">
        {mapMode !== "google" && fallbackReason && (
          <div
            className="pointer-events-auto mr-auto flex items-center gap-1.5 rounded-full border border-[#E2E2DA] bg-white/95 px-3 py-1.5 text-[11px] font-bold text-zinc-600 shadow-xs backdrop-blur-xs"
            title={fallbackReason}
          >
            <Compass className="size-3.5 text-[#1A9E7A]" />
            <span>일일 지도 한도 초과</span>
          </div>
        )}

        {!readOnly && onOpenAddModalWithPlace && (
          <div className="pointer-events-auto relative w-full max-w-xs sm:w-80">
            <form
              onSubmit={handleSearchSubmit}
              className="flex items-center gap-1.5 rounded-2xl border border-[#E2E2DA] bg-white/95 px-3 py-1.5 shadow-sm backdrop-blur-xs focus-within:border-[#1A9E7A]"
            >
              <Search className="size-4 shrink-0 text-[#8A8A93]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (searchResults.length > 0) setShowDropdown(true)
                }}
                placeholder={
                  destination ? `${destination} 맛집·명소 검색...` : "장소 검색 (Enter)"
                }
                className="w-full bg-transparent text-xs font-semibold text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("")
                    setSearchResults([])
                    setShowDropdown(false)
                    setPreviewPlace(null)
                  }}
                  className="text-[#A1A1AA] hover:text-[#18181B] cursor-pointer"
                  aria-label="검색어 지우기"
                >
                  <X className="size-3.5" />
                </button>
              )}
              <button
                type="submit"
                disabled={isSearching}
                className="shrink-0 rounded-xl bg-[#E6F3EC] px-2.5 py-1 text-[11px] font-extrabold text-[#166B52] hover:bg-[#D5EBE0] disabled:opacity-50 transition cursor-pointer"
              >
                {isSearching ? <Loader2 className="size-3.5 animate-spin" /> : "검색"}
              </button>
            </form>

            {showDropdown && searchResults.length > 0 && (
              <div className="mt-1.5 max-h-64 overflow-y-auto rounded-2xl border border-[#E2E2DA] bg-white p-1.5 shadow-lg">
                {searchResults.map((item, idx) => (
                  <button
                    key={item.googlePlaceId || `${item.name}-${idx}`}
                    type="button"
                    onClick={() => {
                      setPreviewPlace(item)
                      setShowDropdown(false)
                    }}
                    className="flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-[#F7F7F2] transition cursor-pointer"
                  >
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#1A9E7A]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-extrabold text-[#18181B]">
                          {item.name}
                        </span>
                        <span className="shrink-0 rounded-md bg-[#EDFAF4] px-1.5 py-0.5 text-[10px] font-bold text-[#1A9E7A]">
                          {item.category}
                        </span>
                      </div>
                      {item.address && (
                        <p className="mt-0.5 truncate text-[11px] text-[#71717A]">
                          {item.address}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 검색한 장소 하단 미리보기 카드 → 일차·시간 선택 모달로 연결 */}
      {previewPlace && onOpenAddModalWithPlace && (
        <div className="absolute inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-2xl border border-[#E2E2DA] bg-white/95 p-3.5 shadow-lg backdrop-blur-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-amber-50 px-2 py-0.5 text-[10px] font-extrabold text-amber-700">
                  {previewPlace.category}
                </span>
                <h3 className="truncate text-sm font-black text-[#18181B]">
                  {previewPlace.name}
                </h3>
              </div>
              {previewPlace.address && (
                <p className="mt-1 truncate text-xs text-[#6B6B72]">
                  {previewPlace.address}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setPreviewPlace(null)}
              className="rounded-lg p-1 text-[#A1A1AA] hover:bg-zinc-100 hover:text-[#18181B] cursor-pointer"
              aria-label="미리보기 닫기"
            >
              <X className="size-4" />
            </button>
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="button"
              onClick={handleOpenAddModalForPreview}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] px-3.5 py-2 text-xs font-extrabold text-white hover:bg-[#158063] transition cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Day {activeDay} 일정에 추가 (시간 선택)</span>
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
