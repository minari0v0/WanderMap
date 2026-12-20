"use client"

import React, { useEffect, useRef, useState } from "react"
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  Info,
  MapPin,
  ThumbsDown,
  ThumbsUp,
  Wallet,
} from "lucide-react"
import type { EnrichedPlace } from "@/components/trip-detail/itinerary-timeline"
import type { UpdatePlaceDiaryPayload } from "@/lib/trip-service"
import { TimePicker } from "@/components/ui/time-picker"
import { UserAvatar } from "@/components/ui/user-avatar"
import { GuestLockNotice } from "@/components/trip-detail/guest-lock-notice"
import { authService, type UserResponse } from "@/lib/auth-service"
import { LiveMarkdownEditor } from "@/components/ui/live-markdown-editor"
import { RecordText, normalizeRecordFont, type RecordFontId } from "@/components/ui/record-text"
import { showToast } from "@/components/ui/system-alert"

export interface PlaceDiaryPanelProps {
  place: EnrichedPlace | null
  dayNumber: number
  readOnly?: boolean
  guestMode?: "unauthenticated" | "non-member" | null
  isJoining?: boolean
  onGuestLogin?: () => void
  onGuestJoin?: () => void
  activeTab?: "info" | "diary"
  onChangeTab?: (tab: "info" | "diary") => void
  onBackToList: () => void
  onVote?: (id: string, dir: "up" | "down") => void
  onSaveDiary?: (placeId: string, payload: UpdatePlaceDiaryPayload) => Promise<void>
  onAddExpenseForPlace?: (placeId: number) => void
  totalDays?: number
  onMovePlaceToDay?: (placeId: string, targetDayNumber: number) => Promise<void>
}

function buildInitialMarkdownContent(place: EnrichedPlace): string {
  const parts: string[] = []
  const memo = (place.memo || "").trim()
  const review = (place.review || "").trim()
  const photos = place.photos || []

  if (memo) parts.push(memo)
  if (review && !memo.includes(review)) {
    parts.push(review)
  }
  const missingPhotos = photos.filter((url) => url && !memo.includes(url))
  if (missingPhotos.length > 0) {
    parts.push(missingPhotos.map((url) => `![사진](${url})`).join("\n"))
  }
  return parts.join("\n\n").trim()
}

function extractMarkdownImageUrls(markdown: string): string[] {
  const urls: string[] = []
  const regex = /!\[[^\]]*\]\(([^)]+)\)/g
  let match: RegExpExecArray | null
  while ((match = regex.exec(markdown)) !== null) {
    if (match[1]) urls.push(match[1].trim())
  }
  return Array.from(new Set(urls))
}

export function PlaceDiaryPanel({
  place,
  dayNumber,
  readOnly = false,
  guestMode = null,
  isJoining = false,
  onGuestLogin,
  onGuestJoin,
  activeTab,
  onChangeTab,
  onBackToList,
  onVote,
  onSaveDiary,
  onAddExpenseForPlace,
  totalDays = 1,
  onMovePlaceToDay,
}: PlaceDiaryPanelProps) {
  const [internalTab, setInternalTab] = useState<"info" | "diary">("info")
  const [isEditing, setIsEditing] = useState(false)
  const [draftTime, setDraftTime] = useState("14:00")
  const [draftMemo, setDraftMemo] = useState("")
  const [syncKey, setSyncKey] = useState(0)
  const [copiedAddress, setCopiedAddress] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isVoterPopoverOpen, setIsVoterPopoverOpen] = useState(false)
  const [viewerRecordFont, setViewerRecordFont] = useState<RecordFontId>(() =>
    normalizeRecordFont(authService.getSession()?.recordFont)
  )

  useEffect(() => {
    function handleUserUpdated(e: Event) {
      const ce = e as CustomEvent<UserResponse | null | undefined>
      const user = ce.detail !== undefined ? ce.detail : authService.getSession()
      setViewerRecordFont(normalizeRecordFont(user?.recordFont))
    }
    window.addEventListener("wandermap:user-updated", handleUserUpdated)
    return () => window.removeEventListener("wandermap:user-updated", handleUserUpdated)
  }, [])

  const voterPopoverRef = useRef<HTMLDivElement | null>(null)

  const currentTab = activeTab ?? internalTab

  useEffect(() => {
    if (!isVoterPopoverOpen) return
    function handleOutsideClick(e: MouseEvent) {
      if (
        voterPopoverRef.current &&
        !voterPopoverRef.current.contains(e.target as Node)
      ) {
        setIsVoterPopoverOpen(false)
      }
    }
    document.addEventListener("mousedown", handleOutsideClick)
    return () => document.removeEventListener("mousedown", handleOutsideClick)
  }, [isVoterPopoverOpen])

  useEffect(() => {
    setIsEditing(false)
    if (place) {
      setDraftTime(place.time || "14:00")
      setDraftMemo(buildInitialMarkdownContent(place))
      setSyncKey((k) => k + 1)
    }
  }, [place?.id, place?.memo, place?.review, place?.photos])

  if (!place) return null

  const combinedViewContent = buildInitialMarkdownContent(place)
  const hasContent = Boolean(combinedViewContent.trim())

  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [place.name, place.address].filter(Boolean).join(" ")
  )}`

  function handleTabChange(nextTab: "info" | "diary") {
    if (onChangeTab) {
      onChangeTab(nextTab)
    } else {
      setInternalTab(nextTab)
    }
    if (nextTab === "info") {
      setIsEditing(false)
    }
  }

  async function handleCopyAddress() {
    if (!place?.address) return
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(place.address)
      }
      setCopiedAddress(true)
      showToast("주소를 복사했습니다.", "success")
      setTimeout(() => setCopiedAddress(false), 1800)
    } catch {
      showToast("주소 복사에 실패했습니다.", "error")
    }
  }

  async function handleSave() {
    if (!onSaveDiary || !place) return
    setIsSaving(true)
    try {
      const serialized = draftMemo.trim()
      const extractedPhotos = extractMarkdownImageUrls(serialized)
      await onSaveDiary(place.id, {
        name: place.name,
        address: place.address,
        expectedVisitTime: draftTime,
        memo: serialized,
        review: "",
        photos: extractedPhotos,
      })
      setIsEditing(false)
    } finally {
      setIsSaving(false)
    }
  }

  async function handleQuickTimeChange(newTime: string) {
    if (readOnly) {
      showToast("로그인이 필요한 기능입니다.", "warning")
      return
    }
    setDraftTime(newTime)
    if (onSaveDiary && place) {
      await onSaveDiary(place.id, {
        expectedVisitTime: newTime,
      })
    }
  }

  return (
    <div className="flex flex-col h-full w-full bg-white text-[#18181B]">
      {/* 1. 상단 네비게이션 바 */}
      <div className="px-4 py-3 border-b border-[#E2E2DA] bg-[#FBFBF9] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onBackToList}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl hover:bg-slate-200/60 text-xs sm:text-sm font-extrabold text-[#18181B] transition cursor-pointer"
        >
          <ArrowLeft className="size-4 text-[#1A9E7A]" />
          <span>Day {dayNumber} 일정 목록</span>
        </button>

        {currentTab === "diary" && (
          <div className="flex items-center gap-1.5">
            {isEditing && !readOnly ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false)
                    setDraftMemo(combinedViewContent)
                    setSyncKey((k) => k + 1)
                  }}
                  className="px-3 py-1.5 rounded-xl border border-[#E2E2DA] bg-white hover:bg-slate-50 text-xs font-bold text-[#52525B] cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave()}
                  className="flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] text-xs font-extrabold text-white transition disabled:opacity-50 cursor-pointer"
                >
                  <Check className="size-3.5" />
                  <span>{isSaving ? "저장 중..." : "저장"}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (readOnly) {
                    showToast("로그인이 필요한 기능입니다.", "warning")
                    return
                  }
                  setDraftMemo(combinedViewContent)
                  setSyncKey((k) => k + 1)
                  setIsEditing(true)
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-extrabold transition cursor-pointer"
              >
                <Edit3 className="size-3.5" />
                <span>{hasContent ? "메모 수정" : "메모 작성"}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* 2. 2-Tab Bar: 장소 정보 | 기록 · 메모 */}
      <div className="px-4 py-2 border-b border-[#E2E2DA] bg-[#FBFBF9] shrink-0">
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F8F8F6] border border-[#E2E2DA] p-1">
          <button
            type="button"
            onClick={() => handleTabChange("info")}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              currentTab === "info"
                ? "bg-white text-[#18181B] shadow-2xs border border-[#E2E2DA]/70"
                : "text-[#6B6B72] hover:text-[#18181B]"
            }`}
          >
            <Info className={`size-3.5 ${currentTab === "info" ? "text-[#1A9E7A]" : ""}`} />
            <span>장소 정보</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange("diary")}
            className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
              currentTab === "diary"
                ? "bg-white text-[#18181B] shadow-2xs border border-[#E2E2DA]/70"
                : "text-[#6B6B72] hover:text-[#18181B]"
            }`}
          >
            <FileText
              className={`size-3.5 ${currentTab === "diary" ? "text-[#1A9E7A]" : ""}`}
            />
            <span>기록 · 메모</span>
            {hasContent && (
              <span
                className="size-1.5 rounded-full bg-[#1A9E7A] shrink-0"
                aria-label="작성된 메모 있음"
              />
            )}
          </button>
        </div>
      </div>

      {/* 3. 탭 본문 */}
      {currentTab === "info" ? (
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 custom-scrollbar flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {/* 순서 + 장소명 + 카테고리 + 타임피커 */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#1A9E7A] text-white text-sm font-extrabold mt-0.5">
                  {place.order}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-lg font-extrabold text-[#18181B] leading-snug">
                      {place.name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-lg bg-[#EDFAF4] text-[#1A9E7A] text-[11px] font-extrabold">
                      {place.category}
                    </span>
                  </div>

                  {/* 주소 + 복사 버튼 */}
                  <div className="flex items-center gap-1.5 mt-1.5 min-w-0">
                    <MapPin className="size-3.5 text-[#1A9E7A] shrink-0" />
                    <span
                      title={place.address || "위치 미지정"}
                      className="text-xs font-semibold text-[#6B6B72] truncate min-w-0"
                    >
                      {place.address || "위치 미지정"}
                    </span>
                    {place.address && (
                      <button
                        type="button"
                        onClick={handleCopyAddress}
                        title="주소 복사"
                        aria-label="주소 복사"
                        className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-[#E2E2DA] bg-[#F8F8F6] hover:bg-[#EDFAF4] hover:border-[#1A9E7A]/40 px-1.5 py-0.5 text-[10px] font-extrabold text-[#52525B] hover:text-[#1A9E7A] transition cursor-pointer"
                      >
                        {copiedAddress ? (
                          <Check className="size-3 text-[#1A9E7A]" />
                        ) : (
                          <Copy className="size-3" />
                        )}
                        <span>{copiedAddress ? "복사됨" : "복사"}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="shrink-0">
                <TimePicker
                  value={draftTime}
                  onChange={handleQuickTimeChange}
                  disabled={false}
                  align="right"
                  direction="down"
                />
              </div>
            </div>

            {/* 찬반 투표 영역 + 지출 추가 + Google Maps 링크 */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {onVote ? (
                <div ref={voterPopoverRef} className="relative">
                  <div className="inline-flex items-center rounded-xl border border-[#E2E2DA] bg-[#F8F8F6] p-0.5 shadow-2xs">
                    <button
                      type="button"
                      aria-label="찬성"
                      onClick={() => onVote(place.id, "up")}
                      className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        place.myVote === "UP"
                          ? "bg-[#EDFAF4] text-[#148466]"
                          : "text-[#52525B] hover:bg-white hover:text-[#18181B]"
                      }`}
                    >
                      <ThumbsUp className="size-3.5" />
                      <span className="tabular-nums">{place.votesUp}</span>
                    </button>

                    <span className="h-4 w-px bg-[#E2E2DA]" />

                    <button
                      type="button"
                      aria-label="반대"
                      onClick={() => onVote(place.id, "down")}
                      className={`inline-flex items-center gap-1 rounded-[10px] px-2.5 py-1.5 text-xs font-extrabold transition cursor-pointer ${
                        place.myVote === "DOWN"
                          ? "bg-rose-50 text-rose-600"
                          : "text-[#71717A] hover:bg-white hover:text-[#18181B]"
                      }`}
                    >
                      <ThumbsDown className="size-3.5" />
                      <span className="tabular-nums">{place.votesDown}</span>
                    </button>

                    <span className="h-4 w-px bg-[#E2E2DA]" />

                    <button
                      type="button"
                      aria-label="투표한 멤버 보기"
                      title="투표한 멤버 보기"
                      onClick={() => setIsVoterPopoverOpen((prev) => !prev)}
                      className={`inline-flex items-center justify-center rounded-[10px] px-2 py-1.5 text-[#71717A] hover:bg-white hover:text-[#18181B] transition cursor-pointer ${
                        isVoterPopoverOpen ? "bg-white text-[#18181B]" : ""
                      }`}
                    >
                      <ChevronDown
                        className={`size-3.5 transition-transform ${
                          isVoterPopoverOpen ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  </div>

                  {isVoterPopoverOpen && (
                    <div className="absolute left-0 top-full mt-2 z-30 w-64 rounded-2xl border border-[#E2E2DA] bg-white shadow-xl p-3">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[11px] font-extrabold text-[#6B6B72] pb-1.5 border-b border-[#EFEFE9]">
                          <span>투표한 멤버</span>
                          <span>
                            찬성 {place.votesUp} · 반대 {place.votesDown}
                          </span>
                        </div>

                        {readOnly ? (
                          <GuestLockNotice
                            compact
                            mode={guestMode}
                            isJoining={isJoining}
                            onLogin={onGuestLogin}
                            onJoin={onGuestJoin}
                            message="참여한 멤버만 투표자를 볼 수 있어요"
                          />
                        ) : !place.voters || place.voters.length === 0 ? (
                          <p className="py-3 text-center text-xs font-medium text-[#A1A1AA]">
                            아직 투표한 멤버가 없습니다.
                          </p>
                        ) : (
                          <ul className="max-h-48 overflow-y-auto space-y-1.5 custom-scrollbar">
                            {place.voters.map((voter) => {
                              const isUp = voter.voteType === "UP"
                              return (
                                <li
                                  key={`${voter.userId}-${voter.voteType}`}
                                  className="flex items-center justify-between gap-2 rounded-xl px-1.5 py-1 hover:bg-[#F8F8F6]"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <UserAvatar
                                      profileImage={voter.profileImage}
                                      nickname={voter.nickname}
                                      size="sm"
                                      className="!size-7 text-sm shrink-0"
                                    />
                                    <span className="truncate text-xs font-bold text-[#18181B]">
                                      {voter.nickname}
                                    </span>
                                  </div>
                                  <span
                                    className={`inline-flex size-6 shrink-0 items-center justify-center rounded-lg ${
                                      isUp
                                        ? "bg-[#EDFAF4] text-[#148466]"
                                        : "bg-rose-50 text-rose-600"
                                    }`}
                                    title={isUp ? "찬성" : "반대"}
                                  >
                                    {isUp ? (
                                      <ThumbsUp className="size-3" />
                                    ) : (
                                      <ThumbsDown className="size-3" />
                                    )}
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-1.5">
                {!readOnly && onAddExpenseForPlace && /^\d+$/.test(place.id) && (
                  <button
                    type="button"
                    onClick={() => onAddExpenseForPlace(Number(place.id))}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-xl border border-[#1A9E7A]/35 bg-[#EDFAF4] hover:bg-[#DCF4E8] text-xs font-extrabold text-[#148466] transition cursor-pointer"
                  >
                    <Wallet className="size-3.5 shrink-0" />
                    <span className="sm:hidden">지출 추가</span>
                    <span className="hidden sm:inline">이 장소에서 지출 추가</span>
                  </button>
                )}

                <a
                  href={googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 rounded-xl border border-[#E2E2DA] bg-[#FBFBF9] hover:border-[#1A9E7A] hover:bg-[#EDFAF4] text-xs font-extrabold text-[#18181B] hover:text-[#1A9E7A] transition"
                >
                  <ExternalLink className="size-3.5 text-[#1A9E7A]" />
                  <span>Google Maps에서 보기</span>
                </a>
              </div>
            </div>

            {/* 구조화된 장소 요약 카드 */}
            <div className="rounded-2xl border border-[#E2E2DA] bg-[#FBFBF9] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#6B6B72]">방문 예정 시간</span>
                <span className="font-extrabold text-[#18181B] tabular-nums">
                  {draftTime}
                </span>
              </div>
              <div className="h-px bg-[#E2E2DA]/70" />
              <div className="flex items-start justify-between gap-3 text-xs">
                <span className="font-bold text-[#6B6B72] shrink-0">위치 / 주소</span>
                <span className="font-semibold text-[#18181B] text-right break-words">
                  {place.address || "위치 미지정"}
                </span>
              </div>
              <div className="h-px bg-[#E2E2DA]/70" />
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-[#6B6B72]">카테고리</span>
                <span className="px-2 py-0.5 rounded-md bg-[#EDFAF4] text-[#1A9E7A] font-extrabold">
                  {place.category}
                </span>
              </div>

              {!readOnly && onMovePlaceToDay && totalDays > 1 && /^\d+$/.test(place.id) && (
                <>
                  <div className="h-px bg-[#E2E2DA]/70" />
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#6B6B72] shrink-0">일차 이동</span>
                    <div className="flex flex-wrap justify-end gap-1">
                      {Array.from({ length: totalDays }, (_, i) => i + 1).map((dNum) => {
                        const isCurrentDay = dNum === dayNumber
                        return (
                          <button
                            key={dNum}
                            type="button"
                            disabled={isCurrentDay}
                            onClick={() => void onMovePlaceToDay(place.id, dNum)}
                            className={`px-2 py-0.5 rounded-lg text-[11px] font-extrabold transition ${
                              isCurrentDay
                                ? "bg-[#1A9E7A] text-white cursor-default"
                                : "border border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#4CA69A] hover:bg-[#EBF5F3] hover:text-[#1D4B45] cursor-pointer"
                            }`}
                          >
                            Day {dNum}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* 하단 CTA: 기록 · 메모 탭으로 전환 */}
          <button
            type="button"
            onClick={() => handleTabChange("diary")}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#1A9E7A] hover:bg-[#158063] py-3 px-4 text-sm font-extrabold text-white shadow-xs transition cursor-pointer shrink-0"
          >
            <span>기록 · 메모 보기</span>
            <ArrowRight className="size-4" />
          </button>
        </div>
      ) : (
        /* TAB 2: 기록 · 메모 (공용 LiveMarkdownEditor 사용) */
        <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-[#E2E2DA] bg-white flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-[#1A9E7A] text-white text-xs font-extrabold">
                {place.order}
              </span>
              <h3 className="text-sm font-extrabold text-[#18181B] truncate">
                {place.name}
              </h3>
              <span className="shrink-0 px-2 py-0.5 rounded-md bg-[#EDFAF4] text-[#1A9E7A] text-[11px] font-extrabold">
                {place.category}
              </span>
            </div>
            <span className="shrink-0 inline-flex items-center gap-1 text-xs font-bold text-[#6B6B72] tabular-nums">
              <Clock className="size-3 text-[#1A9E7A]" />
              {draftTime}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
            {!isEditing && !hasContent ? (
              readOnly ? (
                <GuestLockNotice
                  mode={guestMode}
                  isJoining={isJoining}
                  onLogin={onGuestLogin}
                  onJoin={onGuestJoin}
                  message="여행에 참여하면 함께 남긴 기록을 볼 수 있어요"
                  subMessage="메모, 사진, 지출 등 기록 정보는 참여한 멤버에게만 공개됩니다."
                />
              ) : (
                <div
                  onClick={() => {
                    setDraftMemo("")
                    setSyncKey((k) => k + 1)
                    setIsEditing(true)
                  }}
                  className="h-full min-h-[240px] rounded-2xl border border-dashed border-[#E2E2DA] hover:border-[#1A9E7A]/60 bg-[#FBFBF9] p-6 flex flex-col items-center justify-center text-center cursor-pointer transition"
                >
                  <p className="text-sm font-extrabold text-[#52525B]">
                    아직 이 장소에 작성된 메모가 없어요
                  </p>
                  <p className="text-xs font-medium text-[#8A8A93] mt-1.5">
                    여기를 클릭해 자유롭게 기록해 보세요.
                  </p>
                </div>
              )
            ) : (
              <div
                onClick={() => {
                  if (!isEditing && !readOnly) {
                    setDraftMemo(combinedViewContent)
                    setSyncKey((k) => k + 1)
                    setIsEditing(true)
                  }
                }}
              >
                <RecordText font={viewerRecordFont} variant="memo">
                  <LiveMarkdownEditor
                    value={isEditing ? draftMemo : combinedViewContent}
                    externalSyncKey={syncKey}
                    readOnly={!isEditing || readOnly}
                    onChange={setDraftMemo}
                    onSaveShortcut={() => void handleSave()}
                    minHeightClass="min-h-[280px]"
                    placeholder="이 장소의 메모, 사진, 링크를 마크다운으로 남겨 보세요"
                  />
                </RecordText>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
