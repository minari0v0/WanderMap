"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { GradientBackground } from "@/components/ui/jade-sky"
import { UserAvatar } from "@/components/ui/user-avatar"
import {
  authService,
  generateRandomProfileImage,
  type PendingSocialSignup,
} from "@/lib/auth-service"
import {
  Compass,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowLeft,
  RefreshCw,
} from "lucide-react"

const NICKNAME_REGEX = /^[a-zA-Z0-9가-힣_\-\s]{2,16}$/

function providerLabel(provider?: string): string {
  switch ((provider || "").toUpperCase()) {
    case "GOOGLE":
      return "구글"
    case "KAKAO":
      return "카카오"
    case "NAVER":
      return "네이버"
    default:
      return "소셜"
  }
}

function SocialSignupContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const ticket = searchParams.get("ticket") || ""

  const [pending, setPending] = useState<PendingSocialSignup | null>(null)
  const [loadingTicket, setLoadingTicket] = useState(true)
  const [ticketError, setTicketError] = useState<string | null>(null)

  const [nickname, setNickname] = useState("")
  const [useOauthProfileImage, setUseOauthProfileImage] = useState(false)
  const [defaultProfileImage, setDefaultProfileImage] = useState(() =>
    generateRandomProfileImage()
  )
  const [agreedTerms, setAgreedTerms] = useState(true)
  const [nicknameStatus, setNicknameStatus] = useState<
    "idle" | "checking" | "available" | "duplicate"
  >("available")
  const [suggestedNickname, setSuggestedNickname] = useState<string | null>(null)
  const [isRollingNickname, setIsRollingNickname] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (!ticket) {
      setTicketError("유효하지 않은 가입 링크입니다. 다시 로그인해 주세요.")
      setLoadingTicket(false)
      return
    }
    let active = true
    authService
      .getPendingOAuthSignup(ticket)
      .then((data) => {
        if (!active) return
        setPending(data)
        setNickname(data.suggestedNickname || "")
        setNicknameStatus("available")
        setUseOauthProfileImage(Boolean(data.hasOauthProfileImage))
        setDefaultProfileImage(
          data.defaultProfileImage || generateRandomProfileImage()
        )
      })
      .catch((err: any) => {
        if (!active) return
        setTicketError(
          err.response?.data?.error ||
            err.response?.data?.message ||
            "가입 세션이 만료되었습니다. 다시 시도해 주세요."
        )
      })
      .finally(() => {
        if (active) setLoadingTicket(false)
      })
    return () => {
      active = false
    }
  }, [ticket])

  const handleRollRandomNickname = async () => {
    setFormError(null)
    setIsRollingNickname(true)
    try {
      const nextName = await authService.getRandomNickname()
      setNickname(nextName)
      setNicknameStatus("available")
    } catch {
      // 일시 오류 시 현재 닉네임 유지
    } finally {
      setIsRollingNickname(false)
    }
  }

  const handleCheckNickname = async () => {
    const trimmed = nickname.trim()
    setFormError(null)
    if (!NICKNAME_REGEX.test(trimmed)) {
      setFormError("닉네임은 2~16자의 한글, 영문, 숫자만 사용 가능합니다.")
      setNicknameStatus("idle")
      return
    }
    setNicknameStatus("checking")
    setSuggestedNickname(null)
    try {
      const { duplicate, suggestedNickname: nextSuggestion } =
        await authService.checkNicknameWithSuggestion(trimmed)
      setNicknameStatus(duplicate ? "duplicate" : "available")
      setSuggestedNickname(duplicate ? nextSuggestion : null)
    } catch {
      setNicknameStatus("idle")
      setSuggestedNickname(null)
    }
  }

  const handleToggleOauthImage = () => {
    if (!pending?.hasOauthProfileImage) return
    setUseOauthProfileImage((prev) => {
      const next = !prev
      if (!next) {
        setDefaultProfileImage(generateRandomProfileImage())
      }
      return next
    })
  }

  const handleRollDefaultAvatar = () => {
    setDefaultProfileImage(generateRandomProfileImage())
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setFormError(null)
    if (!pending) return

    const trimmedNickname = nickname.trim()
    if (!NICKNAME_REGEX.test(trimmedNickname)) {
      setFormError("닉네임은 2~16자의 한글, 영문, 숫자만 사용 가능합니다.")
      return
    }
    if (!agreedTerms) {
      setFormError("서비스 이용약관 및 개인정보 처리방침에 동의해 주세요.")
      return
    }

    setIsSubmitting(true)
    try {
      const auth = await authService.completeSocialSignup({
        ticket,
        nickname: trimmedNickname,
        useOauthProfileImage: Boolean(
          pending.hasOauthProfileImage && useOauthProfileImage
        ),
        defaultProfileImage,
      })
      authService.setAuthSession(auth)
      const target =
        auth.redirect && auth.redirect.startsWith("/") ? auth.redirect : "/"
      router.replace(target)
    } catch (err: any) {
      setFormError(
        err.response?.data?.error ||
          err.response?.data?.message ||
          "회원가입을 완료하지 못했습니다."
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  const activePreviewImage =
    pending?.hasOauthProfileImage &&
    useOauthProfileImage &&
    pending.oauthProfileImage
      ? pending.oauthProfileImage
      : defaultProfileImage

  const isUsingDefaultAvatar = !(
    pending?.hasOauthProfileImage && useOauthProfileImage
  )

  return (
    <GradientBackground className="min-h-screen">
      <div className="flex min-h-screen w-full items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-[460px] rounded-3xl bg-white/92 backdrop-blur-xl p-7 sm:p-8 shadow-2xl ring-1 ring-black/5 space-y-6">
          {/* 상단 브랜드 헤더 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-[50%_50%_50%_4px] bg-[#1A9E7A] text-white shadow-md shadow-[#1A9E7A]/30">
                <Compass className="size-4.5" />
              </span>
              <span className="text-xl font-black tracking-tight text-[#18181B]">
                WanderMap
              </span>
            </div>
            <button
              type="button"
              onClick={() => router.replace("/login")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B6B72] hover:text-[#18181B] px-2.5 py-1.5 rounded-full hover:bg-black/[0.04] transition cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>로그인으로</span>
            </button>
          </div>

          {loadingTicket ? (
            <div className="py-12 flex flex-col items-center gap-3 text-sm font-bold text-[#52525B]">
              <Loader2 className="size-6 animate-spin text-[#1A9E7A]" />
              <span>소셜 인증 정보를 확인하고 있습니다...</span>
            </div>
          ) : ticketError || !pending ? (
            <div className="py-4 space-y-4 text-center">
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm font-semibold text-rose-600 flex items-center justify-center gap-2">
                <AlertCircle className="size-4 shrink-0" />
                <span>{ticketError}</span>
              </div>
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="w-full h-12 rounded-2xl bg-[#18181B] hover:bg-[#27272A] text-sm font-extrabold text-white transition cursor-pointer"
              >
                다시 로그인하기
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              {/* 1. 실시간 내 프로필 카드 미리보기 */}
              <div className="rounded-2xl border border-[#E2E2DA] bg-[#FBFBF9] px-5 py-4 flex items-center gap-4">
                <div className="relative shrink-0">
                  <UserAvatar
                    profileImage={activePreviewImage}
                    nickname={nickname.trim() || "여행가"}
                    size="lg"
                    className="ring-2 ring-white shadow-sm"
                  />
                  {isUsingDefaultAvatar && (
                    <button
                      type="button"
                      onClick={handleRollDefaultAvatar}
                      title="기본 아바타 랜덤 변경"
                      aria-label="기본 아바타 랜덤 변경"
                      className="absolute -bottom-1 -right-1 flex size-7 items-center justify-center rounded-full border border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#1A9E7A] hover:text-[#1A9E7A] shadow-xs transition cursor-pointer"
                    >
                      <RefreshCw className="size-3.5" />
                    </button>
                  )}
                </div>

                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-[11px] font-extrabold text-[#1A9E7A]">
                    {providerLabel(pending.provider)} 간편 가입
                  </p>
                  <p className="text-xl font-black tracking-tight text-[#18181B] truncate">
                    {nickname.trim() || "닉네임을 입력해 주세요"}
                  </p>
                </div>
              </div>

              {formError && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-600 flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* 2. 닉네임 입력 + 랜덤 추천 + 중복 확인 */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#27272A]">
                    닉네임
                  </label>
                  <button
                    type="button"
                    onClick={handleRollRandomNickname}
                    disabled={isRollingNickname}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1A9E7A] hover:text-[#158063] transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`size-3 ${isRollingNickname ? "animate-spin" : ""}`}
                    />
                    <span>랜덤 추천</span>
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => {
                      setNickname(e.target.value)
                      setNicknameStatus("idle")
                      setSuggestedNickname(null)
                    }}
                    placeholder="2~16자 한글, 영문, 숫자"
                    className="flex-1 min-w-0 h-11 rounded-xl border border-[#E2E2DA] bg-[#F7F7F2] focus:bg-white px-3.5 text-sm font-semibold text-[#18181B] placeholder:text-[#A1A1AA] outline-none focus:border-[#1A9E7A] transition"
                  />
                  <button
                    type="button"
                    onClick={handleCheckNickname}
                    disabled={nicknameStatus === "checking"}
                    className="shrink-0 rounded-xl border border-[#E2E2DA] bg-white hover:border-[#1A9E7A] px-3.5 text-xs font-extrabold text-[#27272A] hover:text-[#1A9E7A] transition cursor-pointer"
                  >
                    {nicknameStatus === "checking" ? "확인 중" : "중복 확인"}
                  </button>
                </div>

                {nicknameStatus === "available" && (
                  <p className="mt-1.5 text-xs font-bold text-[#1A9E7A] flex items-center gap-1">
                    <CheckCircle2 className="size-3.5" />
                    사용 가능한 닉네임입니다.
                  </p>
                )}
                {nicknameStatus === "duplicate" && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <p className="text-xs font-bold text-rose-500">
                      이미 사용 중인 닉네임이에요.
                    </p>
                    {suggestedNickname && (
                      <button
                        type="button"
                        onClick={() => {
                          setNickname(suggestedNickname)
                          setNicknameStatus("available")
                          setSuggestedNickname(null)
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-[#8BD0C5] bg-[#EAF6F5] px-2.5 py-0.5 text-[11px] font-bold text-[#175952] hover:bg-[#DCF0EE] transition cursor-pointer"
                      >
                        <span>&lsquo;{suggestedNickname}&rsquo; 사용하기</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* 3. SNS 프로필 사진 사용 토글 (이메일 폼 대체) */}
              <div
                className={`rounded-2xl border px-4 py-3.5 flex items-center justify-between gap-3 transition ${
                  pending.hasOauthProfileImage
                    ? "border-[#E2E2DA] bg-[#FBFBF9]"
                    : "border-[#EAEAE4] bg-[#F6F6F2]/80"
                }`}
              >
                <div className="min-w-0">
                  <p
                    className={`text-sm font-bold ${
                      pending.hasOauthProfileImage
                        ? "text-[#18181B]"
                        : "text-[#8A8A93]"
                    }`}
                  >
                    {providerLabel(pending.provider)} 프로필 사진 사용
                  </p>
                  <p className="text-[11px] font-medium text-[#8A8A93] mt-0.5">
                    {pending.hasOauthProfileImage
                      ? useOauthProfileImage
                        ? "SNS 프로필 사진이 적용됩니다"
                        : "기본 랜덤 아바타가 적용됩니다"
                      : "전달된 SNS 프로필 사진이 없어 기본 아바타가 적용됩니다"}
                  </p>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(
                    pending.hasOauthProfileImage && useOauthProfileImage
                  )}
                  disabled={!pending.hasOauthProfileImage}
                  onClick={handleToggleOauthImage}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                    pending.hasOauthProfileImage && useOauthProfileImage
                      ? "bg-[#1A9E7A] cursor-pointer"
                      : pending.hasOauthProfileImage
                        ? "bg-[#D4D4CD] cursor-pointer"
                        : "bg-[#E2E2DA] opacity-60 cursor-not-allowed"
                  }`}
                >
                  <span
                    className={`inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform ${
                      pending.hasOauthProfileImage && useOauthProfileImage
                        ? "translate-x-5.5"
                        : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {/* 4. 약관 동의 */}
              <label className="flex items-center gap-2 pt-0.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={agreedTerms}
                  onChange={(e) => setAgreedTerms(e.target.checked)}
                  className="size-4 accent-[#1A9E7A] rounded"
                />
                <span className="text-xs font-medium text-[#52525B]">
                  서비스 이용약관 및 개인정보 처리방침에 동의합니다.
                </span>
              </label>

              {/* 5. 시작 버튼 */}
              <button
                type="submit"
                disabled={isSubmitting || nicknameStatus === "duplicate"}
                className="w-full h-12 rounded-2xl bg-[#1A9E7A] hover:bg-[#158063] text-sm font-extrabold text-white shadow-sm transition disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? "가입 처리 중..." : "WanderMap 시작하기"}
              </button>
            </form>
          )}
        </div>
      </div>
    </GradientBackground>
  )
}

export default function SocialSignupPage() {
  return (
    <Suspense fallback={<GradientBackground className="min-h-screen" />}>
      <SocialSignupContent />
    </Suspense>
  )
}
