"use client"

import React from "react"
import { Sparkles, X } from "lucide-react"
import type { Place } from "@/lib/trip-data"

export interface RecommendedDay {
  dayNumber: number
  dateLabel: string
  theme: string
  places: {
    id: string
    name: string
    category: string
    address: string
    memo: string
    estimatedTime?: string
    durationMinutes?: number
  }[]
}

export interface AiRecommendModalProps {
  isOpen: boolean
  onClose: () => void
  destination?: string
  recommendedDays?: RecommendedDay[]
  onApplyAll?: (places: Place[]) => void
  onApplySelected?: (selectedPlaces: Place[]) => void
}

export function AiRecommendModal({
  isOpen,
  onClose,
  destination = "여행지",
}: AiRecommendModalProps) {
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-3xl border border-[#E2E2DA] bg-white shadow-2xl overflow-hidden text-[#18181B] animate-in zoom-in-95 duration-200">
        <div className="p-5 border-b border-[#E2E2DA] flex items-center justify-between bg-[#FBFBF9]">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#ECECE6] text-[#71717A]">
              <Sparkles className="size-4.5" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-extrabold text-[#18181B]">
                  AI 동선 추천
                </h3>
                <span className="rounded-full bg-[#ECECE6] px-2 py-0.5 text-[11px] font-bold text-[#6B6B72]">
                  준비 중
                </span>
              </div>
              <p className="text-xs text-[#6B6B72]">{destination} 맞춤 코스</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex size-9 items-center justify-center rounded-full hover:bg-slate-100 transition text-[#6B6B72] cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="p-6 text-center space-y-3">
          <p className="text-sm font-bold text-[#27272A]">
            AI 일정 추천 기능을 준비하고 있어요
          </p>
          <p className="text-xs text-[#6B6B72] leading-relaxed">
            실제 Google Places 좌표와 장소 정보를 확인해 정확한 동선을 추천할 수 있도록
            연동을 준비 중입니다.
          </p>
        </div>

        <div className="px-5 py-4 border-t border-[#E2E2DA] bg-[#FBFBF9] flex items-center justify-end gap-2">
          <button
            type="button"
            disabled
            className="px-3.5 py-2 rounded-xl border border-[#E2E2DA] bg-[#F4F4F0] text-[#9CA3AF] font-bold text-xs cursor-not-allowed whitespace-nowrap"
          >
            추천 적용 (준비 중)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#18181B] text-white hover:bg-zinc-800 font-bold text-xs transition cursor-pointer whitespace-nowrap"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  )
}
