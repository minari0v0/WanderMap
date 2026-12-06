"use client"

import React from "react"
import { Lock, LogIn, UserPlus, Loader2 } from "lucide-react"

export interface GuestLockNoticeProps {
  message: string
  subMessage?: string
  mode?: "unauthenticated" | "non-member" | null
  compact?: boolean
  isJoining?: boolean
  onLogin?: () => void
  onJoin?: () => void
}

export function GuestLockNotice({
  message,
  subMessage,
  mode = "unauthenticated",
  compact = false,
  isJoining = false,
  onLogin,
  onJoin,
}: GuestLockNoticeProps) {
  const showJoin = mode === "non-member" && Boolean(onJoin)
  const showLogin = mode !== "non-member" && Boolean(onLogin)

  if (compact) {
    return (
      <div className="py-3 px-2 text-center space-y-2.5">
        <div className="mx-auto flex size-8 items-center justify-center rounded-xl bg-[#F4F4F0] text-[#71717A]">
          <Lock className="size-4" />
        </div>
        <p className="text-xs font-bold text-[#52525B] leading-snug break-keep">
          {message}
        </p>
        {showJoin && (
          <button
            type="button"
            disabled={isJoining}
            onClick={onJoin}
            className="inline-flex items-center gap-1 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-50 transition cursor-pointer"
          >
            {isJoining ? <Loader2 className="size-3 animate-spin" /> : <UserPlus className="size-3" />}
            <span>이 여행에 참여하기</span>
          </button>
        )}
        {showLogin && (
          <button
            type="button"
            onClick={onLogin}
            className="inline-flex items-center gap-1 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] px-3 py-1.5 text-[11px] font-extrabold text-white transition cursor-pointer"
          >
            <LogIn className="size-3" />
            <span>로그인하고 함께 보기</span>
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="h-full min-h-[240px] rounded-2xl border border-dashed border-[#E2E2DA] bg-[#FBFBF9] p-6 flex flex-col items-center justify-center text-center gap-3">
      <span className="flex size-11 items-center justify-center rounded-2xl bg-[#F4F4F0] text-[#71717A]">
        <Lock className="size-5" />
      </span>
      <div className="space-y-1 max-w-xs">
        <p className="text-sm font-extrabold text-[#18181B] break-keep">{message}</p>
        {subMessage && (
          <p className="text-xs font-medium text-[#71717A] leading-relaxed break-keep">
            {subMessage}
          </p>
        )}
      </div>

      {showJoin && (
        <button
          type="button"
          disabled={isJoining}
          onClick={onJoin}
          className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] px-4 py-2 text-xs font-extrabold text-white disabled:opacity-50 transition shadow-xs cursor-pointer"
        >
          {isJoining ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
          <span>이 여행에 참여하기</span>
        </button>
      )}
      {showLogin && (
        <button
          type="button"
          onClick={onLogin}
          className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] hover:bg-[#158063] px-4 py-2 text-xs font-extrabold text-white transition shadow-xs cursor-pointer"
        >
          <LogIn className="size-3.5" />
          <span>로그인하고 함께 편집</span>
        </button>
      )}
    </div>
  )
}
