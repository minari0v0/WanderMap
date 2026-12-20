"use client"

import React, { useState, useEffect } from "react"
import { useRouter } from "next/navigation"
import {
  MapPin,
  Calendar,
  ArrowRight,
  SlidersHorizontal,
  PenLine,
} from "lucide-react"
import { tripService } from "@/lib/trip-service"
import type { UserResponse } from "@/lib/auth-service"
import { DateRangePicker, parseDateRangeInfo } from "@/components/ui/date-range-picker"

export interface AiPromptHubProps {
  currentUser: UserResponse
  onOpenManualModal?: (preset?: { destination?: string; startDate?: string; endDate?: string }) => void
}

const GUIDE_PHRASES = [
  "설렌 마음 그대로 계획해볼까요?",
  "이번에는 어디로 떠나볼까요?",
  "우리만의 완벽한 여행 지도를 그려보세요",
]

const QUICK_DESTINATIONS = ["오사카", "제주도", "도쿄", "후쿠오카", "교토", "타이베이"]

export function AiPromptHub({ currentUser, onOpenManualModal }: AiPromptHubProps) {
  const router = useRouter()

  const [guidePhrase, setGuidePhrase] = useState(GUIDE_PHRASES[0])
  useEffect(() => {
    const randomIndex = Math.floor(Math.random() * GUIDE_PHRASES.length)
    setGuidePhrase(GUIDE_PHRASES[randomIndex])
  }, [])

  // 상단 일반 생성 폼 상태
  const [destination, setDestination] = useState("")
  const [startDate, setStartDate] = useState("")
  const [endDate, setEndDate] = useState("")
  const [showDatePicker, setShowDatePicker] = useState(false)

  // 로딩 상태
  const [isSubmittingNormal, setIsSubmittingNormal] = useState(false)

  // 1. 일반 일정 간편 생성 (상단 '시작하기' 버튼)
  async function handleNormalCreate(e: React.FormEvent) {
    e.preventDefault()
    const targetDest = destination.trim()
    if (!targetDest || isSubmittingNormal) return

    setIsSubmittingNormal(true)
    try {
      const range = parseDateRangeInfo(startDate, endDate)
      const durationText = range?.duration ? ` ${range.duration}` : ""
      const tripTitle = `${targetDest}${durationText} 여행`

      const finalStartDate = startDate || "2026-10-24"
      const finalEndDate = endDate || "2026-10-27"

      const newTrip = await tripService.createTrip({
        title: tripTitle,
        destination: targetDest,
        startDate: finalStartDate,
        endDate: finalEndDate,
        userId: currentUser.id,
      })

      window.dispatchEvent(new Event("wandermap:trips-updated"))
      router.push(`/trips/${newTrip.inviteCode || newTrip.id}`)
    } catch (err) {
      console.error("일반 일정 생성 오류:", err)
      alert("여행 생성 중 오류가 발생했습니다. 다시 시도해 주세요.")
      setIsSubmittingNormal(false)
    }
  }

  const rangeInfo = parseDateRangeInfo(startDate, endDate)

  return (
    <div className="relative flex flex-col items-center justify-center h-full w-full max-w-3xl mx-auto px-4 sm:px-6 select-none">
      {/* 1. 메인 헤드라인 */}
      <div className="text-center mb-8 px-2">
        <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-[#18181B] leading-tight">
          {guidePhrase}
        </h1>
      </div>

      {/* 2. 통합 플래너 카드 (달력 팝오버가 잘리지 않도록 overflow-visible 유지) */}
      <div className="relative w-full rounded-3xl border border-[#E2E2DA] bg-white/95 backdrop-blur-xl shadow-[0_20px_50px_rgb(26,158,122,0.08)]">
        {/* =================================================================
            [상단 영역] 일반 일정 생성 (목적지 + 날짜 + 간편 시작 / 상세 생성)
           ================================================================= */}
        <div className="p-5 sm:p-6 space-y-4">
          <form
            onSubmit={handleNormalCreate}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
          >
            {/* 목적지 입력 */}
            <div className="flex-1 flex items-center gap-3 h-14 px-4 rounded-2xl bg-[#F7F7F2] border border-[#E2E2DA] focus-within:bg-white focus-within:border-[#1A9E7A] focus-within:ring-3 focus-within:ring-[#1A9E7A]/10 transition">
              <MapPin className="size-5 text-[#1A9E7A] shrink-0" />
              <input
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="어디로 떠나시나요?"
                className="w-full bg-transparent outline-none text-base text-[#18181B] placeholder:text-[#8A8A93] font-bold"
              />
            </div>

            {/* 날짜 선택 */}
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShowDatePicker(!showDatePicker)}
                className={`w-full sm:w-auto flex items-center justify-between gap-2.5 h-14 px-4 min-w-[200px] rounded-2xl border text-base transition cursor-pointer ${
                  startDate && endDate
                    ? "bg-[#EDFAF4]/70 border-[#1A9E7A] text-[#18181B] font-bold"
                    : "bg-[#F7F7F2] border-[#E2E2DA] text-[#52525B] hover:border-[#1A9E7A]/60 font-semibold"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Calendar className="size-5 text-[#1A9E7A] shrink-0" />
                  {rangeInfo ? (
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm sm:text-[15px] text-[#18181B]">
                        {rangeInfo.text}
                      </span>
                      {rangeInfo.duration && (
                        <span className="px-2 py-0.5 rounded-full bg-[#1A9E7A] text-white text-xs font-extrabold shrink-0">
                          {rangeInfo.duration}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[15px] text-[#6B6B72]">날짜 선택</span>
                  )}
                </div>
              </button>

              <DateRangePicker
                isOpen={showDatePicker}
                onClose={() => setShowDatePicker(false)}
                startDate={startDate}
                endDate={endDate}
                onSelectRange={(start, end) => {
                  setStartDate(start)
                  setEndDate(end)
                }}
              />
            </div>

            {/* 일반 생성 버튼 그룹: [시작하기 (간편 생성)] + [상세 생성 (모달)] */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="submit"
                disabled={isSubmittingNormal || !destination.trim()}
                className="flex-1 sm:flex-initial flex items-center justify-center gap-1.5 h-14 px-5 rounded-2xl bg-[#1A9E7A] hover:bg-[#158063] text-white font-extrabold text-base shadow-md shadow-[#1A9E7A]/25 transition disabled:opacity-35 disabled:shadow-none cursor-pointer"
              >
                <span>{isSubmittingNormal ? "생성 중..." : "시작하기"}</span>
                <ArrowRight className="size-4.5" />
              </button>

              {onOpenManualModal && (
                <button
                  type="button"
                  onClick={() => onOpenManualModal({ destination, startDate, endDate })}
                  className="flex items-center justify-center gap-1.5 h-14 px-4 rounded-2xl border border-[#E2E2DA] bg-white hover:bg-[#F7F7F2] hover:border-[#1A9E7A] text-[#27272A] hover:text-[#1A9E7A] font-bold text-sm sm:text-[15px] transition cursor-pointer"
                  title="여행 제목과 세부 일정을 직접 입력하여 생성"
                >
                  <SlidersHorizontal className="size-4 text-[#1A9E7A]" />
                  <span>상세 생성</span>
                </button>
              )}
            </div>
          </form>

          {/* 인기 여행지 칩 */}
          <div className="flex items-center gap-2 flex-wrap">
            {QUICK_DESTINATIONS.map((city) => {
              const isSelected = destination.trim() === city
              return (
                <button
                  key={city}
                  type="button"
                  onClick={() => setDestination(isSelected ? "" : city)}
                  className={`px-3.5 py-1.5 rounded-xl text-sm font-bold transition cursor-pointer ${
                    isSelected
                      ? "bg-[#1A9E7A] text-white shadow-xs"
                      : "bg-[#F7F7F2] hover:bg-[#EDFAF4] text-[#52525B] hover:text-[#1A9E7A]"
                  }`}
                >
                  {city}
                </button>
              )
            })}
          </div>
        </div>

        {/* =================================================================
            [하단 영역] AI 일정 추천 (실제 Gemini + Places 연동 전까지 준비 중 안내)
           ================================================================= */}
        <div className="rounded-b-3xl border-t border-[#E2E2DA]/80 bg-[#FAFAF7]/90 px-5 sm:px-6 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#F0F0EA] text-[#8A8A93]">
                <PenLine className="size-4" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-extrabold text-[#71717A]">
                    AI 일정 추천
                  </span>
                  <span className="rounded-full bg-[#ECECE6] px-2 py-0.5 text-[11px] font-bold text-[#6B6B72] whitespace-nowrap">
                    준비 중
                  </span>
                </div>
                <p className="text-xs font-medium text-[#8A8A93] mt-0.5">
                  실제 지도 좌표와 연동되는 AI 동선 추천을 준비하고 있어요.
                </p>
              </div>
            </div>

            <button
              type="button"
              disabled
              className="shrink-0 whitespace-nowrap rounded-xl border border-[#E2E2DA] bg-[#F4F4F0] px-3.5 py-2 text-xs font-bold text-[#9CA3AF] cursor-not-allowed"
            >
              준비 중
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
