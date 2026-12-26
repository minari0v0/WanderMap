"use client"

import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Compass,
  MapPin,
  Pencil,
  Plane,
  X,
} from "lucide-react"
import {
  getDisplayAccountLabel,
  type UserResponse,
} from "@/lib/auth-service"
import type { TripResponse } from "@/lib/trip-service"
import { UserAvatar } from "@/components/ui/user-avatar"
import { showToast } from "@/components/ui/system-alert"
import { ProfileEditForm } from "@/components/modals/profile-edit-modal"

export interface PassportProfileModalProps {
  isOpen: boolean
  onClose: () => void
  user: UserResponse | null
  trips: TripResponse[]
  onUserUpdated: (updated: UserResponse) => void
  onNavigateMyPage: () => void
}

export function PassportProfileModal({
  isOpen,
  onClose,
  user,
  trips,
  onUserUpdated,
  onNavigateMyPage,
}: PassportProfileModalProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [justSaved, setJustSaved] = useState(false)

  useEffect(() => {
    if (!isOpen) {
      setIsEditing(false)
      setJustSaved(false)
    }
  }, [isOpen])

  useEffect(() => {
    if (!isOpen) return
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (isEditing) setIsEditing(false)
        else onClose()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, isEditing, onClose])

  if (!isOpen || !user || typeof document === "undefined") return null

  const uniqueDestinations = Array.from(
    new Set(trips.map((t) => t.destination).filter(Boolean))
  )
  const displayAccount = getDisplayAccountLabel(user)

  function handleEnterEdit() {
    if (user && user.provider === "LOCAL" && !user.emailVerified) {
      showToast("프로필을 수정하려면 먼저 이메일 인증을 완료해 주세요.", "warning")
      return
    }
    setIsEditing(true)
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px] animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[470px] overflow-hidden rounded-[28px] border border-[#E2E8E5] bg-white shadow-[0_24px_60px_rgba(24,24,27,0.14)] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 통합 상단 헤더 (보기/수정 동일 프레임 유지) */}
        <div className="flex items-center justify-between border-b border-[#E8EFEA] bg-[#F5FAF8] px-6 py-4">
          <div className="flex items-center gap-2.5">
            {isEditing ? (
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                aria-label="프로필 보기로 돌아가기"
                className="flex size-8 items-center justify-center rounded-xl bg-white border border-[#DCE6E3] text-[#3F3F46] hover:text-[#148466] hover:border-[#1A9E7A]/50 transition cursor-pointer"
              >
                <ArrowLeft className="size-4" />
              </button>
            ) : (
              <span className="flex size-8 items-center justify-center rounded-xl bg-[#E2F4EC] text-[#148466]">
                <Compass className="size-4.5" />
              </span>
            )}
            <span className="text-[15px] font-extrabold tracking-tight text-[#18181B]">
              {isEditing ? "프로필 수정" : "내 프로필"}
            </span>
            {justSaved && !isEditing && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E2F4EC] px-2 py-0.5 text-[11px] font-extrabold text-[#148466]">
                <Check className="size-3" />
                <span>저장됨</span>
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="flex size-8 items-center justify-center rounded-full text-[#71717A] hover:bg-white hover:text-[#18181B] transition cursor-pointer"
            aria-label="닫기"
          >
            <X className="size-4.5" />
          </button>
        </div>

        {/* 본문: 같은 모달 안에서 보기 ↔ 기존 프로필 수정 폼 자연스럽게 전환 */}
        <div className="max-h-[80vh] overflow-y-auto custom-scrollbar px-6 py-6">
          {isEditing ? (
            <ProfileEditForm
              user={user}
              onCancel={() => setIsEditing(false)}
              onSaved={(updated) => {
                onUserUpdated(updated)
                setIsEditing(false)
                setJustSaved(true)
                setTimeout(() => setJustSaved(false), 2400)
              }}
            />
          ) : (
            <div className="space-y-5">
              <div className="flex items-center gap-4">
                <div className="shrink-0 rounded-2xl border border-[#E6ECE9] bg-[#FBFDFC] p-1.5">
                  <UserAvatar
                    profileImage={user.profileImage}
                    nickname={user.nickname}
                    size="xl"
                    className="!size-[84px] !rounded-xl [&>span]:!text-4xl"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <h3 className="truncate text-[22px] font-black tracking-tight text-[#18181B]">
                    {user.nickname}
                  </h3>
                  <p className="truncate text-sm font-medium text-[#71717A]">
                    {displayAccount}
                  </p>
                </div>
              </div>

              {/* 한 줄 소개 */}
              {user.bio && (
                <div className="rounded-2xl border border-[#EAECE9] bg-[#F8FAF9] px-4 py-3.5">
                  <p className="text-[13.5px] leading-relaxed font-medium text-[#3F3F46] break-keep">
                    {user.bio}
                  </p>
                </div>
              )}

              {/* 여행 요약 */}
              <div className="grid grid-cols-[128px_1fr] gap-3">
                <div className="rounded-2xl border border-[#E6EAE8] bg-[#FCFDFC] px-4 py-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#6B7876]">
                    <Plane className="size-3.5 text-[#1A9E7A]" />
                    <span>참여 여행</span>
                  </div>
                  <p className="mt-1.5 text-2xl font-black text-[#18181B] tabular-nums">
                    {trips.length}
                    <span className="ml-1 text-sm font-bold text-[#7A8583]">개</span>
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E6EAE8] bg-[#FCFDFC] px-4 py-3.5 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#6B7876]">
                    <MapPin className="size-3.5 text-[#1A9E7A]" />
                    <span>다녀온 도시</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {uniqueDestinations.length > 0 ? (
                      <>
                        {uniqueDestinations.slice(0, 4).map((city) => (
                          <span
                            key={city}
                            className="inline-flex items-center rounded-lg bg-[#EBF5F3] px-2.5 py-0.5 text-xs font-bold text-[#148466]"
                          >
                            {city}
                          </span>
                        ))}
                        {uniqueDestinations.length > 4 && (
                          <span className="inline-flex items-center rounded-lg bg-[#F4F4F0] px-2 py-0.5 text-xs font-bold text-[#71717A]">
                            +{uniqueDestinations.length - 4}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-sm font-semibold text-[#8A8A93]">
                        첫 여행 준비 중
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* 액션 버튼 */}
              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleEnterEdit}
                  className="flex-1 inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#1A9E7A] hover:bg-[#148466] px-4 text-sm font-extrabold text-white shadow-xs transition cursor-pointer"
                >
                  <Pencil className="size-4" />
                  <span>프로필 수정</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose()
                    onNavigateMyPage()
                  }}
                  className="inline-flex h-11 items-center justify-center gap-1 rounded-2xl border border-[#E2E2DA] bg-white hover:bg-[#F7F7F2] px-5 text-sm font-extrabold text-[#27272A] transition cursor-pointer"
                >
                  <span>마이페이지</span>
                  <ArrowUpRight className="size-4 text-[#1A9E7A]" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  )
}
