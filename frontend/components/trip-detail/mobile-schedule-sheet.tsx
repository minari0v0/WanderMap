"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import { Map as MapIcon, Plus } from "lucide-react"
import {
  ItineraryTimeline,
  type EnrichedPlace,
  type ItineraryTimelineProps,
} from "@/components/trip-detail/itinerary-timeline"
import type { ItineraryDayItem } from "@/lib/trip-service"

export const MOBILE_SNAP_PEEK = 0.32
export const MOBILE_SNAP_HALF = 0.56
export const MOBILE_SNAP_FULL = 0.90

const CARD_STEP_PX = 292 // 280px card + 12px gap
const COLLAPSED_MIN_PX = 84 // 핸들 + Day 탭 1줄만 남기고 지도 최대 노출
const PEEK_MIN_PX = 238
const PEEK_THRESHOLD_PX = 315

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

export interface MobileScheduleSheetProps
  extends Omit<ItineraryTimelineProps, "hideDayTabs" | "embedded"> {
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
  const [viewportH, setViewportH] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight || 844 : 844
  )

  const minPx = COLLAPSED_MIN_PX
  const peekPx = Math.max(PEEK_MIN_PX, Math.round(viewportH * MOBILE_SNAP_PEEK))
  const halfPx = Math.round(viewportH * MOBILE_SNAP_HALF)
  const maxPx = Math.round(viewportH * MOBILE_SNAP_FULL)

  const snapRatioToPx = (ratio: number | string | null): number => {
    const r = typeof ratio === "number" ? ratio : MOBILE_SNAP_HALF
    return Math.max(minPx, Math.min(maxPx, Math.round(viewportH * r)))
  }

  const [sheetHeightPx, setSheetHeightPx] = useState<number>(() => snapRatioToPx(snapPoint))
  const [isDragging, setIsDragging] = useState(false)
  const [isCarMouseDragging, setIsCarMouseDragging] = useState(false)

  const carouselRef = useRef<HTMLDivElement | null>(null)
  const dayTabsRef = useRef<HTMLDivElement | null>(null)
  const dayTabsDraggedRef = useRef(false)
  const isCarMouseDraggingRef = useRef(false)
  const progScrollRef = useRef(false)
  const progTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const justDraggedRef = useRef(false)

  // 포인터 드래그 상태 (터치 + 마우스 공용)
  const dragRef = useRef<{
    pointerId: number
    pointerType: string
    startX: number
    startY: number
    startHeight: number
    startScrollLeft: number
    lastY: number
    lastTime: number
    velocityY: number
    axis: "none" | "vertical" | "horizontal"
    allowHorizontal: boolean
  } | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") return
    const onResize = () => setViewportH(window.innerHeight || 844)
    window.addEventListener("resize", onResize)
    return () => window.removeEventListener("resize", onResize)
  }, [])

  // 외부에서 snapPoint가 변경되었을 때(예: 상세 열기, 기본값 초기화) 높이 동기화
  useEffect(() => {
    if (isDragging) return
    setSheetHeightPx(snapRatioToPx(snapPoint))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapPoint, viewportH])

  // 장소 상세 슬라이드가 열리면 자동으로 펼침 높이로 부드럽게 확장
  useEffect(() => {
    if (isDetailViewOpen && sheetHeightPx < maxPx - 20) {
      setSheetHeightPx(maxPx)
      onSnapPointChange(MOBILE_SNAP_FULL)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetailViewOpen])

  const isCollapsed = sheetHeightPx <= COLLAPSED_MIN_PX + 42
  const isPeek = !isCollapsed && sheetHeightPx <= Math.max(PEEK_THRESHOLD_PX, peekPx + 45)
  const isFull = sheetHeightPx >= maxPx - 36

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
    if (!isPeek || !activeId || !carouselRef.current || isCarMouseDraggingRef.current) return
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

  function beginDrag(e: React.PointerEvent, allowHorizontal: boolean) {
    if (e.button !== undefined && e.button !== 0) return
    dragRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType || "mouse",
      startX: e.clientX,
      startY: e.clientY,
      startHeight: sheetHeightPx,
      startScrollLeft: carouselRef.current?.scrollLeft ?? 0,
      lastY: e.clientY,
      lastTime: performance.now(),
      velocityY: 0,
      axis: allowHorizontal ? "none" : "vertical",
      allowHorizontal,
    }
    if (!allowHorizontal) {
      try {
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } catch {}
    }
  }

  function moveDrag(e: React.PointerEvent) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return

    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY

    if (d.axis === "none") {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return
      if (d.allowHorizontal && Math.abs(dx) >= Math.abs(dy)) {
        d.axis = "horizontal"
        isCarMouseDraggingRef.current = true
        setIsCarMouseDragging(true)
        if (carouselRef.current) {
          carouselRef.current.style.scrollSnapType = "none"
          carouselRef.current.scrollLeft = d.startScrollLeft - dx
        }
        try {
          ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
        } catch {}
        return
      }
      d.axis = "vertical"
      try {
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } catch {}
    }

    if (d.axis === "horizontal") {
      if (carouselRef.current) {
        carouselRef.current.scrollLeft = d.startScrollLeft - dx
      }
      return
    }

    if (d.axis !== "vertical") return

    if (Math.abs(dy) > 5 && !isDragging) {
      setIsDragging(true)
    }

    const now = performance.now()
    const dt = Math.max(1, now - d.lastTime)
    d.velocityY = (e.clientY - d.lastY) / dt // px/ms (음수면 위로 플릭, 양수면 아래로 플릭)
    d.lastY = e.clientY
    d.lastTime = now

    const rawH = d.startHeight - dy
    // 끝단(최소/최대) 넘겨 당길 때 네이티브 앱처럼 살짝 탄성(러버밴드) 저항 적용
    let nextH = rawH
    if (rawH < minPx) {
      nextH = minPx - Math.min(16, (minPx - rawH) * 0.22)
    } else if (rawH > maxPx) {
      nextH = maxPx + Math.min(18, (rawH - maxPx) * 0.22)
    }
    setSheetHeightPx(nextH)
  }

  function endDrag(e: React.PointerEvent) {
    const d = dragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    dragRef.current = null

    if (d.axis === "horizontal") {
      setIsDragging(false)
      isCarMouseDraggingRef.current = false
      setIsCarMouseDragging(false)
      if (Math.abs(e.clientX - d.startX) > 6) {
        justDraggedRef.current = true
        setTimeout(() => {
          justDraggedRef.current = false
        }, 120)
      }
      // 드래그 종료 시 가장 가까운 카드로 부드럽게 스냅
      if (carouselRef.current) {
        carouselRef.current.style.scrollSnapType = ""
        if (places.length > 0) {
          const idx = Math.max(
            0,
            Math.min(places.length - 1, Math.round(carouselRef.current.scrollLeft / CARD_STEP_PX))
          )
          progScrollRef.current = true
          carouselRef.current.scrollTo({ left: idx * CARD_STEP_PX, behavior: "smooth" })
          if (progTimerRef.current) clearTimeout(progTimerRef.current)
          progTimerRef.current = setTimeout(() => {
            progScrollRef.current = false
          }, 400)
          const target = places[idx]
          if (target && target.id !== activeId) {
            onHighlightPlace(target.id)
          }
        }
      }
      return
    }

    if (d.axis !== "vertical") {
      setIsDragging(false)
      return
    }

    const moved = Math.abs(e.clientY - d.startY) > 6
    setIsDragging(false)

    if (!moved) return

    justDraggedRef.current = true
    setTimeout(() => {
      justDraggedRef.current = false
    }, 120)

    const currentH = Math.max(minPx, Math.min(maxPx, d.startHeight - (e.clientY - d.startY)))

    // 네이버 지도식: 상단(full)과 최하단(Day 탭만 노출) 두 영역에서만 자석처럼 부드럽게 흡착, 중간은 자유 높이 유지
    let targetH = currentH
    if (d.velocityY < -0.55) {
      // 위로 빠르게 밀기
      targetH = currentH < peekPx - 20 ? peekPx : maxPx
    } else if (d.velocityY > 0.55) {
      // 아래로 빠르게 내리기
      targetH = currentH > halfPx + 40 ? peekPx : minPx
    } else {
      if (currentH <= minPx + 95) {
        targetH = minPx
      } else if (currentH >= maxPx - 110) {
        targetH = maxPx
      }
    }

    setSheetHeightPx(targetH)
    onSnapPointChange(Number((targetH / Math.max(1, viewportH)).toFixed(3)))
  }

  function handleHandleClick() {
    if (justDraggedRef.current) return
    const nextH = isCollapsed ? peekPx : isPeek ? halfPx : isFull ? halfPx : maxPx
    setSheetHeightPx(nextH)
    onSnapPointChange(Number((nextH / Math.max(1, viewportH)).toFixed(3)))
  }

  const dayTabsDragRef = useRef<{
    pointerId: number
    startX: number
    startScrollLeft: number
    moved: boolean
  } | null>(null)

  function handleDayTabsPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    if ((e.button !== undefined && e.button !== 0) || !dayTabsRef.current) return
    dayTabsDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startScrollLeft: dayTabsRef.current.scrollLeft,
      moved: false,
    }
  }

  function handleDayTabsPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dayTabsDragRef.current
    if (!d || d.pointerId !== e.pointerId || !dayTabsRef.current) return
    const dx = e.clientX - d.startX
    if (!d.moved && Math.abs(dx) > 5) {
      d.moved = true
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {}
    }
    if (d.moved) {
      dayTabsRef.current.scrollLeft = d.startScrollLeft - dx
    }
  }

  function handleDayTabsPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = dayTabsDragRef.current
    if (!d || d.pointerId !== e.pointerId) return
    dayTabsDragRef.current = null
    if (d.moved) {
      dayTabsDraggedRef.current = true
      setTimeout(() => {
        dayTabsDraggedRef.current = false
      }, 120)
    }
  }

  function handleCarouselScroll(e: React.UIEvent<HTMLDivElement>) {
    if (progScrollRef.current || isCarMouseDraggingRef.current || places.length === 0) return
    const el = e.currentTarget
    const isAtRightEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4
    const idx = isAtRightEnd
      ? places.length - 1
      : Math.max(0, Math.min(places.length - 1, Math.round(el.scrollLeft / CARD_STEP_PX)))
    const target = places[idx]
    if (target && target.id !== activeId) {
      onHighlightPlace(target.id)
    }
  }

  if (!open) return null

  const weekdayLabel = formatKoreanWeekday(dayDate) || `${activeDay}일차`

  return (
    <section
      aria-label="여행 일정 바텀 시트"
      style={{ height: `${Math.round(sheetHeightPx)}px` }}
      className={`lg:hidden fixed inset-x-0 bottom-0 z-30 flex flex-col rounded-t-[28px] bg-white shadow-[0_-10px_34px_rgba(24,24,27,0.14)] pb-[env(safe-area-inset-bottom)] ${
        isDragging
          ? ""
          : "transition-[height] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
      }`}
    >
      {/* 상단 드래그 가능 헤더 영역: 핸들 + Day 탭 (어디를 잡아도 스르륵 드래그 가능) */}
      <div
        onPointerDown={(e) => beginDrag(e, false)}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        className="shrink-0 touch-none select-none px-5 pt-1.5 pb-2 border-b border-[#E2E2DA]/70 bg-white rounded-t-[28px] cursor-grab active:cursor-grabbing"
      >
        <button
          type="button"
          onClick={handleHandleClick}
          aria-label={isFull ? "시트를 중간 높이로" : "시트를 더 펼치기"}
          className="flex w-full h-6 items-center justify-center cursor-grab active:cursor-grabbing"
        >
          <span className="h-[5px] w-10 rounded-full bg-[#D6D4CC]" />
        </button>

        {/* Day 탭 (수평 터치·마우스 드래그·휠 스크롤 통합 지원) */}
        <div
          ref={dayTabsRef}
          onPointerDown={handleDayTabsPointerDown}
          onPointerMove={handleDayTabsPointerMove}
          onPointerUp={handleDayTabsPointerUp}
          onPointerCancel={handleDayTabsPointerUp}
          onWheel={(e) => {
            if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && dayTabsRef.current) {
              dayTabsRef.current.scrollLeft += e.deltaY
            }
          }}
          className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1 touch-none cursor-grab active:cursor-grabbing"
        >
          {Array.from({ length: totalDays }, (_, i) => i + 1).map((dayNum) => {
            const dayObj = itineraryDays.find((d) => d.dayNumber === dayNum)
            const shortDate = formatShortMonthDay(dayObj?.date)
            const isActive = activeDay === dayNum
            return (
              <button
                key={dayNum}
                type="button"
                draggable={false}
                aria-pressed={isActive}
                onClick={() => {
                  if (dayTabsDraggedRef.current) return
                  onChangeDay(dayNum)
                }}
                className={`min-h-[40px] px-3.5 rounded-full border-[1.5px] text-[13px] font-black whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition cursor-pointer ${
                  isActive
                    ? "border-[#148466] bg-[#148466] text-white"
                    : "border-[#E2E2DA] bg-white text-[#3F3F46]"
                }`}
              >
                <span>Day {dayNum}</span>
                {shortDate && (
                  <span
                    className={`text-[11px] font-medium ${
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
          <div className="flex items-center gap-2 pt-1.5 pb-0.5 text-[12.5px] font-medium text-[#5F5F66]">
            <span className="font-black text-[#18181B]">{weekdayLabel}</span>
            <span>{places.length}곳</span>
            {dayDistanceSummary && (
              <>
                <span aria-hidden className="text-[#C9C7BF]">
                  ·
                </span>
                <span>총 직선 {dayDistanceSummary}</span>
              </>
            )}
          </div>
        )}
      </div>

      {/* 거의 닫힘(지도 최대 노출): 본문 숨김 */}
      {isCollapsed ? null : isPeek ? (
        <div
          onPointerDown={(e) => beginDrag(e, true)}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="flex-1 min-h-0 flex flex-col justify-start pt-2.5 pb-3 overflow-hidden"
        >
          {liveLegTarget && (
            <div className="mx-5 mb-2 flex items-center gap-2 rounded-[14px] bg-[#E9F6F0] px-3 py-1.5 shrink-0">
              <span className="relative size-2.5 shrink-0">
                <span className="absolute inset-0 animate-ping rounded-full bg-[#1A9E7A]/60" />
                <span className="absolute inset-0 rounded-full bg-[#148466]" />
              </span>
              <span className="truncate text-xs font-medium text-[#0F5A45]">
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
            timelineRest.readOnly ? (
              <div className="mx-5 rounded-2xl border border-dashed border-[#D6D4CC] bg-[#FBFBF9] px-4 py-5 text-center text-xs font-semibold text-[#71717A]">
                이 날은 아직 등록된 장소가 없어요.
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSheetHeightPx(maxPx)
                  onSnapPointChange(MOBILE_SNAP_FULL)
                  timelineRest.onOpenAddPlaceModal?.()
                }}
                className="mx-5 min-h-[56px] rounded-2xl border-[1.5px] border-dashed border-[#1A9E7A]/45 bg-[#F3FBF7] hover:bg-[#E9F6F0] active:scale-[0.99] px-4 py-3.5 inline-flex items-center justify-center gap-2 text-sm font-black text-[#148466] transition cursor-pointer"
              >
                <Plus className="size-4 shrink-0" />
                <span>장소 추가</span>
              </button>
            )
          ) : (
            <div
              ref={carouselRef}
              onScroll={handleCarouselScroll}
              onWheel={(e) => {
                if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && carouselRef.current) {
                  carouselRef.current.scrollLeft += e.deltaY
                }
              }}
              className={`flex gap-3 overflow-x-auto scroll-pl-5 px-5 py-0.5 no-scrollbar touch-none select-none ${
                isCarMouseDragging
                  ? "cursor-grabbing"
                  : "snap-x snap-mandatory cursor-grab"
              }`}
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
                    draggable={false}
                    onClick={() => {
                      if (justDraggedRef.current) return
                      onHighlightPlace(p.id)
                    }}
                    className={`w-[280px] shrink-0 snap-start rounded-[20px] border-[1.5px] px-4 py-3 text-left transition cursor-pointer flex flex-col gap-1.5 ${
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

                    <p className="truncate text-[16px] font-black tracking-tight text-[#18181B]">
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
        /* 중간 ~ 펼침: 기존 ItineraryTimeline 재사용 */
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
              setSheetHeightPx(maxPx)
              onSnapPointChange(MOBILE_SNAP_FULL)
            }}
            totalDays={totalDays}
            hideDayTabs
            embedded
          />
        </div>
      )}

      {/* 펼침일 때 지도로 돌아가는 플로팅 버튼 (하단 '+ 장소 추가' 바와 겹치지 않도록 위에 배치) */}
      {isFull && !isDetailViewOpen && (
        <button
          type="button"
          onClick={() => {
            setSheetHeightPx(peekPx)
            onSnapPointChange(MOBILE_SNAP_PEEK)
          }}
          className={`fixed left-1/2 -translate-x-1/2 z-40 inline-flex h-[44px] items-center gap-2 rounded-full bg-[#18181B] px-5 text-sm font-bold text-white shadow-[0_10px_24px_rgba(24,24,27,0.28)] active:scale-95 transition cursor-pointer ${
            timelineRest.readOnly
              ? "bottom-[calc(20px+env(safe-area-inset-bottom))]"
              : "bottom-[calc(86px+env(safe-area-inset-bottom))]"
          }`}
        >
          <MapIcon className="size-4" />
          <span>지도 보기</span>
        </button>
      )}
    </section>
  )
}
