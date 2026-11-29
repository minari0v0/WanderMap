"use client"

import { Suspense, useEffect, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { GradientBackground } from "@/components/ui/jade-sky"
import { authService } from "@/lib/auth-service"
import { Compass, Loader2, AlertCircle } from "lucide-react"

function OAuthCallbackContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    const code = searchParams.get("code")
    if (!code) {
      setErrorMessage("소셜 로그인 인증 코드가 올바르지 않습니다.")
      return
    }

    let active = true
    authService
      .exchangeOAuthCode(code)
      .then((auth) => {
        if (!active) return
        authService.setAuthSession(auth)
        const target =
          auth.redirect && auth.redirect.startsWith("/") ? auth.redirect : "/"
        router.replace(target)
      })
      .catch((err: any) => {
        if (!active) return
        setErrorMessage(
          err.response?.data?.error ||
            err.response?.data?.message ||
            "소셜 로그인에 실패했습니다. 다시 시도해 주세요."
        )
      })

    return () => {
      active = false
    }
  }, [router, searchParams])

  return (
    <GradientBackground className="min-h-screen">
      <div className="flex min-h-screen w-full items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-sm rounded-3xl bg-white/92 backdrop-blur-xl p-8 shadow-2xl ring-1 ring-black/5 text-center space-y-5">
        <div className="mx-auto flex size-12 items-center justify-center rounded-[50%_50%_50%_4px] bg-[#1A9E7A] text-white shadow-md shadow-[#1A9E7A]/30">
          <Compass className="size-6" />
        </div>

        {errorMessage ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-600 flex items-center justify-center gap-2">
              <AlertCircle className="size-4 shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => router.replace("/login")}
              className="w-full rounded-xl bg-[#18181B] hover:bg-[#27272A] py-3 text-xs font-bold text-white transition cursor-pointer"
            >
              로그인 화면으로 돌아가기
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2 text-sm font-extrabold text-[#18181B]">
              <Loader2 className="size-4 animate-spin text-[#1A9E7A]" />
              <span>로그인 처리 중...</span>
            </div>
            <p className="text-xs text-[#6B6B72]">잠시만 기다려 주세요.</p>
          </div>
        )}
        </div>
      </div>
    </GradientBackground>
  )
}

export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<GradientBackground className="min-h-screen" />}>
      <OAuthCallbackContent />
    </Suspense>
  )
}
