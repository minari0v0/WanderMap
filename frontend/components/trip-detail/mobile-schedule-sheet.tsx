"use client"

import React, { useEffect, useMemo, useRef } from "react"
import { Drawer } from "vaul"
import { Map as MapIcon } from "lucide-react"
import {
  ItineraryTimeline,
  type EnrichedPlace,
  type ItineraryTimelineProps,
} from "@/components/trip-detail/itinerary-timeline"
import type { ItineraryDayItem } from "@/lib/trip-service"

export const MOBILE_SNAP_PEEK = 0.36
export const MOBILE_SNAP_HALF = 0.57
export const MOBILE_SNAP_FULL = 0.92
const SNAP_POINTS: (number | string)[] = [
  MOBILE_SNAP_PEEK,
  MOBILE_SNAP_HALF,
  MOBILE_SNAP_FULL,
]
const CARD_STEP_PX = 302 // 290px card + 12px gap

function formatShortMonthDay(dateStr?: string): string {
  if (!dateStr) return ""
  const parts = dateStr.split("-")
  if (parts.length !== 3) return ""
  return `${Number(parts[1])}.${parts[2]}`
}

function formatKoreanWeekday(dateStr?: string): string {
  if (!dateStr) return ""
  const parts = dateStr.split("-")
  if (parts.length !== 3) return dateStr
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  if (Number.isNaN(d.getTime())) return dateStr
  const weekdays = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"]
  return `${Number(parts[1])}월 ${Number(parts[2])}일 ${weekdays[d.getDay()]}`
}

function parseMinutes(raw?: string): number | null {
  if (!raw) return null
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})/)
  if (!m) return null
  const hh = Number(m[1])
  const mm = Number(m[2])
  if (Number.isNaN(hh) || Number.isNaN(mm)) return null
  return hh * 60 + mm
}

function getLocalTodayKey(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export interface MobileScheduleSheetProps extends Omit<ItineraryTimelineProps, "hideDayTabs" | "embedded"> {
  open: boolean
  snapPoint: number | string | null
  onSnapPointChange: (next: number | string | null) => void
  itineraryDays?: ItineraryDayItem[]
  onHighlightPlace: (id: string) => void
  dayDistanceSummary?: string | null
  placeDistanceLabels?: (string | null)[]
}

export function MobileScheduleSheet({
  open,
  snapPoint,
  onSnapPointChange,
  itineraryDays = [],
  onHighlightPlace,
  dayDistanceSummary,
  placeDistanceLabels,
  places,
  activeId,
  activeDay,
  onChangeDay,
  dayDate,
  isDetailViewOpen,
  onSelectPlace,
  totalDays = 3,
  ...timelineRest
}: MobileScheduleSheetProps) {
  const carouselRef = useRef<HTMLDivElement | null>(null)
  const progScrollRef = useRef(false)
  const progTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const currentSnap = typeof snapPoint === "number" ? snapPoint : MOBILE_SNAP_HALF
  const isPeek = currentSnap <= MOBILE_SNAP_PEEK + 0.02
  const isFull = currentSnap >= MOBILE_SNAP_FULL - 0.02

  // 장소 상세 슬라이드가 열리면 자동으로 펼침 단계로 전환
  useEffect(() => {
    if (isDetailViewOpen && !isFull) {
      onSnapPointChange(MOBILE_SNAP_FULL)
    }
  }, [isDetailViewOpen, isFull, onSnapPointChange])

  // 오늘 날짜 + 현재 시각 기준 진행 중인 이동 구간 계산
  const liveLegTarget = useMemo(() => {
    if (!dayDate || places.length < 2) return null
    if (dayDate.trim() !== getLocalTodayKey()) return null
    const now = new Date()
    const nowMin = now.getHours() * 60 + now.getMinutes()
    for (let i = 0; i < places.length - 1; i++) {
      const startMin = parseMinutes(places[i].time)
      const endMin = parseMinutes(places[i + 1].time)
      if (startMin !== null && endMin !== null && nowMin >= startMin && nowMin < endMin) {
        return { index: i + 1, place: places[i + 1] }
      }
    }
    return null
  }, [dayDate, places])

  // 외부(지도 핀 클릭 등)에서 activeId가 바뀌면 접힘 가로 캐러셀을 해당 카드로 스크롤
  useEffect(() => {
    if (!isPeek || !activeId || !carouselRef.current) return
    const idx = places.findIndex((p) => p.id === activeId)
    if (idx < 0) return
    progScrollRef.current = true
    carouselRef.current.scrollTo({
      left: idx * CARD_STEP_PX,
      behavior: "smooth",
    })
    if (progTimerRef.current) clearTimeout(progTimerRef.current)
    progTimerRef.current = setTimeout(() => {
      progScrollRef.current = false
    }, 450)
  }, [activeId, isPeek, places])

  useEffect(() => {
    return () => {
      if (progTimerRef.current) clearTimeout(progTimerRef.current)
    }
  }, [])

  function handleCycleSnap() {
    if (isPeek) {
      onSnapPointChange(MOBILE_SNAP_HALF)
    } else if (isFull) {
      onSnapPointChange(MOBILE_SNAP_HALF)
    } else {
      onSnapPointChange(MOBILE_SNAP_FULL)
    }
  }

  function handleCarouselScroll(e: React.UIEvent<HTMLDivElement>) {
    if (progScrollRef.current || places.length === 0) return
    const el = e.currentTarget
    const idx = Math.max(0, Math.min(places.length - 1, Math.round(el.scrollLeft / CARD_STEP_PX)))
    const target = places[idx]
    if (target && target.id !== activeId) {
      onHighlightPlace(target.id)
    }
  }

  const weekdayLabel = formatKoreanWeekday(dayDate) || `${activeDay}일차`

  return (
    <Drawer.Root
      open={open}
      modal={false}
      dismissible={false}
      snapPoints={SNAP_POINTS}
      activeSnapPoint={snapPoint}
      setActiveSnapPoint={onSnapPointChange}
    >
      <Drawer.Portal>
        <Drawer.Content
          aria-describedby={undefined}
          className="lg:hidden fixed inset-x-0 bottom-0 z-30 flex h-[96dvh] flex-col rounded-t-[28px] bg-white shadow-[0_-10px_34px_rgba(24,24,27,0.14)] outline-none pb-[env(safe-area-inset-bottom)]"
        >
          <Drawer.Title className="sr-only">여행 일정 바텀 시트</Drawer.Title>

          {/* 상단 고정 핸들 + Day 탭 (세 단계 모두 고정) */}
          <div className="shrink-0 px-5 pt-1.5 pb-2 border-b border-[#E2E2DA]/70 bg-white rounded-t-[28px]">
            <button
              type="button"
              onClick={handleCycleSnap}
              aria-label={isFull ? "시트를 중간 높이로" : "시트를 더 펼치기"}
              className="flex w-full h-6 items-center justify-center cursor-grab active:cursor-grabbing"
            >
              <span className="h-[5px] w-10 rounded-full bg-[#D6D4CC]" />
            </button>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
              {Array.from({ length: totalDays }, (_, i) => i + 1).map((dayNum) => {
                const dayObj = itineraryDays.find((d) => d.dayNumber === dayNum)
                const shortDate = formatShortMonthDay(dayObj?.date)
                const isActive = activeDay === dayNum
                return (
                  <button
                    key={dayNum}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onChangeDay(dayNum)}
                    className={`min-h-[44px] px-4 rounded-full border-[1.5px] text-sm font-black whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition cursor-pointer ${
                      isActive
                        ? "border-[#148466] bg-[#148466] text-white"
                        : "border-[#E2E2DA] bg-white text-[#3F3F46]"
                    }`}
                  >
                    <span>Day {dayNum}</span>
                    {shortDate && (
                      <span
                        className={`text-xs font-medium ${
                          isActive ? "text-[#D6F2E6]" : "text-[#6B6B72]"
                        }`}
                      >
                        {shortDate}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            {isPeek && (
              <div className="flex items-center gap-2 pt-2 pb-0.5 text-[13px] font-medium text-[#5F5F66]">
                <span className="font-black text-[#18181B]">{weekdayLabel}</span>
                <span>{places.length}곳</span>
                {dayDistanceSummary && (
                  <>
                    <span aria-hidden className="text-[#C9C7BF]">·</span>
                    <span>총 직선 {dayDistanceSummary}</span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ① 접힘: 현재 이동 구간 배너 + 가로 스냅 장소 카드 */}
          {isPeek ? (
            <div className="flex flex-col pt-2.5 pb-4">
              {liveLegTarget && (
                <div className="mx-5 mb-2.5 flex items-center gap-2.5 rounded-[14px] bg-[#E9F6F0] px-3 py-2">
                  <span className="relative size-2.5 shrink-0">
                    <span className="absolute inset-0 animate-ping rounded-full bg-[#1A9E7A]/60" />
                    <span className="absolute inset-0 rounded-full bg-[#148466]" />
                  </span>
                  <span className="truncate text-[13px] font-medium text-[#0F5A45]">
                    <strong className="font-black">지금 이동 중</strong> ·{" "}
                    {liveLegTarget.place.order || liveLegTarget.index + 1}번{" "}
                    {liveLegTarget.place.name}
                    {placeDistanceLabels?.[liveLegTarget.index]
                      ? `까지 ${placeDistanceLabels[liveLegTarget.index]}`
                      : ""}
                  </span>
                </div>
              )}

              {places.length === 0 ? (
                <div className="mx-5 rounded-2xl border border-dashed border-[#D6D4CC] bg-[#FBFBF9] px-4 py-6 text-center text-xs font-semibold text-[#71717A]">
                  아직 등록된 장소가 없어요. 시트를 올려 장소를 추가해 보세요.
                </div>
              ) : (
                <div
                  ref={carouselRef}
                  onScroll={handleCarouselScroll}
                  className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-pl-5 px-5 py-0.5 no-scrollbar"
                >
                  {places.map((p: EnrichedPlace, idx: number) => {
                    const isSelected = p.id === activeId
                    const orderNum = p.order || idx + 1
                    const isConfirmed = p.status === "confirmed"
                    const distText = placeDistanceLabels?.[idx]
                    const subDistanceLine =
                      idx === 0
                        ? activeDay === 1
                          ? "첫 번째 장소"
                          : "이날의 첫 장소"
                        : distText
                          ? `이전 장소에서 직선 ${distText}`
                          : p.address || ""

                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onSelectPlace(p.id)
                          onSnapPointChange(MOBILE_SNAP_FULL)
                        }}
                        className={`w-[290px] shrink-0 snap-start rounded-[20px] border-[1.5px] px-4 py-3.5 text-left transition cursor-pointer flex flex-col gap-1.5 ${
                          isSelected
                            ? "border-[#1A9E7A] bg-[#F3FBF7]"
                            : "border-[#E2E2DA] bg-white"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-[#1A9E7A] bg-white text-xs font-black text-[#0F7659]">
                            {orderNum}
                          </span>
                          <span className="text-[13px] font-black text-[#0F7659]">
                            {p.time || "--:--"}
                          </span>
                          <span className="truncate text-xs font-medium text-[#5F5F66]">
                            {p.category}
                          </span>
                          <span className="flex-1" />
                          <span
                            className={`shrink-0 text-xs font-bold ${
                              isConfirmed ? "text-[#0F7659]" : "text-[#4F4F56]"
                            }`}
                          >
                            {isConfirmed
                              ? "확정"
                              : `찬성 ${p.votesUp} · 반대 ${p.votesDown}`}
                          </span>
                        </div>

                        <p className="truncate text-[17px] font-black tracking-tight text-[#18181B]">
                          {p.name}
                        </p>

                        <p className="truncate text-xs font-medium text-[#5F5F66]">
                          {subDistanceLine}
                        </p>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          ) : (
            /* ② 중간 · ③ 펼침: 기존 ItineraryTimeline 재사용 (상세 슬라이드·지출·편집 포함) */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <ItineraryTimeline
                {...timelineRest}
                places={places}
                activeId={activeId}
                activeDay={activeDay}
                onChangeDay={onChangeDay}
                dayDate={dayDate}
                isDetailViewOpen={isDetailViewOpen}
                onSelectPlace={(id) => {
                  onSelectPlace(id)
                  onSnapPointChange(MOBILE_SNAP_FULL)
                }}
                totalDays={totalDays}
                hideDayTabs
                embedded
              />
            </div>
          )}

          {/* ③ 펼침일 때 지도로 돌아가는 플로팅 버튼 */}
          {isFull && !isDetailViewOpen && (
            <button
              type="button"
              onClick={() => onSnapPointChange(MOBILE_SNAP_PEEK)}
              className="fixed left-1/2 -translate-x-1/2 bottom-[calc(20px+env(safe-area-inset-bottom))] z-40 inline-flex h-[46px] items-center gap-2 rounded-full bg-[#18181B] px-5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(24,24,27,0.28)] active:scale-95 transition cursor-pointer"
            >
              <MapIcon className="size-4" />
              <span>지도 보기</span>
            </button>
          )}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
