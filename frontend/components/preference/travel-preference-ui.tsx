"use client"

import React, { useEffect, useState } from "react"
import {
  Ban,
  CakeSlice,
  Camera,
  Coffee,
  Compass,
  Flame,
  Loader2,
  Moon,
  Mountain,
  Palette,
  ShoppingBag,
  Sparkles,
  Trees,
  Utensils,
  Wine,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react"
import {
  authService,
  type UserTravelPreference,
  type UserTravelPreferencePayload,
} from "@/lib/auth-service"
import { showToast } from "@/components/ui/system-alert"

export interface TagOption {
  value: string
  label: string
  icon: LucideIcon
}

export const PACE_OPTIONS: {
  value: "RELAXED" | "BALANCED" | "PACKED"
  label: string
  desc: string
  icon: LucideIcon
}[] = [
  { value: "RELAXED", label: "여유롭게", desc: "하루 2~3곳, 느긋한 일정", icon: Coffee },
  { value: "BALANCED", label: "적당히", desc: "핵심 명소 + 휴식 균형", icon: Compass },
  { value: "PACKED", label: "알차게", desc: "아침부터 밤까지 풀코스", icon: Zap },
]

export const FOOD_OPTIONS: TagOption[] = [
  { value: "로컬맛집", label: "로컬맛집", icon: Utensils },
  { value: "카페투어", label: "카페투어", icon: Coffee },
  { value: "디저트", label: "디저트", icon: CakeSlice },
  { value: "야시장·길거리", label: "야시장·길거리", icon: Flame },
  { value: "파인다이닝", label: "파인다이닝", icon: Sparkles },
  { value: "술·이자카야", label: "술·이자카야", icon: Wine },
]

export const ACTIVITY_OPTIONS: TagOption[] = [
  { value: "자연·힐링", label: "자연·힐링", icon: Trees },
  { value: "쇼핑", label: "쇼핑", icon: ShoppingBag },
  { value: "전시·문화", label: "전시·문화", icon: Palette },
  { value: "사진·인생샷", label: "사진·인생샷", icon: Camera },
  { value: "야경·산책", label: "야경·산책", icon: Moon },
  { value: "액티비티", label: "액티비티", icon: Mountain },
]

const ICON_BY_TAG: Record<string, LucideIcon> = Object.fromEntries(
  [...FOOD_OPTIONS, ...ACTIVITY_OPTIONS].map((o) => [o.value, o.icon])
)

export function getPaceMeta(pace?: string | null) {
  return PACE_OPTIONS.find((p) => p.value === (pace || "BALANCED").toUpperCase()) ?? PACE_OPTIONS[1]
}

export function TravelPreferenceChips({
  preference,
  compact = false,
}: {
  preference: UserTravelPreference
  compact?: boolean
}) {
  const paceMeta = getPaceMeta(preference.travelPace)
  const PaceIcon = paceMeta.icon
  const allTags = [
    ...(preference.foodCategories || []),
    ...(preference.activityTypes || []),
  ]
  const visibleTags = compact ? allTags.slice(0, 5) : allTags
  const overflowCount = compact ? Math.max(0, allTags.length - visibleTags.length) : 0

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-lg border border-[#1A9E7A]/30 bg-[#EDFAF4] px-2 py-1 text-[11px] font-extrabold text-[#148466]">
          <PaceIcon className="size-3 shrink-0" />
          <span>{paceMeta.label}</span>
        </span>
        {visibleTags.map((tag) => {
          const TagIcon = ICON_BY_TAG[tag] ?? Compass
          return (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2E2DA] bg-[#F8F8F6] px-2 py-1 text-[11px] font-bold text-[#3F3F46]"
            >
              <TagIcon className="size-3 shrink-0 text-[#1A9E7A]" />
              <span>{tag}</span>
            </span>
          )
        })}
        {overflowCount > 0 && (
          <span className="rounded-lg bg-[#F4F4F0] px-2 py-1 text-[11px] font-bold text-[#71717A]">
            +{overflowCount}
          </span>
        )}
      </div>

      {preference.summaryNote && (
        <p className="text-xs font-medium text-[#3F3F46] leading-relaxed">
          &ldquo;{preference.summaryNote}&rdquo;
        </p>
      )}

      {preference.excludedKeywords && (
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#71717A]">
          <Ban className="size-3 shrink-0 text-rose-500" />
          <span className="truncate">피하고 싶어요: {preference.excludedKeywords}</span>
        </div>
      )}
    </div>
  )
}

export function TravelPreferenceModal({
  isOpen,
  initialValue,
  onClose,
  onSaved,
}: {
  isOpen: boolean
  initialValue: UserTravelPreference | null
  onClose: () => void
  onSaved: (saved: UserTravelPreference) => void
}) {
  const [travelPace, setTravelPace] = useState<"RELAXED" | "BALANCED" | "PACKED">("BALANCED")
  const [foodCategories, setFoodCategories] = useState<string[]>([])
  const [activityTypes, setActivityTypes] = useState<string[]>([])
  const [excludedKeywords, setExcludedKeywords] = useState("")
  const [summaryNote, setSummaryNote] = useState("")
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    const p = (initialValue?.travelPace || "BALANCED").toUpperCase()
    setTravelPace(p === "RELAXED" || p === "PACKED" ? p : "BALANCED")
    setFoodCategories(initialValue?.foodCategories || [])
    setActivityTypes(initialValue?.activityTypes || [])
    setExcludedKeywords(initialValue?.excludedKeywords || "")
    setSummaryNote(initialValue?.summaryNote || "")
  }, [isOpen, initialValue])

  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  function toggleTag(list: string[], setList: (v: string[]) => void, value: string) {
    if (list.includes(value)) {
      setList(list.filter((item) => item !== value))
    } else {
      setList([...list, value])
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (isSaving) return
    setIsSaving(true)
    try {
      const payload: UserTravelPreferencePayload = {
        travelPace,
        foodCategories,
        activityTypes,
        excludedKeywords: excludedKeywords.trim(),
        summaryNote: summaryNote.trim(),
      }
      const saved = await authService.upsertMyTravelPreference(payload)
      onSaved(saved)
      showToast("나의 여행 취향이 저장되었습니다.", "success")
      onClose()
    } catch (err: any) {
      showToast(
        err?.response?.data?.message ||
          err?.response?.data?.error ||
          "여행 취향 저장에 실패했습니다.",
        "error"
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl border border-[#E2E2DA] bg-white p-6 shadow-2xl space-y-5 animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#E2E2DA] pb-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-[#EDFAF4] text-[#1A9E7A]">
              <Compass className="size-5" />
            </span>
            <div>
              <h3 className="text-base font-extrabold text-[#18181B]">나의 여행 취향</h3>
              <p className="text-xs font-medium text-[#6B6B72]">
                한 번 등록해 두면 동행자들이 내 프로필에서 바로 볼 수 있어요
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full text-[#6B6B72] hover:bg-[#F4F4F0] transition cursor-pointer"
            aria-label="닫기"
          >
            <X className="size-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* 1. 여행 페이스 */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold text-[#27272A]">여행 페이스</label>
            <div className="grid grid-cols-3 gap-2">
              {PACE_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = travelPace === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setTravelPace(opt.value)}
                    className={`flex flex-col items-start gap-1 rounded-2xl border p-3 text-left transition cursor-pointer ${
                      active
                        ? "border-[#1A9E7A] bg-[#EDFAF4] text-[#148466]"
                        : "border-[#E2E2DA] bg-[#FBFBF9] text-[#3F3F46] hover:border-[#1A9E7A]/50"
                    }`}
                  >
                    <Icon className={`size-4 ${active ? "text-[#1A9E7A]" : "text-[#71717A]"}`} />
                    <span className="text-xs font-extrabold">{opt.label}</span>
                    <span className="text-[10px] font-medium opacity-80 leading-tight">
                      {opt.desc}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 2. 좋아하는 식도락 */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold text-[#27272A]">좋아하는 식도락</label>
            <div className="flex flex-wrap gap-2">
              {FOOD_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = foodCategories.includes(opt.value)
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleTag(foodCategories, setFoodCategories, opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                      active
                        ? "border-[#1A9E7A] bg-[#EDFAF4] text-[#148466]"
                        : "border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#1A9E7A]/50"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    <span>{opt.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 3. 선호하는 활동 */}
          <div className="space-y-2">
            <label className="text-xs font-extrabold text-[#27272A]">선호하는 활동</label>
            <div className="flex flex-wrap gap-2">
              {ACTIVITY_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = activityTypes.includes(opt.value)
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleTag(activityTypes, setActivityTypes, opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition cursor-pointer ${
                      active
                        ? "border-[#1A9E7A] bg-[#EDFAF4] text-[#148466]"
                        : "border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#1A9E7A]/50"
                    }`}
                  >
                    <Icon className="size-3.5" />
                    <span>{opt.label}</span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 4. 한 줄 여행 스타일 */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-[#27272A]">
              한 줄 여행 스타일 <span className="font-medium text-[#8A8A93]">(선택)</span>
            </label>
            <input
              type="text"
              maxLength={120}
              value={summaryNote}
              onChange={(e) => setSummaryNote(e.target.value)}
              placeholder="예: 아침은 여유롭게, 로컬 맛집이랑 예쁜 카페 위주!"
              className="w-full rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] px-3.5 py-2.5 text-sm font-medium text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#1A9E7A] focus:bg-white focus:outline-none transition"
            />
          </div>

          {/* 5. 피하고 싶은 것 */}
          <div className="space-y-1.5">
            <label className="text-xs font-extrabold text-[#27272A]">
              피하고 싶은 것 <span className="font-medium text-[#8A8A93]">(선택)</span>
            </label>
            <input
              type="text"
              maxLength={200}
              value={excludedKeywords}
              onChange={(e) => setExcludedKeywords(e.target.value)}
              placeholder="예: 고수, 웨이팅 1시간 이상, 해산물"
              className="w-full rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] px-3.5 py-2.5 text-sm font-medium text-[#18181B] placeholder:text-[#A1A1AA] focus:border-[#1A9E7A] focus:bg-white focus:outline-none transition"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E2DA]">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E2E2DA] bg-white px-4 py-2.5 text-xs font-bold text-[#52525B] hover:bg-[#F8F8F6] transition cursor-pointer"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#158063] disabled:opacity-50 transition cursor-pointer"
            >
              {isSaving && <Loader2 className="size-3.5 animate-spin" />}
              <span>저장하기</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
