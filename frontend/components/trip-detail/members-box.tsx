"use client"

import React, { useState, useRef, useEffect, useCallback } from "react"
import { createPortal } from "react-dom"
import { useRouter } from "next/navigation"
import { Users, Link2, Check, ChevronDown, ArrowRight, Edit3 } from "lucide-react"
import { UserAvatar } from "@/components/ui/user-avatar"
import { TravelPreferenceChips } from "@/components/preference/travel-preference-ui"
import type { UserResponse, UserTravelPreference } from "@/lib/auth-service"
import { tripService, type TripPresenceResponse } from "@/lib/trip-service"

export interface Member {
  id: number | string
  nickname: string
  email?: string | null
  profileImage?: string | null
  role: "OWNER" | "MEMBER" | "GUEST"
  travelPreference?: UserTravelPreference | null
}

export interface MembersBoxProps {
  tripId: string | number
  inviteCode: string
  createdById?: number | null
  createdByName?: string
  readOnly?: boolean
  currentUser?: UserResponse | null
  currentUserRole?: "OWNER" | "MEMBER" | "GUEST"
  members?: Member[]
  onCopySuccess?: (msg: string) => void
}

/**
 * 사용자가 직접 등록한 프로필 이미지(커스텀 사진 또는 선택한 아바타)가 있을 때만 UserAvatar를 렌더링하고,
 * 프로필 이미지가 비어 있을 때는 임의의 고양이 이모지가 아닌 깔끔한 닉네임 첫 글자 배지를 표시합니다.
 */
function MemberAvatarBadge({
  profileImage,
  nickname,
  size = "sm",
}: {
  profileImage?: string | null
  nickname: string
  size?: "xs" | "sm"
}) {
  const hasExplicitProfile = Boolean(profileImage && profileImage.trim())
  const initial = (nickname || "여").trim().charAt(0).toUpperCase()

  if (hasExplicitProfile) {
    return (
      <UserAvatar
        profileImage={profileImage}
        nickname={nickname}
        size="sm"
        className={
          size === "xs"
            ? "!size-8 !text-[17px] ring-2 ring-white shadow-2xs"
            : "!size-9 !text-[19px]"
        }
      />
    )
  }

  return (
    <div
      className={`rounded-full flex items-center justify-center font-extrabold select-none shrink-0 bg-[#18181B] text-white ${size === "xs" ? "size-8 text-xs ring-2 ring-white shadow-2xs" : "size-9 text-sm"
        }`}
    >
      {initial}
    </div>
  )
}

const PRESENCE_SESSION_KEY = "wandermap_presence_session_id"

function getOrCreatePresenceSessionId(): string {
  if (typeof window === "undefined") return ""
  try {
    const existing = sessionStorage.getItem(PRESENCE_SESSION_KEY)
    if (existing && existing.trim()) return existing.trim()
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
    sessionStorage.setItem(PRESENCE_SESSION_KEY, generated)
    return generated
  } catch {
    return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`
  }
}

export function MembersBox({
  tripId,
  inviteCode,
  createdById,
  createdByName = "여행가",
  readOnly = false,
  currentUser,
  currentUserRole,
  members = [],
  onCopySuccess,
}: MembersBoxProps) {
  const router = useRouter()
  const [isOpen, setIsOpen] = useState(false)
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [presence, setPresence] = useState<TripPresenceResponse | null>(null)
  const [sharePathSegment, setSharePathSegment] = useState<string>(() => {
    const validInvite =
      inviteCode && inviteCode !== "undefined" && inviteCode !== "null"
        ? inviteCode.trim()
        : ""
    if (validInvite && tripId && String(tripId) !== validInvite) {
      return `${validInvite}?id=${tripId}`
    }
    return validInvite || String(tripId)
  })
  const containerRef = useRef<HTMLDivElement | null>(null)
  const popoverRef = useRef<HTMLDivElement | null>(null)
  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [portalPos, setPortalPos] = useState<{
    top: number
    right: number
    maxHeight: number
  } | null>(null)

  const computePortalPosition = useCallback(() => {
    if (typeof window === "undefined") return
    const mobile = window.innerWidth < 1024
    setIsMobileViewport(mobile)
    if (!mobile || !containerRef.current) {
      setPortalPos(null)
      return
    }
    const rect = containerRef.current.getBoundingClientRect()
    const top = Math.max(12, Math.round(rect.bottom + 10))
    const right = Math.max(12, Math.round(window.innerWidth - rect.right))
    const maxHeight = Math.max(240, Math.round(window.innerHeight - top - 16))
    setPortalPos({ top, right, maxHeight })
  }, [])

  useEffect(() => {
    if (typeof window === "undefined") return
    const handleResize = () => {
      setIsMobileViewport(window.innerWidth < 1024)
      if (isOpen) computePortalPosition()
    }
    handleResize()
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [isOpen, computePortalPosition])

  useEffect(() => {
    const validInvite =
      inviteCode && inviteCode !== "undefined" && inviteCode !== "null"
        ? inviteCode.trim()
        : ""
    if (!validInvite) {
      setSharePathSegment(String(tripId))
      return
    }
    let active = true
    tripService
      .getTripInvitePreview(validInvite)
      .then(() => {
        if (active) setSharePathSegment(validInvite)
      })
      .catch(() => {
        if (active) setSharePathSegment(String(tripId))
      })
    return () => {
      active = false
    }
  }, [inviteCode, tripId])

  // 바깥 영역 클릭 또는 ESC 키 입력 시 드롭다운 닫기 (모바일 포털 내부 포함)
  useEffect(() => {
    if (!isOpen) return
    computePortalPosition()
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return
      }
      setIsOpen(false)
      setSelectedMemberId(null)
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setIsOpen(false)
        setSelectedMemberId(null)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    window.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("mousedown", handleClickOutside)
      window.removeEventListener("keydown", handleKeyDown)
    }
  }, [isOpen, computePortalPosition])

  // 실제 로그인한 내 계정 정보(프로필 이미지, 이메일)를 멤버 목록에 실시간 동기화
  const rawMembers: Member[] =
    members && members.length > 0
      ? members
      : [
        {
          id: createdById || currentUser?.id || 1,
          nickname: createdByName,
          email: null,
          profileImage: null,
          role: "OWNER",
        },
      ]

  const displayMembers: Member[] = rawMembers.map((m) => {
    const isMe =
      Boolean(currentUser) &&
      (Number(m.id) === currentUser?.id || m.nickname === currentUser?.nickname)

    if (isMe && currentUser) {
      return {
        ...m,
        nickname: currentUser.nickname || m.nickname,
        email: currentUser.email || m.email,
        profileImage: currentUser.profileImage || m.profileImage,
      }
    }
    return m
  })

  const isGuestViewer = readOnly || currentUserRole === "GUEST"
  const numericTripId = Number(tripId)

  // 실시간 접속자(Presence) 하트비트 등록 및 폴링 + 이탈 시 즉시 해제 (멤버 전용)
  useEffect(() => {
    if (isGuestViewer || !Number.isFinite(numericTripId) || numericTripId <= 0) {
      setPresence(null)
      return
    }
    let active = true
    const sessionId = getOrCreatePresenceSessionId()
    const capturedToken =
      typeof window !== "undefined" ? localStorage.getItem("accessToken") : null

    const sendBeat = async () => {
      try {
        const nextPresence = await tripService.sendPresenceHeartbeat(
          numericTripId,
          sessionId
        )
        if (active) {
          setPresence(nextPresence)
        }
      } catch {
        // 일시적 네트워크/백엔드 오류 시 기존 상태 유지
      }
    }

    void sendBeat()
    const intervalId = window.setInterval(() => {
      void sendBeat()
    }, 20_000)

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void sendBeat()
      }
    }

    const handlePageHide = () => {
      tripService.leavePresence(numericTripId, sessionId, capturedToken)
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("pagehide", handlePageHide)

    return () => {
      active = false
      window.clearInterval(intervalId)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("pagehide", handlePageHide)
      tripService.leavePresence(numericTripId, sessionId, capturedToken)
    }
  }, [numericTripId, currentUser?.id, isGuestViewer])

  const onlineLoggedInViewers = presence
    ? presence.viewers
        .filter((v) => !v.guest)
        .map((v) => {
          const isMe =
            Boolean(currentUser) && Number(v.userId) === currentUser?.id
          return {
            ...v,
            nickname:
              isMe && currentUser?.nickname
                ? currentUser.nickname
                : v.nickname,
            profileImage:
              isMe && currentUser?.profileImage
                ? currentUser.profileImage
                : v.profileImage,
          }
        })
    : currentUser && !isGuestViewer
      ? [
          {
            viewerKey: `user:${currentUser.id}`,
            guest: false,
            userId: currentUser.id,
            nickname: currentUser.nickname,
            profileImage: currentUser.profileImage,
            role: currentUserRole || "MEMBER",
          },
        ]
      : []

  const onlineUserIds = new Set(
    onlineLoggedInViewers
      .map((v) => Number(v.userId))
      .filter((id) => Number.isFinite(id) && id > 0)
  )

  const totalOnlineCount = onlineLoggedInViewers.length

  function handleCopyInviteLink(e?: React.MouseEvent) {
    if (e) e.stopPropagation()
    const targetSegment = sharePathSegment || String(tripId)
    const inviteUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/trips/${targetSegment}`
        : `https://wandermap.io/trips/${targetSegment}`

    navigator.clipboard.writeText(inviteUrl).catch(() => { })
    setCopied(true)
    onCopySuccess?.("동행자 초대 링크가 클립보드에 복사되었습니다.")
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div ref={containerRef} className="relative flex items-center gap-1.5">
      {/* 1. 헤더 우측 상단: 현재 실시간 접속 중인 사람만 초록 점과 함께 표시 */}
      <div className="flex items-center -space-x-1.5 pr-1">
        {onlineLoggedInViewers.map((viewer) => {
          const isMe =
            Boolean(currentUser) && Number(viewer.userId) === currentUser?.id

          return (
            <div key={viewer.viewerKey} className="relative group/avatar">
              <button
                type="button"
                onClick={() => {
                  const targetKey = viewer.userId != null ? String(viewer.userId) : null
                  if (isOpen && selectedMemberId === targetKey) {
                    setIsOpen(false)
                    setSelectedMemberId(null)
                  } else {
                    setSelectedMemberId(targetKey)
                    setIsOpen(true)
                  }
                }}
                className="relative flex items-center justify-center rounded-full transition-transform hover:scale-105 hover:z-20 focus:outline-none cursor-pointer"
                aria-label={`${viewer.nickname} 프로필`}
              >
                <MemberAvatarBadge
                  profileImage={viewer.profileImage}
                  nickname={viewer.nickname}
                  size="xs"
                />
                <span
                  className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-[#1A9E7A] ring-2 ring-white"
                  title="접속 중"
                />
              </button>

              {/* 호버 시 원더맵 스타일 툴팁 */}
              <div className="pointer-events-none invisible opacity-0 group-hover/avatar:visible group-hover/avatar:opacity-100 transition-all duration-150 absolute left-1/2 -translate-x-1/2 top-full mt-2 z-50 whitespace-nowrap rounded-xl bg-[#18181B] px-3 py-1.5 text-xs font-bold text-white shadow-lg">
                <span>
                  {viewer.nickname}
                  {isMe ? " (나)" : ""}
                </span>
                <span className="ml-1.5 text-[#34D399]">· 접속 중</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* 2. '공유' 드롭다운 토글 버튼 (링크 복사는 드롭다운 하단에서 제공) */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs sm:text-sm font-extrabold transition cursor-pointer ${isOpen
          ? "bg-[#18181B] text-white"
          : "bg-[#F8F8F6] hover:bg-[#EDFAF4] text-[#18181B] hover:text-[#1A9E7A] border border-[#E2E2DA]"
          }`}
      >
        <Users className="size-4 text-[#1A9E7A]" />
        <span>공유</span>
      </button>

      {/* 4. 클릭 시 열리는 함께하는 멤버 단일 리스트 팝오버 (모바일은 Portal로 바텀시트 위에 렌더링, 멤버 목록만 스크롤) */}
      {isOpen && (() => {
        const popoverCard = (
          <div
            ref={popoverRef}
            style={
              isMobileViewport && portalPos
                ? {
                    top: portalPos.top,
                    right: portalPos.right,
                    maxHeight: portalPos.maxHeight,
                  }
                : undefined
            }
            className={
              isMobileViewport && portalPos
                ? "fixed z-[120] w-[min(340px,calc(100vw-24px))] flex flex-col rounded-2xl border border-[#E2E2DA] bg-white shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 text-[#18181B]"
                : "absolute right-0 top-full mt-2.5 z-50 w-[320px] sm:w-[350px] max-h-[min(480px,calc(100dvh-96px))] flex flex-col rounded-2xl border border-[#E2E2DA] bg-white shadow-xl overflow-hidden animate-in fade-in zoom-in-95 duration-150 text-[#18181B]"
            }
          >
            <div className="shrink-0 flex items-center justify-between px-4 py-3 border-b border-[#E2E2DA] bg-[#FBFBF9]">
              <div className="flex items-center gap-2">
                <span className="text-xs sm:text-sm font-extrabold text-[#18181B]">
                  함께하는 멤버
                </span>
                <span className="rounded-lg bg-[#F4F4F0] px-2 py-0.5 text-xs font-extrabold text-[#52525B]">
                  {displayMembers.length}명
                </span>
              </div>
              {totalOnlineCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#EDFAF4] px-2 py-0.5 text-[11px] font-extrabold text-[#1A9E7A]">
                  <span className="size-1.5 rounded-full bg-[#1A9E7A]" />
                  {totalOnlineCount}명 접속 중
                </span>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#E2E2DA]/60 p-2">
            {[...displayMembers]
              .sort((a, b) => {
                const aOnline = onlineUserIds.has(Number(a.id)) ? 1 : 0
                const bOnline = onlineUserIds.has(Number(b.id)) ? 1 : 0
                if (aOnline !== bOnline) return bOnline - aOnline
                const aOwner = a.role === "OWNER" ? 1 : 0
                const bOwner = b.role === "OWNER" ? 1 : 0
                return bOwner - aOwner
              })
              .map((member) => {
                const memberKey = String(member.id)
                const isMe =
                  Boolean(currentUser) &&
                  (Number(member.id) === currentUser?.id ||
                    member.nickname === currentUser?.nickname)
                const isOwner = member.role === "OWNER"
                const isOnline = onlineUserIds.has(Number(member.id))
                const isExpanded = selectedMemberId === memberKey
                const pref = member.travelPreference

                return (
                  <div key={member.id} className="py-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedMemberId((prev) => (prev === memberKey ? null : memberKey))
                      }
                      className={`w-full flex items-center justify-between gap-3 rounded-xl px-2.5 py-2.5 text-left transition cursor-pointer ${
                        isExpanded ? "bg-[#F7FAF8]" : "hover:bg-[#F8F8F6]"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <MemberAvatarBadge
                            profileImage={member.profileImage}
                            nickname={member.nickname}
                            size="sm"
                          />
                          {isOnline && (
                            <span
                              className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full bg-[#1A9E7A] ring-2 ring-white"
                              title="접속 중"
                            />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-extrabold text-[#18181B] truncate">
                              {member.nickname}
                              {isMe ? "(나)" : ""}
                            </span>
                          </div>
                          <p
                            className={`text-xs font-medium truncate ${
                              isOnline ? "text-[#1A9E7A]" : "text-[#8A8A93]"
                            }`}
                          >
                            {isOnline ? "접속 중" : isOwner ? "여행 방 호스트" : "동행 멤버"}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isOwner && (
                          <span className="rounded-lg bg-[#EDFAF4] border border-[#1A9E7A]/25 px-2 py-0.5 text-[11px] font-extrabold text-[#1A9E7A]">
                            호스트
                          </span>
                        )}
                        <ChevronDown
                          className={`size-4 text-[#8A8A93] transition-transform ${
                            isExpanded ? "rotate-180 text-[#1A9E7A]" : ""
                          }`}
                        />
                      </div>
                    </button>

                    {/* 멤버 클릭 시 펼쳐지는 미니 프로필 (여행 취향) */}
                    {isExpanded && (
                      <div className="mx-2 mb-2 mt-1 rounded-2xl border border-[#E2E2DA] bg-[#FBFBF9] p-3 animate-in fade-in slide-in-from-top-1 duration-150">
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-[11px] font-extrabold text-[#6B6B72]">
                            여행 취향
                          </span>
                          {isMe && pref && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsOpen(false)
                                router.push("/mypage?openPreference=1")
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1A9E7A] hover:underline cursor-pointer"
                            >
                              <Edit3 className="size-3" />
                              <span>수정</span>
                            </button>
                          )}
                        </div>

                        {pref ? (
                          <TravelPreferenceChips preference={pref} compact />
                        ) : (
                          <div className="space-y-2">
                            <p className="text-xs font-medium text-[#8A8A93]">
                              아직 여행 취향을 등록하지 않았어요.
                            </p>
                            {isMe && (
                              <button
                                type="button"
                                onClick={() => {
                                  setIsOpen(false)
                                  router.push("/mypage?openPreference=1")
                                }}
                                className="inline-flex items-center gap-1 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] px-3 py-1.5 text-[11px] font-extrabold text-white transition cursor-pointer"
                              >
                                <span>내 취향 등록하기</span>
                                <ArrowRight className="size-3" />
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
          </div>

            {/* 하단 링크 복사 바 (항상 고정 노출) */}
            <div className="shrink-0 flex items-center justify-between gap-3 border-t border-[#E2E2DA] bg-[#FBFBF9] px-4 py-3">
              <span className="text-xs font-semibold text-[#6B6B72] truncate">
                링크를 공유해 동행자를 초대하세요
              </span>
              <button
                type="button"
                onClick={handleCopyInviteLink}
                className={`shrink-0 flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition cursor-pointer ${copied
                  ? "bg-[#1A9E7A] text-white"
                  : "bg-[#18181B] hover:bg-[#27272A] text-white"
                  }`}
              >
                {copied ? (
                  <>
                    <Check className="size-3.5" />
                    <span>복사 완료</span>
                  </>
                ) : (
                  <>
                    <Link2 className="size-3.5" />
                    <span>링크 복사</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )

        if (isMobileViewport && portalPos && typeof document !== "undefined") {
          return createPortal(popoverCard, document.body)
        }
        return popoverCard
      })()}
    </div>
  )
}
