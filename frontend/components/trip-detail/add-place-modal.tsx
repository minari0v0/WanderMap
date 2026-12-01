"use client"

import React, { useEffect, useState } from "react"
import { Calendar, Check, Clock, Loader2, MapPin, PenLine, Plus, Search, X } from "lucide-react"
import { tripService, type PlaceSearchItem, type TripItineraryResponse } from "@/lib/trip-service"
import { TimePicker } from "@/components/ui/time-picker"
import { showToast } from "@/components/ui/system-alert"

const PLACE_CATEGORIES = ["맛집", "카페 · 디저트", "관광 · 명소", "숙소", "쇼핑"]

function suggestNextTimeForDay(
  itinerary: TripItineraryResponse | null,
  dayNumber: number
): string {
  const day = itinerary?.days?.find((d) => d.dayNumber === dayNumber)
  const places = day?.places || []
  if (places.length === 0) {
    return "10:00"
  }

  let maxMinutes = -1
  for (const p of places) {
    const raw = (p.expectedVisitTime || "").trim()
    const match = raw.match(/^(\d{1,2}):(\d{2})$/)
    if (match) {
      const mins = Number(match[1]) * 60 + Number(match[2])
      if (mins > maxMinutes) {
        maxMinutes = mins
      }
    }
  }

  if (maxMinutes < 0) return "10:00"
  const nextMinutes = Math.min(22 * 60, maxMinutes + 60)
  const hh = String(Math.floor(nextMinutes / 60)).padStart(2, "0")
  const mm = String(nextMinutes % 60).padStart(2, "0")
  return `${hh}:${mm}`
}

export interface AddPlaceModalSubmitData {
  dayNumber: number
  name: string
  category: string
  address: string
  time: string
  googlePlaceId?: string | null
  latitude?: number | null
  longitude?: number | null
}

interface AddPlaceModalProps {
  open: boolean
  onClose: () => void
  defaultDay: number
  totalDays: number
  destination?: string
  itinerary: TripItineraryResponse | null
  initialPlace?: PlaceSearchItem | null
  onSubmit: (data: AddPlaceModalSubmitData) => Promise<void> | void
}

export function AddPlaceModal({
  open,
  onClose,
  defaultDay,
  totalDays,
  destination,
  itinerary,
  initialPlace = null,
  onSubmit,
}: AddPlaceModalProps) {
  const [mode, setMode] = useState<"search" | "manual">("search")
  const [selectedDay, setSelectedDay] = useState(defaultDay)
  const [time, setTime] = useState("10:00")

  // 검색 모드 상태
  const [searchQuery, setSearchQuery] = useState("")
  const [searchResults, setSearchResults] = useState<PlaceSearchItem[]>([])
  const [hasSearched, setHasSearched] = useState(false)
  const [isSearching, setIsSearching] = useState(false)
  const [selectedItem, setSelectedItem] = useState<PlaceSearchItem | null>(null)
  const [customDisplayName, setCustomDisplayName] = useState("")

  // 직접 입력 모드 상태
  const [manualName, setManualName] = useState("")
  const [manualAddress, setManualAddress] = useState("")
  const [manualCategory, setManualCategory] = useState(PLACE_CATEGORIES[0])

  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!open) return
    setMode("search")
    setSelectedDay(defaultDay)
    setTime(suggestNextTimeForDay(itinerary, defaultDay))
    setHasSearched(false)
    setCustomDisplayName("")
    setManualName("")
    setManualAddress("")
    setManualCategory(PLACE_CATEGORIES[0])

    if (initialPlace) {
      setSearchQuery(initialPlace.name)
      setSearchResults([initialPlace])
      setSelectedItem(initialPlace)
      setHasSearched(true)
    } else {
      setSearchQuery("")
      setSearchResults([])
      setSelectedItem(null)
    }
  }, [open, defaultDay, initialPlace, itinerary])

  if (!open) return null

  function handleDayChange(day: number) {
    setSelectedDay(day)
    setTime(suggestNextTimeForDay(itinerary, day))
  }

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault()
    const trimmed = searchQuery.trim()
    if (trimmed.length < 2) {
      showToast("검색어를 2글자 이상 입력해 주세요.", "warning")
      return
    }
    setIsSearching(true)
    setHasSearched(true)
    try {
      const res = await tripService.searchPlaces(trimmed, destination)
      if (!res.configured) {
        setSearchResults([])
        showToast("Google Places API 키가 설정되지 않았습니다. 직접 입력 탭을 이용해 주세요.", "warning")
        return
      }
      const list = res.results || []
      setSearchResults(list)
      setSelectedItem(list.length > 0 ? list[0] : null)
      setCustomDisplayName("")
    } catch (err: any) {
      showToast(
        err?.response?.data?.message || err?.response?.data?.error || "장소 검색에 실패했습니다.",
        err?.response?.status === 429 ? "warning" : "error"
      )
      setSearchResults([])
      setSelectedItem(null)
    } finally {
      setIsSearching(false)
    }
  }

  // 최종 등록될 장소명: 사용자가 별칭(장소명 폼)을 입력했으면 그 이름 우선, 없으면 검색 결과 장소명
  const resolvedName =
    mode === "search"
      ? (customDisplayName.trim() || selectedItem?.name || "").trim()
      : manualName.trim()

  const canSubmit = mode === "search" ? Boolean(selectedItem && resolvedName) : Boolean(resolvedName)

  async function handleSubmit() {
    if (!canSubmit) {
      showToast(
        mode === "search"
          ? "검색 결과에서 추가할 장소를 선택해 주세요."
          : "장소명을 입력해 주세요.",
        "warning"
      )
      return
    }

    setIsSubmitting(true)
    try {
      if (mode === "search" && selectedItem) {
        const resolvedCat = PLACE_CATEGORIES.includes(selectedItem.category)
          ? selectedItem.category
          : PLACE_CATEGORIES[2]
        await onSubmit({
          dayNumber: selectedDay,
          name: resolvedName,
          category: resolvedCat,
          address: selectedItem.address || "",
          time: time || "10:00",
          googlePlaceId: selectedItem.googlePlaceId ?? null,
          latitude: selectedItem.latitude ?? null,
          longitude: selectedItem.longitude ?? null,
        })
      } else {
        await onSubmit({
          dayNumber: selectedDay,
          name: manualName.trim(),
          category: manualCategory,
          address: manualAddress.trim(),
          time: time || "10:00",
          googlePlaceId: null,
          latitude: null,
          longitude: null,
        })
      }
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="flex w-full max-w-xl flex-col rounded-3xl border border-[#E2E2DA] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* 1. 상단 헤더 + 탭 전환 */}
        <div className="flex items-center justify-between border-b border-[#ECECE6] px-6 py-4">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-black tracking-tight text-[#18181B]">장소 추가</h2>
            <div className="flex items-center rounded-xl bg-[#F4F4F0] p-1">
              <button
                type="button"
                onClick={() => setMode("search")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                  mode === "search"
                    ? "bg-white text-[#18181B] shadow-2xs"
                    : "text-[#71717A] hover:text-[#18181B]"
                }`}
              >
                <Search className="size-3.5 text-[#1A9E7A]" />
                <span>장소 검색</span>
              </button>
              <button
                type="button"
                onClick={() => setMode("manual")}
                className={`flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                  mode === "manual"
                    ? "bg-white text-[#18181B] shadow-2xs"
                    : "text-[#71717A] hover:text-[#18181B]"
                }`}
              >
                <PenLine className="size-3.5" />
                <span>직접 입력</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#8A8A93] hover:bg-zinc-100 hover:text-[#18181B] transition cursor-pointer"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
        </div>

        {/* 2. 본문: [장소 검색] 또는 [직접 입력] */}
        {mode === "search" ? (
          <div className="flex flex-col">
            {/* 큼직한 검색 바 */}
            <form
              onSubmit={handleSearch}
              className="flex items-center gap-2 border-b border-[#ECECE6] bg-[#FBFBF9] px-6 py-4"
            >
              <div className="flex h-12 flex-1 items-center gap-2.5 rounded-2xl border-2 border-[#E2E2DA] bg-white px-4 focus-within:border-[#1A9E7A] transition">
                <Search className="size-5 shrink-0 text-[#1A9E7A]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    destination
                      ? `${destination}의 맛집, 카페, 관광지를 검색하세요`
                      : "장소 이름을 검색하세요"
                  }
                  className="w-full bg-transparent text-sm font-bold text-[#18181B] placeholder:font-medium placeholder:text-[#A1A1AA] focus:outline-none"
                  autoFocus
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("")
                      setSearchResults([])
                      setSelectedItem(null)
                      setHasSearched(false)
                      setCustomDisplayName("")
                    }}
                    className="rounded-full p-1 text-[#A1A1AA] hover:bg-zinc-100 hover:text-[#18181B] cursor-pointer"
                    aria-label="검색어 지우기"
                  >
                    <X className="size-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={isSearching}
                className="h-12 shrink-0 rounded-2xl bg-[#18181B] px-5 text-sm font-extrabold text-white hover:bg-[#27272A] disabled:opacity-50 transition cursor-pointer"
              >
                {isSearching ? <Loader2 className="size-4 animate-spin" /> : "검색"}
              </button>
            </form>

            {/* 검색 결과 리스트 영역 (고정 높이로 리스트 중심 UI) */}
            <div className="h-[260px] overflow-y-auto px-6 py-4">
              {isSearching ? (
                <div className="flex h-full flex-col items-center justify-center gap-2.5 text-[#71717A]">
                  <Loader2 className="size-7 animate-spin text-[#1A9E7A]" />
                  <p className="text-sm font-bold">Google Places에서 장소를 찾는 중...</p>
                </div>
              ) : searchResults.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between px-1 pb-1">
                    <span className="text-xs font-extrabold text-[#71717A]">
                      검색 결과 {searchResults.length}건 · 추가할 장소를 선택하세요
                    </span>
                  </div>
                  {searchResults.map((item, idx) => {
                    const isSelected =
                      selectedItem &&
                      (selectedItem.googlePlaceId
                        ? selectedItem.googlePlaceId === item.googlePlaceId
                        : selectedItem.name === item.name && selectedItem.address === item.address)
                    return (
                      <button
                        key={item.googlePlaceId || `${item.name}-${idx}`}
                        type="button"
                        onClick={() => {
                          setSelectedItem(item)
                          setCustomDisplayName("")
                        }}
                        className={`flex w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                          isSelected
                            ? "border-[#1A9E7A] bg-[#EDFAF4]/70 ring-1 ring-[#1A9E7A]"
                            : "border-[#EAEAE2] bg-white hover:border-[#D4D4CD] hover:bg-[#FBFBF9]"
                        }`}
                      >
                        <div
                          className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                            isSelected
                              ? "bg-[#1A9E7A] text-white"
                              : "bg-[#F4F4F0] text-[#52525B]"
                          }`}
                        >
                          {isSelected ? (
                            <Check className="size-5" />
                          ) : (
                            <MapPin className="size-5" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-black text-[#18181B]">
                              {item.name}
                            </span>
                            <span className="shrink-0 rounded-lg bg-[#F4F4F0] px-2 py-0.5 text-[11px] font-bold text-[#1A9E7A]">
                              {item.category}
                            </span>
                          </div>
                          {item.address && (
                            <p className="mt-0.5 truncate text-xs font-medium text-[#71717A]">
                              {item.address}
                            </p>
                          )}
                        </div>
                      </button>
                    )
                  })}
                </div>
              ) : hasSearched ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
                  <MapPin className="size-8 text-[#D4D4CD]" />
                  <p className="text-sm font-bold text-[#52525B]">검색 결과가 없습니다</p>
                  <p className="text-xs text-[#8A8A93]">
                    다른 키워드로 검색하거나 상단의 &apos;직접 입력&apos; 탭을 이용해 보세요.
                  </p>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center">
                  <div className="flex size-12 items-center justify-center rounded-2xl bg-[#EDFAF4] text-[#1A9E7A]">
                    <Search className="size-6" />
                  </div>
                  <p className="text-sm font-extrabold text-[#27272A]">
                    검색어를 입력하고 Enter를 눌러 주세요
                  </p>
                  <p className="text-xs font-medium text-[#8A8A93]">
                    검색 결과에서 장소를 선택하면 지도 핀과 주소가 자동으로 연결됩니다.
                  </p>
                </div>
              )}
            </div>

            {/* 선택한 장소 별칭(표시명) 선택 입력칸 */}
            {selectedItem && (
              <div className="border-t border-[#ECECE6] bg-[#FBFBF9] px-6 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="shrink-0 text-xs font-extrabold text-[#52525B]">
                    일정 표시명
                  </span>
                  <input
                    type="text"
                    value={customDisplayName}
                    onChange={(e) => setCustomDisplayName(e.target.value)}
                    placeholder={`비워두면 '${selectedItem.name}' 그대로 등록됩니다`}
                    className="flex-1 rounded-xl border border-[#E2E2DA] bg-white px-3 py-1.5 text-xs font-bold text-[#18181B] placeholder:font-medium placeholder:text-[#A1A1AA] focus:border-[#1A9E7A] focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4 px-6 py-5">
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-[#27272A]">장소명 *</label>
              <input
                type="text"
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="예: 숙소 체크인, 공항 리무진"
                className="w-full rounded-2xl border border-[#E2E2DA] bg-[#F8F8F6] px-4 py-3 text-sm font-bold text-[#18181B] focus:border-[#1A9E7A] focus:bg-white focus:outline-none"
                autoFocus
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-[#27272A]">카테고리</label>
                <select
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value)}
                  className="w-full rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] px-3.5 py-2.5 text-xs font-bold text-[#27272A] focus:border-[#1A9E7A] focus:bg-white focus:outline-none"
                >
                  {PLACE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-[#27272A]">
                  주소 / 메모 위치 (선택)
                </label>
                <input
                  type="text"
                  value={manualAddress}
                  onChange={(e) => setManualAddress(e.target.value)}
                  placeholder="예: 오사카 난바역"
                  className="w-full rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] px-3.5 py-2.5 text-xs font-medium text-[#27272A] focus:border-[#1A9E7A] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* 3. 하단 도킹 일정 배치 바: 어느 일차 · 몇 시에 담기는지 한눈에 표시 */}
        <div className="border-t border-[#E2E2DA] bg-[#F8F8F6] px-6 py-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* 일차 선택 */}
            <div className="flex items-center gap-2">
              <Calendar className="size-4 text-[#1A9E7A] shrink-0" />
              <div className="flex flex-wrap items-center gap-1.5">
                {Array.from({ length: Math.max(1, totalDays) }, (_, i) => i + 1).map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleDayChange(day)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                      selectedDay === day
                        ? "bg-[#1A9E7A] text-white shadow-2xs"
                        : "border border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#1A9E7A]"
                    }`}
                  >
                    Day {day}
                  </button>
                ))}
              </div>
            </div>

            {/* 방문 시간 선택 */}
            <div className="flex items-center gap-2">
              <Clock className="size-4 text-[#1A9E7A] shrink-0" />
              <TimePicker
                value={time}
                onChange={(nextTime) => setTime(nextTime)}
                align="right"
                direction="up"
                size="md"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={isSubmitting || !canSubmit}
            onClick={handleSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#1A9E7A] py-3.5 text-sm font-black text-white shadow-sm hover:bg-[#158063] disabled:bg-[#D4D4CD] disabled:text-white/80 disabled:cursor-not-allowed transition cursor-pointer"
          >
            {isSubmitting ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Plus className="size-4" />
            )}
            <span>
              {canSubmit
                ? `Day ${selectedDay} · ${time}에 '${resolvedName}' 담기`
                : `Day ${selectedDay} · ${time}에 담을 장소를 선택해 주세요`}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
