"use client"

import React, { useState } from "react"
import {
  MapPin,
  Clock,
  Plus,
  ThumbsUp,
  ThumbsDown,
  Trash2,
  FileText,
  ChevronRight,
  X,
  Check,
} from "lucide-react"
import type { Place } from "@/lib/trip-data"
import type {
  UpdatePlaceDiaryPayload,
  TripMemberItem,
  TripExpenseSummaryResponse,
  CreateExpensePayload,
  PlaceVoterItem,
} from "@/lib/trip-service"
import { PlaceDiaryPanel } from "@/components/trip-detail/place-diary-panel"
import { DayExpenseBar } from "@/components/trip-detail/day-expense-bar"
import { TimePicker } from "@/components/ui/time-picker"
import { showToast } from "@/components/ui/system-alert"
import {
  computeLegDistances,
  computeTotalDistanceLabel,
} from "@/lib/distance"

export interface EnrichedPlace extends Place {
  numericId?: number
  dayNumber?: number
  memo?: string
  rating?: number | null
  review?: string
  photos?: string[]
  myVote?: "UP" | "DOWN" | null
  voters?: PlaceVoterItem[]
}

export interface ItineraryTimelineProps {
  places: EnrichedPlace[]
  activeId: string | null
  activeDay: number
  onChangeDay: (day: number) => void
  dayDate?: string
  isDetailViewOpen?: boolean
  detailTab?: "info" | "diary"
  onChangeDetailTab?: (tab: "info" | "diary") => void
  onSelectPlace: (id: string) => void
  onCloseDetailView: () => void
  onVote: (id: string, dir: "up" | "down") => void
  onOpenAddPlaceModal?: () => void
  onAddPlaceSubmit?: (data: {
    name: string
    category: string
    address: string
    time: string
  }) => Promise<void> | void
  onUpdatePlaceDiary?: (placeId: string, payload: UpdatePlaceDiaryPayload) => Promise<void>
  onMovePlaceToDay?: (placeId: string, targetDayNumber: number) => Promise<void>
  onDeletePlace?: (placeId: string) => Promise<void>
  expenseSummary?: TripExpenseSummaryResponse | null
  tripMembers?: TripMemberItem[]
  currentUserId?: number
  onAddExpense?: (payload: CreateExpensePayload) => Promise<void> | void
  onDeleteExpense?: (expenseId: number) => Promise<void> | void
  readOnly?: boolean
  guestMode?: "unauthenticated" | "non-member" | null
  isJoining?: boolean
  onGuestLogin?: () => void
  onGuestJoin?: () => void
  totalDays?: number
  hideDayTabs?: boolean
  embedded?: boolean
}

const PLACE_CATEGORIES = ["맛집", "카페 · 디저트", "관광 · 명소", "숙소", "쇼핑"]

function formatKoreanDateWithWeekday(dateStr?: string): string {
  if (!dateStr) return ""
  const parts = dateStr.split("-")
  if (parts.length !== 3) return dateStr
  const y = Number(parts[0])
  const m = Number(parts[1])
  const d = Number(parts[2])
  const dateObj = new Date(y, m - 1, d)
  if (isNaN(dateObj.getTime())) return dateStr
  const weekdays = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"]
  return `${m}월 ${d}일 ${weekdays[dateObj.getDay()]}`
}

export function ItineraryTimeline({
  places,
  activeId,
  activeDay,
  onChangeDay,
  dayDate,
  isDetailViewOpen = false,
  detailTab = "diary",
  onChangeDetailTab,
  onSelectPlace,
  onCloseDetailView,
  onVote,
  onOpenAddPlaceModal,
  onAddPlaceSubmit,
  onUpdatePlaceDiary,
  onMovePlaceToDay,
  onDeletePlace,
  expenseSummary,
  tripMembers,
  currentUserId,
  onAddExpense,
  onDeleteExpense,
  readOnly = false,
  guestMode = null,
  isJoining = false,
  onGuestLogin,
  onGuestJoin,
  totalDays = 3,
  hideDayTabs = false,
  embedded = false,
}: ItineraryTimelineProps) {
  const [isEditMode, setIsEditMode] = useState(false)
  const [openTimePlaceId, setOpenTimePlaceId] = useState<string | null>(null)
  const [isExpenseOpen, setIsExpenseOpen] = useState(false)
  const [preselectedExpensePlaceId, setPreselectedExpensePlaceId] = useState<number | null>(null)

  // 하단 장소 직접 추가 폼 상태
  const [isAddingPlace, setIsAddingPlace] = useState(false)
  const [newPlaceName, setNewPlaceName] = useState("")
  const [newPlaceAddress, setNewPlaceAddress] = useState("")
  const [newPlaceTime, setNewPlaceTime] = useState("14:00")
  const [newPlaceCategory, setNewPlaceCategory] = useState(PLACE_CATEGORIES[0])

  const formattedDate = formatKoreanDateWithWeekday(dayDate)
  const selectedPlace = places.find((p) => p.id === activeId) || places[0] || null
  const showDetailSlide = Boolean(isDetailViewOpen && selectedPlace)
  const currentDayExpense =
    expenseSummary?.days?.find((d) => d.dayNumber === activeDay) || null
  const legDistanceLabels = computeLegDistances(places)
  const totalDistanceLabel = computeTotalDistanceLabel(places)

  function handleToggleEditMode() {
    setIsEditMode((prev) => {
      const next = !prev
      if (!next) {
        // 상위 '편집 완료' 클릭 시 열려 있던 하위 시간 피커도 즉시 취소 및 비활성화
        setOpenTimePlaceId(null)
      }
      return next
    })
  }

  async function handleInlineTimeChange(placeId: string, nextTime: string) {
    if (readOnly) {
      showToast("로그인이 필요한 기능입니다.", "warning")
      return
    }
    setOpenTimePlaceId(null)
    if (onUpdatePlaceDiary) {
      await onUpdatePlaceDiary(placeId, { expectedVisitTime: nextTime })
    }
  }

  async function handleCreateNewPlace(e: React.FormEvent) {
    e.preventDefault()
    if (!newPlaceName.trim() || !onAddPlaceSubmit) return
    await onAddPlaceSubmit({
      name: newPlaceName.trim(),
      category: newPlaceCategory,
      address: newPlaceAddress.trim(),
      time: newPlaceTime || "14:00",
    })
    setNewPlaceName("")
    setNewPlaceAddress("")
    setIsAddingPlace(false)
  }

  return (
    <div
      className={`flex-1 flex flex-col bg-white overflow-hidden text-[#18181B] ${
        embedded ? "" : "rounded-2xl border border-[#E2E2DA] shadow-xs"
      }`}
    >
      {/* 좌우 슬라이드 컨테이너: [좌측 50%: 일정 장소 리스트] ↔ [우측 50%: 선택한 장소 상세 및 마크다운 기록] */}
      <div
        className={`flex w-[200%] h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform ${
          showDetailSlide ? "-translate-x-1/2" : "translate-x-0"
        }`}
      >
        {/* =================================================================
            SLIDE 1: 일자 탭 + 시간순 장소 리스트 뷰
           ================================================================= */}
        <div className="w-1/2 h-full flex flex-col overflow-hidden">
          {/* 1. 상단: Day 탭 바 */}
          <div
            className={`px-4 border-b border-[#E2E2DA] bg-[#FBFBF9] shrink-0 ${
              hideDayTabs ? "py-2" : "pt-3.5 pb-3"
            }`}
          >
            {!hideDayTabs && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {Array.from({ length: totalDays }, (_, i) => i + 1).map((day) => (
                  <button
                    key={day}
                    type="button"
                    onClick={() => {
                      onChangeDay(day)
                      setOpenTimePlaceId(null)
                      setIsEditMode(false)
                    }}
                    className={`px-4 py-2 rounded-xl text-sm font-extrabold transition shrink-0 cursor-pointer ${
                      activeDay === day
                        ? "bg-[#1A9E7A] text-white shadow-xs"
                        : "bg-white border border-[#E2E2DA] text-[#52525B] hover:border-[#1A9E7A]/50 hover:text-[#18181B]"
                    }`}
                  >
                    Day {day}
                  </button>
                ))}
              </div>
            )}

            {/* 서브 라인: 선택된 일자의 날짜/요일 & 우측 편집 토글 */}
            <div
              className={`flex items-center justify-between ${
                hideDayTabs ? "" : "mt-3 pt-2.5 border-t border-[#E2E2DA]/60"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                <span className="text-[15px] font-black text-[#18181B]">
                  {formattedDate || `${activeDay}일차`}
                </span>
                <span className="rounded-md bg-[#F4F4F0] px-2 py-0.5 text-[11px] font-bold text-[#71717A]">
                  {places.length}곳
                </span>
                {totalDistanceLabel && (
                  <span className="text-[11px] font-bold text-[#5F5F66]">
                    · 총 직선 {totalDistanceLabel}
                  </span>
                )}
              </div>

              {!readOnly && !isExpenseOpen && places.length > 0 && (
                <button
                  type="button"
                  onClick={handleToggleEditMode}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    isEditMode
                      ? "bg-[#18181B] text-white"
                      : "text-[#52525B] hover:bg-slate-200/60 hover:text-[#18181B]"
                  }`}
                >
                  {isEditMode ? "편집 완료" : "일정 편집"}
                </button>
              )}
            </div>
          </div>

          {/* 1.5 일자별 지출 요약 바 (멤버에게만 노출) */}
          {!readOnly && (
          <DayExpenseBar
            activeDay={activeDay}
            daySummary={currentDayExpense}
            dayPlaces={places
              .filter((p) => /^\d+$/.test(p.id))
              .map((p, idx) => ({
                id: Number(p.id),
                order: p.order || idx + 1,
                name: p.name,
              }))}
            initialSelectedPlaceId={preselectedExpensePlaceId}
            onClearInitialPlace={() => setPreselectedExpensePlaceId(null)}
            tripTotalAmount={expenseSummary?.tripTotalAmount ?? 0}
            tripTotalsByCurrency={expenseSummary?.tripTotalsByCurrency}
            members={tripMembers}
            currentUserId={currentUserId}
            readOnly={readOnly}
            isOpen={isExpenseOpen}
            onToggleOpen={() => {
              setIsExpenseOpen((prev) => {
                const next = !prev
                if (next) {
                  setOpenTimePlaceId(null)
                  setIsEditMode(false)
                }
                return next
              })
            }}
            onAddExpense={onAddExpense}
            onDeleteExpense={onDeleteExpense}
          />
          )}

          {/* 2. 장소 카드 리스트 (지출 화면이 닫혀 있을 때만 표시) */}
          {!isExpenseOpen && (
          <>
          <div className="flex-1 overflow-y-auto px-4 py-4 custom-scrollbar bg-[#FBFBF9]">
            {places.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <p className="text-base font-extrabold text-[#52525B]">
                  아직 등록된 장소가 없습니다
                </p>
                <p className="text-sm font-medium text-[#8A8A93]">
                  아래 [+ 장소 추가] 버튼을 눌러 일정을 채워보세요.
                </p>
              </div>
            ) : (
              <div className="relative space-y-3">
                {places.map((place, idx) => {
                  const isActive = activeId === place.id
                  const isLast = idx === places.length - 1
                  const hasDiaryNote =
                    Boolean(place.memo?.trim()) ||
                    Boolean(place.review?.trim()) ||
                    (place.photos && place.photos.length > 0)

                  const distFromPrev = legDistanceLabels[idx]

                  return (
                    <React.Fragment key={place.id}>
                      {idx > 0 && distFromPrev && (
                        <div className="flex items-center gap-3 h-7 -my-1.5">
                          <div className="flex w-[52px] shrink-0 justify-center h-full">
                            <span
                              aria-hidden
                              className="w-px h-full border-l-2 border-dashed border-[#CFE3DA]"
                            />
                          </div>
                          <span className="rounded-lg bg-[#F4F3EE] px-2.5 py-0.5 text-[11px] font-bold text-[#4F4F56]">
                            직선 {distFromPrev}
                          </span>
                        </div>
                      )}
                      <div className="relative flex items-stretch gap-3">
                      {/* 좌측 타임라인 레일: 시간 + 밀크 말차 순번 배지 + 세로 연결선 */}
                      <div className="flex w-[52px] shrink-0 flex-col items-center pt-3">
                        <span
                          className={`text-[13px] font-black tabular-nums tracking-tight ${
                            isActive ? "text-[#1E7A5C]" : "text-[#4B5551]"
                          }`}
                        >
                          {place.time || "14:00"}
                        </span>
                        <span
                          className={`mt-1.5 flex size-6 items-center justify-center rounded-full text-[11px] font-black transition ${
                            isActive
                              ? "bg-[#2E8B6E] text-white shadow-2xs"
                              : "bg-[#E8F2EC] text-[#2A6F58]"
                          }`}
                        >
                          {idx + 1}
                        </span>
                        {!isLast && (
                          <span
                            aria-hidden
                            className="mt-1.5 w-px flex-1 border-l border-dashed border-[#D6E3DC]"
                          />
                        )}
                      </div>

                      {/* 우측 장소 카드: 부드러운 밀크 말차 파스텔 선택 강조 */}
                      <div
                        onClick={() => {
                          setOpenTimePlaceId(null)
                          onSelectPlace(place.id)
                        }}
                        className={`group flex-1 min-w-0 cursor-pointer rounded-2xl border px-4 py-3.5 transition-all ${
                          isActive
                            ? "bg-[#F3F9F5] border-[#9FD3BC] shadow-xs"
                            : "bg-white border-[#E6E6DF] hover:border-[#BFDCD0] shadow-2xs"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <h4 className="truncate text-[15px] font-black text-[#18181B] group-hover:text-[#1A9E7A] transition">
                                {place.name}
                              </h4>
                              {hasDiaryNote && (
                                <FileText className="size-3.5 shrink-0 text-[#1A9E7A]" />
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-xs font-medium text-[#71717A]">
                              {place.address || "위치 미지정"}
                            </p>
                          </div>

                          {/* 편집 모드일 때만 시간 피커 + 삭제 버튼 노출 */}
                          {isEditMode && !readOnly ? (
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <TimePicker
                                value={place.time || "14:00"}
                                onChange={(nextTime) => handleInlineTimeChange(place.id, nextTime)}
                                disabled={false}
                                open={openTimePlaceId === place.id}
                                onOpenChange={(nextOpen) =>
                                  setOpenTimePlaceId(nextOpen ? place.id : null)
                                }
                                align="right"
                                direction="down"
                                size="sm"
                              />
                              <button
                                type="button"
                                onClick={() => onDeletePlace?.(place.id)}
                                className="p-1.5 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 transition cursor-pointer"
                                title="장소 삭제"
                              >
                                <Trash2 className="size-3.5" />
                              </button>
                            </div>
                          ) : (
                            <ChevronRight className="mt-1 size-4 shrink-0 text-[#A1A1AA] group-hover:translate-x-0.5 group-hover:text-[#18181B] transition" />
                          )}
                        </div>

                        {/* 하단 미니멀 투표 아이콘 바 (문구 제거, 아이콘 + 숫자만) */}
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label="찬성"
                            onClick={(e) => {
                              e.stopPropagation()
                              onVote(place.id, "up")
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition cursor-pointer ${
                              place.myVote === "UP"
                                ? "bg-[#EDFAF4] text-[#148466] ring-1 ring-[#1A9E7A]/40"
                                : "bg-[#F4F4F0] text-[#52525B] hover:bg-[#EAEAE2]"
                            }`}
                          >
                            <ThumbsUp className="size-3" />
                            <span className="tabular-nums">{place.votesUp}</span>
                          </button>

                          <button
                            type="button"
                            aria-label="반대"
                            onClick={(e) => {
                              e.stopPropagation()
                              onVote(place.id, "down")
                            }}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition cursor-pointer ${
                              place.myVote === "DOWN"
                                ? "bg-rose-50 text-rose-600 ring-1 ring-rose-300"
                                : "bg-[#F4F4F0] text-[#71717A] hover:bg-[#EAEAE2]"
                            }`}
                          >
                            <ThumbsDown className="size-3" />
                            <span className="tabular-nums">{place.votesDown}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                    </React.Fragment>
                  )
                })}
              </div>
            )}
          </div>

          {/* 3. 하단: 장소 추가 버튼 (모달 오픈 우선, 폴백으로 인라인 폼 유지) */}
          {(onOpenAddPlaceModal || onAddPlaceSubmit) && (
            <div className="p-3.5 border-t border-[#E2E2DA] bg-white shrink-0">
              {!onOpenAddPlaceModal && isAddingPlace && !readOnly ? (
                <form onSubmit={handleCreateNewPlace} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[#18181B]">
                      Day {activeDay} 새 장소 추가 (시간순 자동 배치)
                    </span>
                    <button
                      type="button"
                      onClick={() => setIsAddingPlace(false)}
                      className="text-[#8A8A93] hover:text-[#18181B] cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                  <input
                    type="text"
                    value={newPlaceName}
                    onChange={(e) => setNewPlaceName(e.target.value)}
                    placeholder="장소명 입력 (예: 도톤보리, 런던베이글)"
                    className="w-full rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] focus:bg-white px-3.5 py-2.5 text-sm font-bold outline-none focus:border-[#1A9E7A]"
                    autoFocus
                    required
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={newPlaceAddress}
                      onChange={(e) => setNewPlaceAddress(e.target.value)}
                      placeholder="위치 / 주소 (선택)"
                      className="flex-1 min-w-0 rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] focus:bg-white px-3 py-2 text-xs font-medium outline-none focus:border-[#1A9E7A]"
                    />
                    <TimePicker
                      value={newPlaceTime}
                      onChange={(nextTime) => setNewPlaceTime(nextTime)}
                      align="right"
                      direction="up"
                      size="md"
                    />
                  </div>
                  <div className="flex items-center gap-2 pt-0.5">
                    <select
                      value={newPlaceCategory}
                      onChange={(e) => setNewPlaceCategory(e.target.value)}
                      className="rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] px-3 py-2 text-xs font-bold text-[#27272A] outline-none"
                    >
                      {PLACE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="flex-1 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] py-2 text-xs sm:text-sm font-extrabold text-white transition cursor-pointer"
                    >
                      추가하기
                    </button>
                  </div>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (readOnly) {
                      showToast("로그인이 필요한 기능입니다.", "warning")
                      return
                    }
                    if (onOpenAddPlaceModal) {
                      onOpenAddPlaceModal()
                      return
                    }
                    setIsAddingPlace(true)
                  }}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-[#D4D4CD] hover:border-[#1A9E7A] hover:bg-[#EDFAF4]/40 text-sm font-extrabold text-[#27272A] hover:text-[#1A9E7A] transition cursor-pointer"
                >
                  <Plus className="size-4" />
                  <span>장소 추가</span>
                </button>
              )}
            </div>
          )}
          </>
          )}
        </div>

        {/* =================================================================
            SLIDE 2: 선택한 장소 상세 [장소 정보 | 기록] 뷰 (리스트에서 옆으로 부드럽게 전환됨)
           ================================================================= */}
        <div className="w-1/2 h-full flex flex-col overflow-hidden">
          <PlaceDiaryPanel
            place={selectedPlace}
            dayNumber={activeDay}
            readOnly={readOnly}
            guestMode={guestMode}
            isJoining={isJoining}
            onGuestLogin={onGuestLogin}
            onGuestJoin={onGuestJoin}
            activeTab={detailTab}
            onChangeTab={onChangeDetailTab}
            onBackToList={onCloseDetailView}
            onVote={onVote}
            onSaveDiary={onUpdatePlaceDiary}
            totalDays={totalDays}
            onMovePlaceToDay={onMovePlaceToDay}
            onAddExpenseForPlace={(placeId) => {
              onCloseDetailView()
              setPreselectedExpensePlaceId(placeId)
              setIsExpenseOpen(true)
              setOpenTimePlaceId(null)
              setIsEditMode(false)
            }}
          />
        </div>
      </div>
    </div>
  )
}
