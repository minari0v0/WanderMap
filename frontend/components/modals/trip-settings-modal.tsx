"use client"

import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import {
  Check,
  Copy,
  Crown,
  Link2,
  Loader2,
  RefreshCw,
  UserMinus,
  Users,
  X,
} from "lucide-react"
import { tripService, type TripResponse } from "@/lib/trip-service"
import { UserAvatar } from "@/components/ui/user-avatar"
import { showConfirm, showToast } from "@/components/ui/system-alert"

export interface TripSettingsModalProps {
  isOpen: boolean
  trip: TripResponse
  currentUserId?: number
  onClose: () => void
  onUpdated: (updatedTrip: TripResponse) => void
}

export function TripSettingsModal({
  isOpen,
  trip,
  currentUserId,
  onClose,
  onUpdated,
}: TripSettingsModalProps) {
  const [title, setTitle] = useState(trip.title)
  const [destination, setDestination] = useState(trip.destination)
  const [startDate, setStartDate] = useState(trip.startDate)
  const [endDate, setEndDate] = useState(trip.endDate)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [regenerating, setRegenerating] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [removingUserId, setRemovingUserId] = useState<number | null>(null)
  const [kickTarget, setKickTarget] = useState<{ id: number; nickname: string } | null>(null)
  const [regenerateOnKick, setRegenerateOnKick] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setTitle(trip.title)
      setDestination(trip.destination)
      setStartDate(trip.startDate)
      setEndDate(trip.endDate)
      setErrorMsg(null)
      setKickTarget(null)
      setRegenerateOnKick(false)
    }
  }, [isOpen, trip])

  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, onClose])

  if (!isOpen || typeof document === "undefined") return null

  const inviteUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/trips/${trip.inviteCode}`
      : `/trips/${trip.inviteCode}`

  const members = trip.members || []

  async function handleSaveDetails(e: React.FormEvent) {
    e.preventDefault()
    setErrorMsg(null)

    const trimmedTitle = title.trim()
    const trimmedDest = destination.trim()
    if (!trimmedTitle) {
      setErrorMsg("여행 제목을 입력해 주세요.")
      return
    }
    if (!trimmedDest) {
      setErrorMsg("여행지를 입력해 주세요.")
      return
    }
    if (!startDate || !endDate || endDate < startDate) {
      setErrorMsg("종료일은 시작일보다 빠를 수 없습니다.")
      return
    }

    setSaving(true)
    try {
      const updated = await tripService.updateTrip(trip.id, {
        title: trimmedTitle,
        destination: trimmedDest,
        startDate,
        endDate,
      })
      onUpdated(updated)
      window.dispatchEvent(new Event("wandermap:trips-updated"))
      showToast("여행 설정이 저장되었습니다.", "success")
      onClose()
    } catch (err: unknown) {
      const axiosLike = err as {
        response?: { data?: { message?: string; error?: string } }
      }
      const msg =
        axiosLike?.response?.data?.message ||
        axiosLike?.response?.data?.error ||
        "여행 정보 수정에 실패했습니다."
      setErrorMsg(msg)
    } finally {
      setSaving(false)
    }
  }

  function handleCopyInviteLink() {
    navigator.clipboard?.writeText(inviteUrl).catch(() => {})
    setCopiedLink(true)
    showToast("초대 링크를 복사했습니다.", "success")
    setTimeout(() => setCopiedLink(false), 1800)
  }

  function handleRegenerateInviteCode() {
    showConfirm(
      "기존 초대 링크는 더 이상\n사용할 수 없게 돼요.",
      async () => {
        setRegenerating(true)
        try {
          const updated = await tripService.regenerateInviteCode(trip.id)
          onUpdated(updated)
          window.dispatchEvent(new Event("wandermap:trips-updated"))
          showToast("새 초대 링크가 발급되었습니다.", "success")
        } catch {
          showToast("초대 링크 재발급에 실패했습니다.", "error")
        } finally {
          setRegenerating(false)
        }
      },
      {
        title: "초대 링크를 재발급할까요?",
        confirmText: "재발급",
        cancelText: "취소",
      }
    )
  }

  function handleRemoveMember(memberId: number, nickname: string) {
    setRegenerateOnKick(false)
    setKickTarget({ id: memberId, nickname })
  }

  async function handleConfirmRemoveMember() {
    if (!kickTarget) return
    const { id: memberId, nickname } = kickTarget
    const shouldRegenerate = regenerateOnKick
    setRemovingUserId(memberId)
    try {
      let updated = await tripService.removeMember(trip.id, memberId)
      if (shouldRegenerate) {
        updated = await tripService.regenerateInviteCode(trip.id)
      }
      onUpdated(updated)
      window.dispatchEvent(new Event("wandermap:trips-updated"))
      setKickTarget(null)
      setRegenerateOnKick(false)
      if (shouldRegenerate) {
        showToast(
          "새 초대 링크가 발급됐어요. 기존 링크는 더 이상 쓸 수 없어요",
          "success"
        )
      } else {
        showToast(`${nickname}님을 여행에서 내보냈습니다.`, "success")
      }
    } catch {
      showToast("멤버 내보내기에 실패했습니다.", "error")
    } finally {
      setRemovingUserId(null)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-[#E2E2DA] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-[#EFEFE9] px-6 py-4">
          <h3 className="text-base font-black tracking-tight text-[#18181B]">
            여행 설정
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-xl text-[#8A8A93] hover:bg-[#F4F4F0] hover:text-[#18181B] transition cursor-pointer"
            aria-label="닫기"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="max-h-[76vh] overflow-y-auto px-6 py-5 space-y-6">
          {/* 1. 기본 정보 수정 */}
          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-[#52525B] mb-1.5">
                  여행 제목
                </label>
                <input
                  type="text"
                  value={title}
                  maxLength={100}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#E2E2DA] bg-[#FAFAF8] focus:bg-white px-3.5 text-sm font-bold text-[#18181B] outline-none focus:border-[#4CA69A] transition"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-extrabold text-[#52525B] mb-1.5">
                  여행지
                </label>
                <input
                  type="text"
                  value={destination}
                  maxLength={50}
                  onChange={(e) => setDestination(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#E2E2DA] bg-[#FAFAF8] focus:bg-white px-3.5 text-sm font-bold text-[#18181B] outline-none focus:border-[#4CA69A] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#52525B] mb-1.5">
                  시작일
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#E2E2DA] bg-[#FAFAF8] focus:bg-white px-3 text-sm font-semibold text-[#18181B] outline-none focus:border-[#4CA69A] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#52525B] mb-1.5">
                  종료일
                </label>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full h-11 rounded-xl border border-[#E2E2DA] bg-[#FAFAF8] focus:bg-white px-3 text-sm font-semibold text-[#18181B] outline-none focus:border-[#4CA69A] transition"
                />
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-600">
                {errorMsg}
              </p>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#148466] transition cursor-pointer disabled:opacity-50"
              >
                {saving && <Loader2 className="size-3.5 animate-spin" />}
                <span>변경 사항 저장</span>
              </button>
            </div>
          </form>

          {/* 2. 초대 링크 관리 */}
          <div className="border-t border-[#EFEFE9] pt-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#3F3F46]">
                <Link2 className="size-3.5 text-[#3B8E83]" />
                <span>초대 링크</span>
              </span>
              <button
                type="button"
                disabled={regenerating}
                onClick={handleRegenerateInviteCode}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#3B8E83] hover:text-[#1D4B45] transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`size-3 ${regenerating ? "animate-spin" : ""}`}
                />
                <span>링크 재발급</span>
              </button>
            </div>

            <div className="flex items-center gap-2 rounded-2xl border border-[#E2E2DA] bg-[#F8F8F6] px-3.5 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-[#52525B]">
                {inviteUrl}
              </span>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-white border border-[#E2E2DA] px-2.5 py-1 text-xs font-bold text-[#27272A] hover:border-[#4CA69A] hover:text-[#1D4B45] transition cursor-pointer"
              >
                {copiedLink ? (
                  <>
                    <Check className="size-3.5 text-[#1A9E7A]" />
                    <span>복사됨</span>
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" />
                    <span>복사</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 3. 멤버 관리 */}
          {members.length > 0 && (
            <div className="border-t border-[#EFEFE9] pt-5 space-y-3">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#3F3F46]">
                <Users className="size-3.5 text-[#3B8E83]" />
                <span>참여 멤버 ({members.length}명)</span>
              </div>
              <ul className="space-y-2">
                {members.map((member) => {
                  const isMemberOwner = member.role === "OWNER"
                  const isMe = member.id === currentUserId
                  return (
                    <li
                      key={member.id}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#EFEFE9] bg-[#FAFAF8] px-3.5 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar
                          profileImage={member.profileImage}
                          nickname={member.nickname}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[#18181B]">
                              {member.nickname}
                              {isMe ? " (나)" : ""}
                            </span>
                            {isMemberOwner && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-[#EBF5F3] px-2 py-0.5 text-[10px] font-extrabold text-[#1D4B45]">
                                <Crown className="size-2.5 text-[#3B8E83]" />
                                방장
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {!isMe && !isMemberOwner && (
                        <button
                          type="button"
                          disabled={removingUserId === member.id}
                          onClick={() =>
                            handleRemoveMember(member.id, member.nickname)
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-rose-200/80 bg-white px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-40"
                        >
                          <UserMinus className="size-3.5" />
                          <span>내보내기</span>
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* 멤버 내보내기 확인 모달 (초대 링크 재발급 선택 옵션 포함) */}
      {kickTarget && (
        <div
          className="fixed inset-0 z-[130] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
          onClick={() => !removingUserId && setKickTarget(null)}
        >
          <div
            className="w-full max-w-[400px] rounded-3xl border border-[#E2E2DA] bg-white p-6 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-2 text-center">
              <h4 className="text-lg font-black tracking-tight text-[#18181B]">
                &lsquo;{kickTarget.nickname}&rsquo;님을 내보낼까요?
              </h4>
              <p className="text-xs font-medium text-[#52525B] leading-relaxed whitespace-pre-line">
                {"해당 멤버의 투표는 삭제되고,\n등록한 장소와 지출 기록은 남아요."}
              </p>
            </div>

            <label className="flex items-center gap-2.5 rounded-2xl border border-[#E2E2DA] bg-[#FAFAF8] px-3.5 py-3 text-xs font-bold text-[#27272A] cursor-pointer hover:border-[#4CA69A]/60 transition select-none">
              <input
                type="checkbox"
                checked={regenerateOnKick}
                onChange={(e) => setRegenerateOnKick(e.target.checked)}
                className="size-4 rounded accent-[#1A9E7A] cursor-pointer"
              />
              <span>초대 링크도 새로 발급하기</span>
            </label>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={removingUserId !== null}
                onClick={() => setKickTarget(null)}
                className="flex-1 h-11 rounded-2xl border border-[#E2E2DA] bg-white hover:bg-[#F7F7F2] text-sm font-extrabold text-[#52525B] transition cursor-pointer disabled:opacity-50"
              >
                취소
              </button>
              <button
                type="button"
                disabled={removingUserId !== null}
                onClick={() => void handleConfirmRemoveMember()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 h-11 rounded-2xl bg-rose-600 hover:bg-rose-700 text-sm font-extrabold text-white transition cursor-pointer disabled:opacity-50"
              >
                {removingUserId !== null && <Loader2 className="size-4 animate-spin" />}
                <span>내보내기</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  )
}
