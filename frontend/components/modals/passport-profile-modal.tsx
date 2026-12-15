"use client"

import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  ArrowUpRight,
  Camera,
  Check,
  Compass,
  Loader2,
  MapPin,
  Pencil,
  Plane,
  Smile,
  Stamp,
  Upload,
  X,
} from "lucide-react"
import {
  authService,
  DEFAULT_PROFILE_IMAGE,
  getDisplayAccountLabel,
  getProfileEmoji,
  isCustomImageAvatar,
  type UserResponse,
} from "@/lib/auth-service"
import type { TripResponse } from "@/lib/trip-service"
import { UserAvatar } from "@/components/ui/user-avatar"
import { uploadImageToCloudinary } from "@/lib/cloudinary"
import { showToast } from "@/components/ui/system-alert"

const EMOJI_LIST = [
  "🐹",
  "🐰",
  "😺",
  "🐶",
  "🦊",
  "🦔",
  "🐘",
  "🐻",
  "❄️",
  "🐵",
  "🐼",
  "🦁",
]

const BG_COLOR_LIST = [
  { id: "sage", bg: "bg-[#EDFAF4]", border: "border-[#BDEBDC]" },
  { id: "peach", bg: "bg-[#FFF4EE]", border: "border-[#FFE2D1]" },
  { id: "sand", bg: "bg-[#F7F6F3]", border: "border-[#E6E3DC]" },
  { id: "coral", bg: "bg-[#FFF0F0]", border: "border-[#FFDAD6]" },
  { id: "silver", bg: "bg-[#F2F4F6]", border: "border-[#E5E8EB]" },
  { id: "bluegray", bg: "bg-[#ECEFF2]", border: "border-[#CFD8E3]" },
  { id: "lavender", bg: "bg-[#F1F0F5]", border: "border-[#DFDCEB]" },
  { id: "white", bg: "bg-white", border: "border-[#E2E2DA]" },
]

export interface PassportProfileModalProps {
  isOpen: boolean
  user: UserResponse | null
  trips: TripResponse[]
  onClose: () => void
  onUserUpdated: (updated: UserResponse) => void
  onNavigateMyPage: () => void
}

export function PassportProfileModal({
  isOpen,
  user,
  trips,
  onClose,
  onUserUpdated,
  onNavigateMyPage,
}: PassportProfileModalProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [showAvatarPicker, setShowAvatarPicker] = useState(false)
  const [avatarTab, setAvatarTab] = useState<"emoji" | "custom">("emoji")
  const [editNickname, setEditNickname] = useState("")
  const [editBio, setEditBio] = useState("")
  const [editProfileImg, setEditProfileImg] = useState(DEFAULT_PROFILE_IMAGE)
  const [isNicknameChecked, setIsNicknameChecked] = useState(true)
  const [nicknameMsg, setNicknameMsg] = useState("")
  const [nicknameStatus, setNicknameStatus] = useState<"none" | "success" | "error">("none")
  const [suggestedNickname, setSuggestedNickname] = useState<string | null>(null)
  const [isCheckingNickname, setIsCheckingNickname] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [justIssued, setJustIssued] = useState(false)

  // 원형 캔버스 크롭 상태 (기존 ProfileEditModal과 100% 동일)
  const [rawImage, setRawImage] = useState<string | null>(null)
  const [imageObj, setImageObj] = useState<HTMLImageElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [minZoom, setMinZoom] = useState(0.1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [isDragging, setIsDragging] = useState(false)
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 })

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (isOpen && user) {
      const initialImg = user.profileImage || DEFAULT_PROFILE_IMAGE
      setIsEditing(false)
      setShowAvatarPicker(false)
      setAvatarTab(isCustomImageAvatar(initialImg) ? "custom" : "emoji")
      setRawImage(isCustomImageAvatar(initialImg) ? initialImg : null)
      setEditNickname(user.nickname || "")
      setEditBio(user.bio || "")
      setEditProfileImg(initialImg)
      setIsNicknameChecked(true)
      setNicknameMsg("")
      setNicknameStatus("none")
      setSuggestedNickname(null)
      setJustIssued(false)
    }
  }, [isOpen, user])

  useEffect(() => {
    if (!isOpen) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (isEditing) {
          setIsEditing(false)
          setShowAvatarPicker(false)
        } else {
          onClose()
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [isOpen, isEditing, onClose])

  // 이미지 파일 로드 시 초기 줌 배율 계산
  useEffect(() => {
    if (!rawImage) {
      setImageObj(null)
      return
    }
    const img = new Image()
    img.crossOrigin = "anonymous"
    img.src = rawImage
    img.onload = () => {
      setImageObj(img)
      const scaleX = 220 / img.width
      const scaleY = 220 / img.height
      const initialScale = Math.min(scaleX, scaleY)
      setMinZoom(initialScale * 0.5)
      setZoom(initialScale)
      setOffset({ x: 0, y: 0 })
    }
  }, [rawImage])

  // 원형 캔버스 실시간 드로잉
  useEffect(() => {
    if (!showAvatarPicker || avatarTab !== "custom" || !imageObj || !canvasRef.current) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    ctx.clearRect(0, 0, canvas.width, canvas.height)

    // 1. 배경 블러 채우기
    ctx.save()
    ctx.filter = "blur(18px) brightness(0.92)"
    const coverScale = Math.max(canvas.width / imageObj.width, canvas.height / imageObj.height)
    const bgW = imageObj.width * coverScale
    const bgH = imageObj.height * coverScale
    ctx.drawImage(imageObj, (canvas.width - bgW) / 2, (canvas.height - bgH) / 2, bgW, bgH)
    ctx.restore()

    // 2. 메인 이미지 드로잉
    const drawW = imageObj.width * zoom
    const drawH = imageObj.height * zoom
    const drawX = (canvas.width - drawW) / 2 + offset.x
    const drawY = (canvas.height - drawH) / 2 + offset.y
    ctx.drawImage(imageObj, drawX, drawY, drawW, drawH)
  }, [imageObj, zoom, offset, avatarTab, showAvatarPicker])

  // 캔버스 마우스 휠 줌 (passive: false)
  useEffect(() => {
    if (!isOpen || !isEditing || !showAvatarPicker || avatarTab !== "custom" || !imageObj) return
    const canvas = canvasRef.current
    if (!canvas) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const zoomStep = minZoom * 0.15
      const delta = e.deltaY < 0 ? zoomStep : -zoomStep
      setZoom((prev) => Math.min(Math.max(prev + delta, minZoom), minZoom * 6))
    }
    canvas.addEventListener("wheel", onWheel, { passive: false })
    return () => canvas.removeEventListener("wheel", onWheel)
  }, [isOpen, isEditing, showAvatarPicker, avatarTab, imageObj, minZoom])

  if (!isOpen || !user || typeof document === "undefined") return null

  const passportNo = `WM-${String(user.id).padStart(5, "0")}`
  const uniqueDestinations = Array.from(
    new Set(trips.map((t) => t.destination).filter(Boolean))
  )
  const displayAccount = getDisplayAccountLabel(user)
  const activeNickname = isEditing ? editNickname.trim() || user.nickname : user.nickname
  const mrzName = (activeNickname || "TRAVELER")
    .replace(/\s+/g, "<")
    .toUpperCase()
    .slice(0, 16)

  const currentEmoji = getProfileEmoji(editProfileImg)
  const currentBgId = editProfileImg.match(/\?bg=([a-z]+)/)?.[1] || "sage"

  function handleEnterEdit() {
    if (user && user.provider === "LOCAL" && !user.emailVerified) {
      showToast("프로필을 수정하려면 먼저 이메일 인증을 완료해 주세요.", "warning")
      return
    }
    const initialImg = user?.profileImage || DEFAULT_PROFILE_IMAGE
    setEditNickname(user?.nickname || "")
    setEditBio(user?.bio || "")
    setEditProfileImg(initialImg)
    setAvatarTab(isCustomImageAvatar(initialImg) ? "custom" : "emoji")
    setRawImage(isCustomImageAvatar(initialImg) ? initialImg : null)
    setIsNicknameChecked(true)
    setNicknameMsg("")
    setNicknameStatus("none")
    setSuggestedNickname(null)
    setShowAvatarPicker(false)
    setIsEditing(true)
  }

  async function handleCheckNickname() {
    const trimmed = editNickname.trim()
    if (trimmed.length < 2 || trimmed.length > 16) {
      setNicknameMsg("닉네임은 2~16자 이내로 입력해 주세요.")
      setNicknameStatus("error")
      setIsNicknameChecked(false)
      return
    }
    if (trimmed === user?.nickname) {
      setNicknameMsg("현재 사용 중인 닉네임입니다.")
      setNicknameStatus("success")
      setIsNicknameChecked(true)
      setSuggestedNickname(null)
      return
    }
    setIsCheckingNickname(true)
    setSuggestedNickname(null)
    try {
      const { duplicate, suggestedNickname: suggestion } =
        await authService.checkNicknameWithSuggestion(trimmed, user?.id)
      if (duplicate) {
        setNicknameMsg("이미 사용 중인 닉네임이에요.")
        setNicknameStatus("error")
        setIsNicknameChecked(false)
        setSuggestedNickname(suggestion)
      } else {
        setNicknameMsg("사용 가능한 닉네임입니다.")
        setNicknameStatus("success")
        setIsNicknameChecked(true)
      }
    } catch {
      setNicknameMsg("확인 중 오류가 발생했습니다.")
      setNicknameStatus("error")
    } finally {
      setIsCheckingNickname(false)
    }
  }

  function handleSelectPhotoFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setRawImage(reader.result as string)
      setAvatarTab("custom")
    }
    reader.readAsDataURL(file)
  }

  async function handleSavePassport() {
    if (!user) return
    const trimmedNickname = editNickname.trim()
    if (trimmedNickname.length < 2 || trimmedNickname.length > 16) {
      setNicknameMsg("닉네임은 2~16자 이내로 입력해 주세요.")
      setNicknameStatus("error")
      return
    }
    if (trimmedNickname !== user.nickname && !isNicknameChecked) {
      setNicknameMsg("닉네임 중복 확인을 먼저 눌러 주세요.")
      setNicknameStatus("error")
      return
    }

    setIsSaving(true)
    try {
      let finalProfileImage = editProfileImg

      // 직접 사진 업로드 탭에서 크롭한 이미지가 있으면 캔버스에서 WebP 추출 후 Cloudinary 업로드
      if (avatarTab === "custom" && imageObj && canvasRef.current) {
        const croppedDataUrl = canvasRef.current.toDataURL("image/webp", 0.85)
        finalProfileImage = await uploadImageToCloudinary(croppedDataUrl, {
          maxDimension: 480,
          quality: 0.85,
        })
      }

      const updated = await authService.updateProfile({
        userId: user.id,
        nickname: trimmedNickname,
        profileImage: finalProfileImage,
        bio: editBio.trim(),
      })
      onUserUpdated(updated)
      setIsEditing(false)
      setShowAvatarPicker(false)
      setJustIssued(true)
      showToast("프로필이 저장되었습니다.", "success")
      setTimeout(() => setJustIssued(false), 2600)
    } catch (err: unknown) {
      const axiosLike = err as {
        response?: { data?: { message?: string; error?: string } }
      }
      showToast(
        axiosLike?.response?.data?.message ||
          axiosLike?.response?.data?.error ||
          "프로필 저장에 실패했습니다.",
        "error"
      )
    } finally {
      setIsSaving(false)
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[520px] overflow-hidden rounded-[30px] border border-[#D4E4DF] bg-[#FCFCFA] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 여권 상단 헤더 밴드 */}
        <div className="relative bg-gradient-to-r from-[#1A5E52] via-[#1E7566] to-[#268775] px-7 py-5 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="flex size-9 items-center justify-center rounded-full bg-white/15 ring-1 ring-white/25">
                <Compass className="size-5 text-[#D9F7EE]" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-[11px] font-bold tracking-[0.22em] text-[#C8F3E7] uppercase">
                    WANDERMAP PASSPORT
                  </p>
                  {isEditing && (
                    <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-white">
                      수정 중
                    </span>
                  )}
                </div>
                <p className="mt-0.5 font-mono text-xs font-semibold text-white/90">
                  NO. {passportNo}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex size-9 items-center justify-center rounded-full bg-white/10 text-white/85 hover:bg-white/20 hover:text-white transition cursor-pointer"
              aria-label="닫기"
            >
              <X className="size-4.5" />
            </button>
          </div>
        </div>

        {/* 저장 완료 스탬프 배지 */}
        {justIssued && !isEditing && (
          <div className="pointer-events-none absolute right-6 top-[88px] z-10 rotate-[-10deg] rounded-2xl border-2 border-[#1A9E7A]/70 bg-[#EDFAF4]/95 px-3 py-1.5 text-[#148466] shadow-sm animate-in zoom-in-75 duration-200">
            <div className="flex items-center gap-1.5">
              <Stamp className="size-4" />
              <span className="font-mono text-xs font-black tracking-widest">
                UPDATED
              </span>
            </div>
          </div>
        )}

        {/* 여권 신원 정보 / 인라인 수정 영역 */}
        <div className="max-h-[76vh] overflow-y-auto px-7 pt-7 pb-6 space-y-5">
          <div className="flex items-start gap-5">
            {/* 여권 사진 프레임 */}
            <div className="relative shrink-0">
              <div className="rounded-2xl border border-[#D4E4DF] bg-white p-2 shadow-xs">
                <UserAvatar
                  profileImage={isEditing ? editProfileImg : user.profileImage}
                  nickname={activeNickname}
                  size="xl"
                  className="!size-[96px] !rounded-xl [&>span]:!text-5xl"
                />
              </div>
              {isEditing && (
                <button
                  type="button"
                  onClick={() => setShowAvatarPicker((prev) => !prev)}
                  className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl border border-[#D4E4DF] bg-white py-1.5 text-[11px] font-extrabold text-[#1D4B45] hover:bg-[#EBF5F3] transition cursor-pointer"
                >
                  <Camera className="size-3 text-[#3B8E83]" />
                  <span>{showAvatarPicker ? "닫기" : "사진 변경"}</span>
                </button>
              )}
            </div>

            {/* 인적 사항 */}
            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#7D8F8B] uppercase">
                  TRAVELER
                </p>
                {isEditing ? (
                  <div className="mt-1 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editNickname}
                        maxLength={16}
                        onChange={(e) => {
                          setEditNickname(e.target.value)
                          setIsNicknameChecked(e.target.value.trim() === user.nickname)
                          setNicknameMsg("")
                          setNicknameStatus("none")
                          setSuggestedNickname(null)
                        }}
                        placeholder="닉네임 (2~16자)"
                        className="min-w-0 flex-1 border-b-2 border-[#4CA69A] bg-transparent pb-1 text-xl font-black text-[#18181B] outline-none placeholder:text-[#B4B4BC]"
                      />
                      <button
                        type="button"
                        disabled={
                          isCheckingNickname ||
                          !editNickname.trim() ||
                          editNickname.trim() === user.nickname
                        }
                        onClick={() => void handleCheckNickname()}
                        className="shrink-0 rounded-xl bg-[#EBF5F3] px-2.5 py-1.5 text-[11px] font-extrabold text-[#1D4B45] hover:bg-[#DCECE9] transition cursor-pointer disabled:opacity-40"
                      >
                        {isCheckingNickname ? "확인 중" : "중복 확인"}
                      </button>
                    </div>
                    {nicknameMsg && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p
                          className={`text-[11px] font-bold ${
                            nicknameStatus === "success"
                              ? "text-[#1A9E7A]"
                              : "text-rose-500"
                          }`}
                        >
                          {nicknameMsg}
                        </p>
                        {nicknameStatus === "error" && suggestedNickname && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditNickname(suggestedNickname)
                              setIsNicknameChecked(true)
                              setNicknameStatus("success")
                              setNicknameMsg("사용 가능한 닉네임입니다.")
                              setSuggestedNickname(null)
                            }}
                            className="rounded-full border border-[#8BD0C5] bg-[#EAF6F5] px-2 py-0.5 text-[11px] font-bold text-[#175952] hover:bg-[#DCF0EE] transition cursor-pointer"
                          >
                            &lsquo;{suggestedNickname}&rsquo; 사용하기
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <h3 className="mt-0.5 truncate text-2xl font-black tracking-tight text-[#18181B]">
                    {user.nickname}
                  </h3>
                )}
              </div>

              <div>
                <p className="text-[11px] font-bold tracking-[0.14em] text-[#7D8F8B] uppercase">
                  ACCOUNT
                </p>
                <p className="mt-0.5 truncate text-sm font-semibold text-[#3F3F46]">
                  {displayAccount}
                </p>
              </div>
            </div>
          </div>

          {/* 프로필 사진 선택 & 원형 캔버스 크롭 패널 */}
          {isEditing && showAvatarPicker && (
            <div className="rounded-2xl border border-[#DCE8E5] bg-[#F4F9F7] p-4 space-y-3.5">
              {/* 탭 전환: 이모지 & 배경 | 직접 사진 업로드 */}
              <div className="grid grid-cols-2 rounded-xl bg-[#E5EFEC] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAvatarTab("emoji")
                    if (!editProfileImg.startsWith("emoji:")) {
                      setEditProfileImg(`emoji:${currentEmoji}?bg=${currentBgId}`)
                    }
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    avatarTab === "emoji"
                      ? "bg-white text-[#1D4B45] shadow-2xs"
                      : "text-[#5E7470] hover:text-[#1D4B45]"
                  }`}
                >
                  <Smile className="size-3.5" />
                  <span>이모지 &amp; 배경</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAvatarTab("custom")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-extrabold transition cursor-pointer ${
                    avatarTab === "custom"
                      ? "bg-white text-[#1D4B45] shadow-2xs"
                      : "text-[#5E7470] hover:text-[#1D4B45]"
                  }`}
                >
                  <Camera className="size-3.5" />
                  <span>직접 사진 업로드</span>
                </button>
              </div>

              {avatarTab === "emoji" ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-6 gap-1.5">
                    {EMOJI_LIST.map((emoji) => {
                      const selected =
                        editProfileImg.startsWith("emoji:") && currentEmoji === emoji
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() =>
                            setEditProfileImg(`emoji:${emoji}?bg=${currentBgId}`)
                          }
                          className={`flex h-10 items-center justify-center rounded-xl border text-xl transition cursor-pointer ${
                            selected
                              ? "border-[#1A9E7A] bg-white shadow-xs scale-105"
                              : "border-transparent bg-white/70 hover:bg-white"
                          }`}
                        >
                          {emoji}
                        </button>
                      )
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-0.5">
                    {BG_COLOR_LIST.map((c) => {
                      const active = currentBgId === c.id
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() =>
                            setEditProfileImg(`emoji:${currentEmoji}?bg=${c.id}`)
                          }
                          className={`flex size-7 items-center justify-center rounded-full border-2 transition cursor-pointer ${c.bg} ${
                            active ? "border-[#1A9E7A] scale-110" : c.border
                          }`}
                        >
                          {active && <Check className="size-3.5 text-[#1A9E7A]" />}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center space-y-3">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleSelectPhotoFile}
                  />

                  {imageObj ? (
                    <>
                      <div className="relative overflow-hidden rounded-full border-2 border-[#4CA69A] shadow-sm">
                        <canvas
                          ref={canvasRef}
                          width={220}
                          height={220}
                          onMouseDown={(e) => {
                            setIsDragging(true)
                            setDragStart({
                              x: e.clientX - offset.x,
                              y: e.clientY - offset.y,
                            })
                          }}
                          onMouseMove={(e) => {
                            if (!isDragging) return
                            setOffset({
                              x: e.clientX - dragStart.x,
                              y: e.clientY - dragStart.y,
                            })
                          }}
                          onMouseUp={() => setIsDragging(false)}
                          onMouseLeave={() => setIsDragging(false)}
                          onTouchStart={(e) => {
                            if (e.touches.length !== 1) return
                            setIsDragging(true)
                            setDragStart({
                              x: e.touches[0].clientX - offset.x,
                              y: e.touches[0].clientY - offset.y,
                            })
                          }}
                          onTouchMove={(e) => {
                            if (!isDragging || e.touches.length !== 1) return
                            setOffset({
                              x: e.touches[0].clientX - dragStart.x,
                              y: e.touches[0].clientY - dragStart.y,
                            })
                          }}
                          onTouchEnd={() => setIsDragging(false)}
                          className="size-[196px] cursor-grab active:cursor-grabbing touch-none"
                        />
                      </div>

                      <div className="flex w-full items-center gap-3 px-1">
                        <span className="text-[11px] font-bold text-[#5E7470] shrink-0">
                          확대
                        </span>
                        <input
                          type="range"
                          min={minZoom}
                          max={minZoom * 6}
                          step={minZoom * 0.05}
                          value={zoom}
                          onChange={(e) => setZoom(Number(e.target.value))}
                          className="flex-1 accent-[#1A9E7A]"
                        />
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#C8E0DB] bg-white px-2.5 py-1 text-[11px] font-extrabold text-[#1D4B45] hover:bg-[#EBF5F3] transition cursor-pointer"
                        >
                          <Upload className="size-3" />
                          <span>다른 사진</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#C8E0DB] bg-white/80 py-7 text-xs font-bold text-[#4B6661] hover:border-[#4CA69A] hover:bg-white transition cursor-pointer"
                    >
                      <Upload className="size-5 text-[#3B8E83]" />
                      <span>사진 파일 선택 (드래그·휠 줌으로 위치 조정)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 한 줄 소개 */}
          {(isEditing || user.bio) && (
            <div className="rounded-2xl border border-[#E2ECE9] bg-[#F4F9F7] px-4.5 py-3.5">
              <p className="text-[11px] font-bold tracking-[0.14em] text-[#6B8580] uppercase mb-1.5">
                MEMO
              </p>
              {isEditing ? (
                <textarea
                  rows={2}
                  maxLength={200}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="나만의 여행 한 줄 메모를 남겨 보세요"
                  className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed font-semibold text-[#233633] placeholder:text-[#96A9A4] outline-none"
                />
              ) : (
                <p className="text-[13.5px] leading-relaxed font-semibold text-[#233633]">
                  {user.bio}
                </p>
              )}
            </div>
          )}

          {/* 여행 스탬프 요약 */}
          {!isEditing && (
            <div className="grid grid-cols-[136px_1fr] gap-3">
              <div className="rounded-2xl border border-[#E2E2DA] bg-white px-4 py-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#6B7876]">
                  <Plane className="size-3.5 text-[#3B8E83]" />
                  <span>참여 여행</span>
                </div>
                <p className="mt-1.5 text-2xl font-black text-[#18181B] tabular-nums">
                  {trips.length}
                  <span className="ml-1 text-sm font-bold text-[#7A8583]">개</span>
                </p>
              </div>

              <div className="rounded-2xl border border-[#E2E2DA] bg-white px-4 py-3.5 min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#6B7876]">
                  <MapPin className="size-3.5 text-[#3B8E83]" />
                  <span>다녀온 도시</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {uniqueDestinations.length > 0 ? (
                    <>
                      {uniqueDestinations.slice(0, 4).map((city) => (
                        <span
                          key={city}
                          className="inline-flex items-center rounded-lg bg-[#EBF5F3] px-2.5 py-0.5 text-xs font-bold text-[#1D4B45]"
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
          )}

          {/* 액션 버튼 */}
          <div className="flex items-center gap-2.5 pt-1">
            {isEditing ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false)
                    setShowAvatarPicker(false)
                  }}
                  className="inline-flex h-11 items-center justify-center rounded-2xl border border-[#DCE4E2] bg-white hover:bg-[#F4F8F7] px-5 text-sm font-extrabold text-[#52525B] transition cursor-pointer"
                >
                  취소
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSavePassport()}
                  className="flex-1 inline-flex h-11 items-center justify-center gap-1.5 rounded-2xl bg-[#1A9E7A] hover:bg-[#148466] px-4 text-sm font-extrabold text-white shadow-xs transition cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Check className="size-4" />
                  )}
                  <span>저장</span>
                </button>
              </>
            ) : (
              <>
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
                  className="inline-flex h-11 items-center justify-center gap-1 rounded-2xl border border-[#DCE4E2] bg-white hover:bg-[#F4F8F7] px-5 text-sm font-extrabold text-[#2E403D] transition cursor-pointer"
                >
                  <span>마이페이지</span>
                  <ArrowUpRight className="size-4 text-[#3B8E83]" />
                </button>
              </>
            )}
          </div>
        </div>

        {/* 여권 하단 MRZ 장식 스트립 */}
        <div className="border-t border-dashed border-[#DDE6E3] bg-[#F3F7F6] px-7 py-3 font-mono text-[11px] tracking-[0.18em] text-[#849994] select-none overflow-hidden whitespace-nowrap">
          P&lt;WDR{mrzName}&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;&lt;{passportNo}&lt;&lt;&lt;&lt;
        </div>
      </div>
    </div>,
    document.body
  )
}
