"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Compass, Loader2, MapPin, Plus, Search, X } from "lucide-react"
import type { Place } from "@/lib/trip-data"
import { tripService, type PlaceSearchItem } from "@/lib/trip-service"
import { loadGoogleMapsScript } from "@/lib/google-maps-loader"
import { showToast } from "@/components/ui/system-alert"

let sessionMapLoadAuthorized = false

const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 }

// 핀과 동선이 뚜렷하게 보이도록 공원·지형·도로 채도를 낮춘 클린 맵 스타일
const CLEAN_MAP_STYLES = [
  { featureType: "poi.business", stylers: [{ visibility: "off" }] },
  { featureType: "landscape.natural", elementType: "geometry", stylers: [{ saturation: -45 }, { lightness: 12 }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ saturation: -50 }, { lightness: 18 }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ saturation: -35 }, { lightness: 15 }] },
  { featureType: "water", elementType: "geometry", stylers: [{ saturation: -20 }, { lightness: 8 }] },
]

// 지도 배경색(초록·파랑)과 확실히 대비되는 고대비 물방울(Teardrop) 마커 + 드롭 섀도우
function buildPinMarkerIcon(order: number, isActive: boolean) {
  const width = isActive ? 46 : 38
  const height = isActive ? 56 : 46
  const fill = isActive ? "%23E11D48" : "%2318181B"
  const ring = isActive ? "%23FFE4E6" : "%23FFFFFF"
  const fontSize = isActive ? 17 : 14
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 44 54'>
    <defs>
      <filter id='s' x='-30%' y='-20%' width='160%' height='160%'>
        <feDropShadow dx='0' dy='3' stdDeviation='2.5' flood-color='%23000000' flood-opacity='0.38'/>
      </filter>
    </defs>
    <path filter='url(%23s)' d='M22 3C12.1 3 4 11.1 4 21c0 12.6 15.6 28.4 16.9 29.7a1.5 1.5 0 0 0 2.2 0C24.4 49.4 40 33.6 40 21 40 11.1 31.9 3 22 3z' fill='${fill}' stroke='${ring}' stroke-width='3'/>
    <text x='22' y='22' dominant-baseline='central' text-anchor='middle' fill='%23FFFFFF' font-family='sans-serif' font-size='${fontSize}' font-weight='900'>${order}</text>
  </svg>`
  return {
    url: `data:image/svg+xml;charset=UTF-8,${svg.replace(/\s+/g, " ").trim()}`,
    width,
    height,
  }
}

function buildPreviewPinIcon() {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='44' height='54' viewBox='0 0 44 54'>
    <defs>
      <filter id='p' x='-30%' y='-20%' width='160%' height='160%'>
        <feDropShadow dx='0' dy='3' stdDeviation='2.5' flood-color='%23000000' flood-opacity='0.38'/>
      </filter>
    </defs>
    <path filter='url(%23p)' d='M22 3C12.1 3 4 11.1 4 21c0 12.6 15.6 28.4 16.9 29.7a1.5 1.5 0 0 0 2.2 0C24.4 49.4 40 33.6 40 21 40 11.1 31.9 3 22 3z' fill='%23F59E0B' stroke='%23FFFFFF' stroke-width='3'/>
    <circle cx='22' cy='21' r='6' fill='%23FFFFFF'/>
  </svg>`
  return `data:image/svg+xml;charset=UTF-8,${svg.replace(/\s+/g, " ").trim()}`
}

export function MapView({
  places,
  activeId,
  onSelect,
  destination,
  activeDay = 1,
  readOnly = false,
  onOpenAddModalWithPlace,
}: {
  places: Place[]
  activeId: string | null
  onSelect: (id: string) => void
  destination?: string
  activeDay?: number
  readOnly?: boolean
  onOpenAddModalWithPlace?: (place: PlaceSearchItem) => void
}) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || ""
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])
  const polylinesRef = useRef<any[]>([])
  const previewMarkerRef = useRef<any>(null)

  const [mapMode, setMapMode] = useState<"loading" | "google" | "fallback">(
    apiKey ? "loading" : "fallback"
  )
  const [fallbackReason, setFallbackReason] = useState<string | null>(null)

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

        mapInstanceRef.current = new gmaps.Map(mapContainerRef.current, {
          center: initialCenter,
          zoom: 14,
          disableDefaultUI: false,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          styles: CLEAN_MAP_STYLES,
        })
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

  // 2. 일정 마커 + 고대비 이중 동선 폴리라인 렌더링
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

    geoPlaces.forEach((p, idx) => {
      const pos = { lat: p.latitude as number, lng: p.longitude as number }
      const isActive = activeId === p.id
      const displayOrder = p.order || idx + 1
      const pin = buildPinMarkerIcon(displayOrder, isActive)
      path.push(pos)
      bounds.extend(pos)

      const marker = new gmaps.Marker({
        map,
        position: pos,
        title: `${displayOrder}. ${p.name}`,
        zIndex: isActive ? 100 : 10 + idx,
        icon: {
          url: pin.url,
          scaledSize: new gmaps.Size(pin.width, pin.height),
          anchor: new gmaps.Point(pin.width / 2, pin.height - 2),
        },
      })
      marker.addListener("click", () => onSelect(p.id))
      markersRef.current.push(marker)
    })

    if (path.length >= 2) {
      // 바깥 흰색 테두리 라인 + 안쪽 고대비 코랄 라인
      const outerLine = new gmaps.Polyline({
        map,
        path,
        geodesic: true,
        strokeColor: "#FFFFFF",
        strokeOpacity: 0.95,
        strokeWeight: 7,
        zIndex: 1,
      })
      const innerLine = new gmaps.Polyline({
        map,
        path,
        geodesic: true,
        strokeColor: "#E11D48",
        strokeOpacity: 0.9,
        strokeWeight: 3.5,
        zIndex: 2,
      })
      polylinesRef.current.push(outerLine, innerLine)
    }

    if (path.length === 1 && !previewPlace) {
      map.setCenter(path[0])
      map.setZoom(15)
    } else if (path.length >= 2 && !previewPlace) {
      map.fitBounds(bounds, { top: 96, right: 56, bottom: 56, left: 56 })
    }
  }, [mapMode, geoPlaces, activeId, onSelect, previewPlace])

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
          scaledSize: new gmaps.Size(44, 54),
          anchor: new gmaps.Point(22, 52),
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
      className="relative h-full w-full overflow-hidden bg-map select-none"
    >
      {/* 실제 Google Maps 캔버스 */}
      <div
        ref={mapContainerRef}
        className={`absolute inset-0 h-full w-full ${
          mapMode === "google" ? "block" : "hidden"
        }`}
      />

      {/* 폴백 스타일 지도 (API 키 미설정 또는 일일 한도 초과 시) */}
      {mapMode !== "google" && (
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
            <polyline
              points={points}
              fill="none"
              stroke="#E11D48"
              strokeWidth={0.9}
              strokeDasharray="2 1.6"
              strokeLinecap="round"
              opacity={0.8}
            />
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
                    className="absolute left-1/2 top-1/2 -z-10 size-12 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full bg-rose-500/35"
                  />
                )}
                <span
                  className={`flex items-center justify-center rounded-full border-2 border-white text-sm font-extrabold shadow-md transition-transform ${
                    isActive
                      ? "size-10 scale-110 bg-[#E11D48] text-white"
                      : "size-8 bg-[#18181B] text-white group-hover:scale-105"
                  }`}
                >
                  {p.order || idx + 1}
                </span>
                <span
                  className={`absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-xl border px-2.5 py-1 text-xs font-bold shadow-xs transition ${
                    isActive
                      ? "border-[#E11D48] bg-white text-[#18181B]"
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

      {/* 상단 오버레이: 좌측 상태 배지 + 우측 장소 검색 바 */}
      <div className="pointer-events-none absolute inset-x-4 top-4 z-30 flex flex-wrap items-start justify-between gap-2.5">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#E2E2DA] bg-white/95 px-3.5 py-1.5 text-xs font-bold text-[#27272A] shadow-xs backdrop-blur-xs">
          <Compass className="size-3.5 text-[#1A9E7A]" />
          <span>{destination ? `${destination} 동선 지도` : "Google Maps 동선 지도"}</span>
          {mapMode === "google" ? (
            <span className="rounded-full bg-[#EDFAF4] px-2 py-0.5 text-[10px] font-extrabold text-[#1A9E7A]">
              LIVE
            </span>
          ) : (
            <span
              className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-500"
              title={fallbackReason || "NEXT_PUBLIC_GOOGLE_MAPS_API_KEY 설정 시 실지도가 표시됩니다."}
            >
              {fallbackReason ? "한도 초과" : "미리보기"}
            </span>
          )}
        </div>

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
                className="shrink-0 rounded-xl bg-[#1A9E7A] px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-[#158063] disabled:opacity-50 transition cursor-pointer"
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
                    <MapPin className="mt-0.5 size-3.5 shrink-0 text-[#E11D48]" />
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
