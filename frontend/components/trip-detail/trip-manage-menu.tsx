"use client"

import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  CheckCircle2,
  LogOut,
  MoreHorizontal,
  RotateCcw,
  Settings,
  Trash2,
} from "lucide-react"
import { tripService, type TripResponse } from "@/lib/trip-service"
import { TripSettingsModal } from "@/components/modals/trip-settings-modal"
import { showConfirm, showToast } from "@/components/ui/system-alert"

export interface TripManageMenuProps {
  trip: TripResponse
  currentUserId?: number
  onTripUpdated?: (updatedTrip: TripResponse) => void
  onTripRemoved?: (tripId: number) => void
  buttonClassName?: string
  align?: "left" | "right"
}

export function TripManageMenu({
  trip,
  currentUserId,
  onTripUpdated,
  onTripRemoved,
  buttonClassName,
  align = "right",
}: TripManageMenuProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const dropdownRef = useRef<HTMLDivElement | null>(null)

  const computeMenuPosition = () => {
    const rect = buttonRef.current?.getBoundingClientRect()
    if (!rect || typeof window === "undefined") return
    const menuWidth = 176 // w-44
    const estimatedHeight = 170
    let left = align === "left" ? rect.left : rect.right - menuWidth
    left = Math.max(8, Math.min(left, window.innerWidth - menuWidth - 8))
    const openUpward = rect.bottom + estimatedHeight + 12 > window.innerHeight
    const top = openUpward
      ? Math.max(8, rect.top - estimatedHeight - 6)
      : rect.bottom + 6
    setMenuPos({ top, left })
  }

  useEffect(() => {
    if (!isOpen) return
    computeMenuPosition()
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node
      if (
        menuRef.current?.contains(target) ||
        dropdownRef.current?.contains(target)
      ) {
        return
      }
      setIsOpen(false)
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false)
    }
    function handleViewportChange() {
      setIsOpen(false)
    }
    document.addEventListener("mousedown", handleOutside)
    window.addEventListener("keydown", handleEsc)
    window.addEventListener("resize", handleViewportChange)
    window.addEventListener("scroll", handleViewportChange, true)
    return () => {
      document.removeEventListener("mousedown", handleOutside)
      window.removeEventListener("keydown", handleEsc)
      window.removeEventListener("resize", handleViewportChange)
      window.removeEventListener("scroll", handleViewportChange, true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, align])

  const members = trip.members || []
  const isOwner =
    members.some((m) => m.id === currentUserId && m.role === "OWNER") ||
    (currentUserId != null && trip.createdById === currentUserId)
  const otherMembers = members.filter((m) => m.id !== currentUserId)
  const canLeave = !isOwner || otherMembers.length > 0
  const nextOwner = isOwner && otherMembers.length > 0 ? otherMembers[0] : null
  const isCompleted = trip.status === "COMPLETED"

  async function handleToggleStatus(e: React.MouseEvent) {
    e.stopPropagation()
    setIsOpen(false)
    const nextStatus = isCompleted ? "PLANNING" : "COMPLETED"
    setBusy(true)
    try {
      const updated = await tripService.updateTripStatus(trip.id, nextStatus)
      onTripUpdated?.(updated)
      window.dispatchEvent(new Event("wandermap:trips-updated"))
      showToast(
        nextStatus === "COMPLETED"
          ? "여행을 완료 상태로 변경했습니다."
          : "여행을 계획 중 상태로 되돌렸습니다.",
        "success"
      )
    } catch {
      showToast("여행 상태 변경에 실패했습니다.", "error")
    } finally {
      setBusy(false)
    }
  }

  function handleLeaveClick(e: React.MouseEvent) {
    e.stopPropagation()
    setIsOpen(false)

    const confirmMessage = nextOwner
      ? `‘${nextOwner.nickname}’님이 새 방장이 돼요.\n내 투표는 삭제되고, 장소·지출 기록은 남아요.`
      : "내 투표는 삭제되고,\n등록한 장소와 지출 기록은 남아요."

    showConfirm(
      confirmMessage,
      async () => {
        setBusy(true)
        try {
          const res = await tripService.leaveTrip(trip.id)
          window.dispatchEvent(new Event("wandermap:trips-updated"))
          if (res.newOwnerNickname) {
            showToast(
              `여행에서 나갔습니다. ${res.newOwnerNickname}님이 새 방장이 되었어요.`,
              "success"
            )
          } else {
            showToast("여행에서 나갔습니다.", "success")
          }
          onTripRemoved?.(trip.id)
        } catch (err: unknown) {
          const axiosLike = err as {
            response?: { data?: { message?: string; error?: string } }
          }
          showToast(
            axiosLike?.response?.data?.message ||
              axiosLike?.response?.data?.error ||
              "여행 나가기에 실패했습니다.",
            "error"
          )
        } finally {
          setBusy(false)
        }
      },
      {
        title: "여행에서 나갈까요?",
        confirmText: "나가기",
        cancelText: "취소",
        type: "warning",
      }
    )
  }

  function handleDeleteClick(e: React.MouseEvent) {
    e.stopPropagation()
    setIsOpen(false)

    showConfirm(
      "일정·지출·여행 기록이 모두 삭제되며\n삭제 후에는 되돌릴 수 없어요.",
      async () => {
        setBusy(true)
        try {
          await tripService.deleteTrip(trip.id)
          window.dispatchEvent(new Event("wandermap:trips-updated"))
          showToast("여행이 삭제되었습니다.", "success")
          onTripRemoved?.(trip.id)
        } catch (err: unknown) {
          const axiosLike = err as {
            response?: { data?: { message?: string; error?: string } }
          }
          showToast(
            axiosLike?.response?.data?.message ||
              axiosLike?.response?.data?.error ||
              "여행 삭제에 실패했습니다.",
            "error"
          )
        } finally {
          setBusy(false)
        }
      },
      {
        title: "여행을 삭제할까요?",
        confirmText: "삭제",
        cancelText: "취소",
        type: "error",
      }
    )
  }

  return (
    <>
      <div
        ref={menuRef}
        className="relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          ref={buttonRef}
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation()
            if (!isOpen) computeMenuPosition()
            setIsOpen((prev) => !prev)
          }}
          aria-label="여행 관리 메뉴"
          title="여행 관리"
          className={
            buttonClassName ||
            "flex size-8 items-center justify-center rounded-xl border border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#4CA69A]/60 hover:text-[#18181B] transition cursor-pointer disabled:opacity-40"
          }
        >
          <MoreHorizontal className="size-4" />
        </button>

        {isOpen &&
          menuPos &&
          typeof document !== "undefined" &&
          createPortal(
            <div
              ref={dropdownRef}
              onClick={(e) => e.stopPropagation()}
              style={{ top: menuPos.top, left: menuPos.left }}
              className="fixed z-[120] w-44 rounded-2xl border border-[#E2E2DA] bg-white p-1.5 shadow-xl animate-in fade-in zoom-in-95 duration-100"
            >
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIsOpen(false)
                      setIsSettingsOpen(true)
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-[#27272A] hover:bg-[#F4F4F0] transition cursor-pointer"
                  >
                    <Settings className="size-3.5 text-[#52525B]" />
                    <span>여행 설정</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleStatus}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-[#27272A] hover:bg-[#F4F4F0] transition cursor-pointer"
                  >
                    {isCompleted ? (
                      <>
                        <RotateCcw className="size-3.5 text-[#52525B]" />
                        <span>계획 중으로 변경</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="size-3.5 text-[#1A9E7A]" />
                        <span>여행 완료 처리</span>
                      </>
                    )}
                  </button>
                </>
              )}

              {canLeave && (
                <button
                  type="button"
                  onClick={handleLeaveClick}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-[#27272A] hover:bg-[#F4F4F0] transition cursor-pointer"
                >
                  <LogOut className="size-3.5 text-[#52525B]" />
                  <span>여행 나가기</span>
                </button>
              )}

              {isOwner && (
                <>
                  <div className="my-1 h-px bg-[#EFEFE9]" />
                  <button
                    type="button"
                    onClick={handleDeleteClick}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-bold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                  >
                    <Trash2 className="size-3.5" />
                    <span>여행 삭제</span>
                  </button>
                </>
              )}
            </div>,
            document.body
          )}
      </div>

      {isOwner && (
        <TripSettingsModal
          isOpen={isSettingsOpen}
          trip={trip}
          currentUserId={currentUserId}
          onClose={() => setIsSettingsOpen(false)}
          onUpdated={(updated) => onTripUpdated?.(updated)}
        />
      )}
    </>
  )
}
