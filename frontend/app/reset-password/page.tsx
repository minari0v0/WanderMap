"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { GradientBackground } from "@/components/ui/jade-sky"
import { authService } from "@/lib/auth-service"
import {
  Compass,
  Lock,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Eye,
  EyeOff,
  ArrowLeft,
  Check,
} from "lucide-react"

const PASSWORD_REGEX = /^(?=.*[A-Za-z])(?=.*\d).{8,20}$/

function ResetPasswordContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const token = searchParams.get("token") || ""

  const [checking, setChecking] = useState(true)
  const [tokenValid, setTokenValid] = useState(false)

  const [newPassword, setNewPassword] = useState("")
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [completed, setCompleted] = useState(false)

  const hasLetter = /[A-Za-z]/.test(newPassword)
  const hasNumber = /\d/.test(newPassword)
  const hasValidLength = newPassword.length >= 8 && newPassword.length <= 20
  const passwordsMatch =
    newPasswordConfirm.length > 0 && newPassword === newPasswordConfirm

  useEffect(() => {
    if (!token) {
      setTokenValid(false)
      setChecking(false)
      return
    }
    let active = true
    authService
      .verifyPasswordResetToken(token)
      .then((res) => {
        if (active) setTokenValid(Boolean(res.valid))
      })
      .catch(() => {
        if (active) setTokenValid(false)
      })
      .finally(() => {
        if (active) setChecking(false)
      })
    return () => {
      active = false
    }
  }, [token])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    if (!PASSWORD_REGEX.test(newPassword)) {
      setErrorMessage("비밀번호는 영문과 숫자를 포함하여 8~20자여야 합니다.")
      return
    }
    if (newPassword !== newPasswordConfirm) {
      setErrorMessage("비밀번호 확인이 일치하지 않습니다.")
      return
    }

    setIsSubmitting(true)
    try {
      await authService.confirmPasswordReset({
        token,
        newPassword,
        newPasswordConfirm,
      })
      authService.clearSession()
      setCompleted(true)
    } catch (err: any) {
      setErrorMessage(
        err.response?.data?.error ||
          err.response?.data?.message ||
          "비밀번호 변경에 실패했습니다. 다시 시도해 주세요."
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <GradientBackground className="min-h-screen">
      <div className="flex min-h-screen w-full items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-[460px] rounded-3xl bg-white/92 backdrop-blur-xl p-7 sm:p-9 shadow-2xl ring-1 ring-black/5 space-y-6">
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

          {checking ? (
            <div className="py-12 flex flex-col items-center gap-3 text-sm font-bold text-[#52525B]">
              <Loader2 className="size-6 animate-spin text-[#1A9E7A]" />
              <span>재설정 링크를 확인하고 있습니다...</span>
            </div>
          ) : completed ? (
            <div className="py-4 space-y-6 text-center">
              <div className="mx-auto flex size-14 items-center justify-center rounded-full bg-[#EDFAF4] text-[#1A9E7A]">
                <CheckCircle2 className="size-7" />
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl font-black tracking-tight text-[#18181B]">
                  비밀번호가 변경되었습니다
                </h1>
                <p className="text-sm text-[#6B6B72] leading-relaxed">
                  보안을 위해 기존 로그인 세션이 해제되었습니다.
                  <br />새 비밀번호로 다시 로그인해 주세요.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="w-full h-12 rounded-2xl bg-[#1A9E7A] hover:bg-[#158063] text-sm font-extrabold text-white shadow-sm transition cursor-pointer"
              >
                로그인하러 가기
              </button>
            </div>
          ) : !tokenValid ? (
            <div className="py-4 space-y-5 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-rose-50 text-rose-500">
                <AlertCircle className="size-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-xl font-black text-[#18181B]">
                  링크가 만료되었거나 유효하지 않습니다
                </h1>
                <p className="text-xs sm:text-sm text-[#6B6B72]">
                  비밀번호 재설정 링크는 15분간 1회만 사용할 수 있습니다.
                  <br />
                  로그인 화면에서 재설정 메일을 다시 요청해 주세요.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="w-full h-12 rounded-2xl bg-[#18181B] hover:bg-[#27272A] text-sm font-extrabold text-white transition cursor-pointer"
              >
                로그인 화면으로 돌아가기
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#1A9E7A]">
                  <Lock className="size-3.5" />
                  <span>비밀번호 재설정</span>
                </div>
                <h1 className="text-2xl font-black tracking-tight text-[#18181B]">
                  새 비밀번호를 입력해 주세요
                </h1>
                <p className="text-xs sm:text-sm text-[#6B6B72] leading-relaxed">
                  영문과 숫자를 포함해 8~20자로 설정하며, 기존 비밀번호는 사용할 수 없습니다.
                </p>
              </div>

              {errorMessage && (
                <div className="rounded-2xl border border-rose-200 bg-rose-50/90 px-4 py-3 text-xs font-semibold text-rose-600 flex items-center gap-2">
                  <AlertCircle className="size-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#27272A] mb-1.5">
                    새 비밀번호
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="영문 + 숫자 포함 8~20자"
                      autoFocus
                      className="w-full h-12 rounded-2xl border border-[#E2E2DA] bg-[#F7F7F2] focus:bg-white pl-4 pr-11 text-sm font-medium text-[#18181B] placeholder:text-[#A1A1AA] outline-none focus:border-[#1A9E7A] transition"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "비밀번호 숨기기" : "비밀번호 보기"}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A8A93] hover:text-[#18181B] cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>

                  {/* 실시간 규칙 체크 표시 */}
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        hasLetter ? "text-[#1A9E7A]" : "text-[#9CA3AF]"
                      }`}
                    >
                      <Check className="size-3" />
                      영문 포함
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        hasNumber ? "text-[#1A9E7A]" : "text-[#9CA3AF]"
                      }`}
                    >
                      <Check className="size-3" />
                      숫자 포함
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        hasValidLength ? "text-[#1A9E7A]" : "text-[#9CA3AF]"
                      }`}
                    >
                      <Check className="size-3" />
                      8~20자
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#27272A] mb-1.5">
                    새 비밀번호 확인
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirm ? "text" : "password"}
                      value={newPasswordConfirm}
                      onChange={(e) => setNewPasswordConfirm(e.target.value)}
                      placeholder="새 비밀번호 한 번 더 입력"
                      className={`w-full h-12 rounded-2xl border bg-[#F7F7F2] focus:bg-white pl-4 pr-11 text-sm font-medium text-[#18181B] placeholder:text-[#A1A1AA] outline-none transition ${
                        newPasswordConfirm.length > 0
                          ? passwordsMatch
                            ? "border-[#1A9E7A]"
                            : "border-rose-400"
                          : "border-[#E2E2DA] focus:border-[#1A9E7A]"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((prev) => !prev)}
                      aria-label={showConfirm ? "비밀번호 숨기기" : "비밀번호 보기"}
                      className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#8A8A93] hover:text-[#18181B] cursor-pointer"
                    >
                      {showConfirm ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                  {newPasswordConfirm.length > 0 && (
                    <p
                      className={`mt-1.5 text-xs font-bold ${
                        passwordsMatch ? "text-[#1A9E7A]" : "text-rose-500"
                      }`}
                    >
                      {passwordsMatch
                        ? "비밀번호가 일치합니다."
                        : "비밀번호가 일치하지 않습니다."}
                    </p>
                  )}
                </div>
              </div>

              <button
                type="submit"
                disabled={
                  isSubmitting ||
                  !hasLetter ||
                  !hasNumber ||
                  !hasValidLength ||
                  !passwordsMatch
                }
                className="w-full h-12 rounded-2xl bg-[#1A9E7A] hover:bg-[#158063] text-sm font-extrabold text-white shadow-sm transition disabled:opacity-45 cursor-pointer"
              >
                {isSubmitting ? "변경 중..." : "비밀번호 변경하기"}
              </button>
            </form>
          )}
        </div>
      </div>
    </GradientBackground>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<GradientBackground className="min-h-screen" />}>
      <ResetPasswordContent />
    </Suspense>
  )
}
