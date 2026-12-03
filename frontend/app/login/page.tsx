"use client"

import { useState, useEffect, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { GradientBackground } from "@/components/ui/jade-sky"
import { SignInPage } from "@/components/ui/sign-in"
import { authService } from "@/lib/auth-service"
import { X, ShieldCheck, FileText, Mail, CheckCircle2 } from "lucide-react"

function mapOAuthErrorMessage(code: string | null, provider?: string | null, email?: string | null): string | null {
  if (!code) return null
  const providerLabel =
    provider === "GOOGLE"
      ? "구글"
      : provider === "KAKAO"
        ? "카카오"
        : provider === "NAVER"
          ? "네이버"
          : "소셜"

  switch (code) {
    case "EMAIL_EXISTS":
      return email
        ? `이미 가입된 이메일(${email})입니다. 기존 계정으로 로그인한 뒤 설정에서 소셜 계정을 연결해 주세요.`
        : "이미 가입된 이메일입니다. 기존 계정으로 로그인한 뒤 설정에서 소셜 계정을 연결해 주세요."
    case "NOT_CONFIGURED":
      return `${providerLabel} 간편 로그인 키가 아직 설정되지 않았습니다.`
    case "OAUTH_CANCELLED":
      return "소셜 로그인이 취소되었습니다."
    case "INVALID_STATE":
      return "소셜 로그인 인증 세션이 만료되었습니다. 다시 시도해 주세요."
    default:
      return "소셜 로그인 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
  }
}

function LoginContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const initialMode = searchParams.get("mode") === "signup" ? "signup" : "signin"
  const redirectParam = searchParams.get("redirect")
  const redirectTo =
    redirectParam && redirectParam.startsWith("/") && !redirectParam.startsWith("//")
      ? redirectParam
      : "/"

  const [isCheckingAuth, setIsCheckingAuth] = useState(true)
  const [mode, setMode] = useState<"signin" | "signup">(initialMode)
  const [isLoading, setIsLoading] = useState(false)
  const [loginMethod, setLoginMethod] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    mapOAuthErrorMessage(
      searchParams.get("oauthError"),
      searchParams.get("provider"),
      searchParams.get("email")
    )
  )

  // 비밀번호 찾기 모달 상태
  const [isResetModalOpen, setIsResetModalOpen] = useState(false)
  const [resetEmail, setResetEmail] = useState("")
  const [isSendingReset, setIsSendingReset] = useState(false)
  const [resetResultMessage, setResetResultMessage] = useState<string | null>(null)
  const [resetErrorMessage, setResetErrorMessage] = useState<string | null>(null)

  // 약관 모달 상태
  const [modalType, setModalType] = useState<"terms" | "privacy" | null>(null)

  // 이미 유효한 JWT 로그인 세션이 있다면 홈(또는 redirect 대상)으로 즉시 이동
  useEffect(() => {
    let active = true

    async function verifyExistingSession() {
      const session = authService.getSession()
      const accessToken = authService.getAccessToken()

      if (!session || !accessToken) {
        if (typeof window !== "undefined" && localStorage.getItem("isAuthenticated") === "true") {
          authService.clearSession()
        }
        if (active) setIsCheckingAuth(false)
        return
      }

      try {
        const latest = await authService.getMe()
        if (!active) return
        authService.setSession(latest)
        router.replace(redirectTo)
      } catch {
        authService.clearSession()
        if (active) setIsCheckingAuth(false)
      }
    }

    verifyExistingSession()
    return () => {
      active = false
    }
  }, [router, redirectTo])

  // 1. 실제 이메일 로그인 처리
  const handleSignIn = async (data: { email: string; password: string }) => {
    setIsLoading(true)
    setLoginMethod("Email")
    setErrorMessage(null)

    try {
      const auth = await authService.login(data)
      authService.setAuthSession(auth)
      router.replace(redirectTo)
    } catch (err: any) {
      const msg = err.response?.data?.error || err.message || "로그인에 실패했습니다. 이메일과 비밀번호를 확인해 주세요."
      setErrorMessage(msg)
    } finally {
      setIsLoading(false)
      setLoginMethod(null)
    }
  }

  // 2. 실제 이메일 회원가입 처리
  const handleSignUp = async (data: { nickname: string; email: string; password: string }) => {
    setIsLoading(true)
    setLoginMethod("Email")
    setErrorMessage(null)

    try {
      const auth = await authService.signup(data)
      authService.setAuthSession(auth)
      router.replace(redirectTo)
    } catch (err: any) {
      const msg = err.response?.data?.error || err.message || "회원가입에 실패했습니다. 잠시 후 다시 시도해 주세요."
      setErrorMessage(msg)
    } finally {
      setIsLoading(false)
      setLoginMethod(null)
    }
  }

  // SNS 간편 로그인 / 간편 회원가입 (구글·카카오·네이버 OAuth 2.0)
  const handleSocialSignIn = (provider: "google" | "kakao" | "naver", label: string) => {
    setErrorMessage(null)
    setIsLoading(true)
    setLoginMethod(label)
    window.location.href = authService.getOAuthLoginUrl(provider, redirectTo)
  }

  // 비밀번호 찾기 메일 발송 (계정 존재 여부 미노출)
  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setResetErrorMessage(null)
    const trimmed = resetEmail.trim()
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setResetErrorMessage("올바른 이메일 주소를 입력해 주세요.")
      return
    }
    setIsSendingReset(true)
    try {
      const res = await authService.requestPasswordReset(trimmed)
      setResetResultMessage(
        res.message ||
          "입력하신 이메일로 비밀번호 재설정 안내 메일을 보냈습니다. 메일함을 확인해 주세요."
      )
    } catch (err: any) {
      setResetErrorMessage(
        err.response?.data?.error ||
          err.response?.data?.message ||
          "요청 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
      )
    } finally {
      setIsSendingReset(false)
    }
  }

  if (isCheckingAuth) {
    return <GradientBackground className="min-h-screen" />
  }

  return (
    <GradientBackground className="min-h-screen">
      <div className="flex min-h-screen w-full items-center justify-center p-4 sm:p-6 lg:p-8">
        <SignInPage
          heroImages={[
            "/images/login/swiss.jpg",
            "/images/login/france.jpg",
            "/images/login/iceland.jpg",
            "/images/login/japan.jpg",
            "/images/login/europe.jpg",
            "/images/login/usa.jpg",
            "/images/login/bietnam.jpg",
            "/images/login/china.jpg",
            "/images/login/seoul.jpg",
          ]}
          mode={mode}
          onModeChange={setMode}
          onSignIn={handleSignIn}
          onSignUp={handleSignUp}
          onGoogleSignIn={() => handleSocialSignIn("google", "Google")}
          onKakaoSignIn={() => handleSocialSignIn("kakao", "Kakao")}
          onNaverSignIn={() => handleSocialSignIn("naver", "Naver")}
          onResetPassword={() => {
            setResetEmail("")
            setResetResultMessage(null)
            setResetErrorMessage(null)
            setIsResetModalOpen(true)
          }}
          onOpenTerms={() => setModalType("terms")}
          onOpenPrivacy={() => setModalType("privacy")}
          onBack={() => router.push("/")}
          isLoading={isLoading}
          loginMethod={loginMethod}
          errorMessage={errorMessage}
        />
      </div>

      {/* 비밀번호 찾기 모달 */}
      {isResetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-3xl border border-[#E2E2DA] bg-white p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-[#E2E2DA] pb-3">
              <div className="flex items-center gap-2">
                <Mail className="size-5 text-[#1A9E7A]" />
                <h3 className="text-lg font-extrabold text-[#18181B]">비밀번호 찾기</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsResetModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-full hover:bg-slate-100 transition text-[#6B6B72] cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>

            {resetResultMessage ? (
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#EDFAF4] border border-[#BDEBDC] p-4 flex items-start gap-2.5">
                  <CheckCircle2 className="size-5 text-[#1A9E7A] shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm font-semibold text-[#18181B] leading-relaxed">
                    {resetResultMessage}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsResetModalOpen(false)}
                  className="w-full rounded-xl bg-[#18181B] hover:bg-[#27272A] py-3 text-xs font-bold text-white transition cursor-pointer"
                >
                  확인
                </button>
              </div>
            ) : (
              <form onSubmit={handleRequestPasswordReset} className="space-y-4">
                <p className="text-xs sm:text-sm text-[#52525B] leading-relaxed">
                  가입 시 사용한 이메일 주소를 입력하시면 비밀번호 재설정 링크를 보내드립니다.
                </p>

                {resetErrorMessage && (
                  <p className="text-xs font-semibold text-rose-500">{resetErrorMessage}</p>
                )}

                <input
                  type="email"
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="이메일 주소 입력"
                  autoFocus
                  className="w-full h-11 rounded-xl border border-[#E2E2DA] bg-[#F7F7F2] focus:bg-white px-3.5 text-sm font-medium text-[#18181B] outline-none focus:border-[#1A9E7A] transition"
                />

                <button
                  type="submit"
                  disabled={isSendingReset}
                  className="w-full rounded-xl bg-[#1A9E7A] hover:bg-[#158063] py-3 text-xs sm:text-sm font-bold text-white transition disabled:opacity-50 cursor-pointer"
                >
                  {isSendingReset ? "발송 중..." : "재설정 링크 보내기"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* 약관 및 개인정보 처리방침 모달 다이얼로그 */}
      {modalType && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-3xl border border-[#E2E2DA] bg-white p-6 sm:p-8 shadow-2xl space-y-4">
            {/* 모달 헤더 */}
            <div className="flex items-center justify-between border-b border-[#E2E2DA] pb-3">
              <div className="flex items-center gap-2">
                {modalType === "terms" ? (
                  <FileText className="size-5 text-[#1A9E7A]" />
                ) : (
                  <ShieldCheck className="size-5 text-[#1A9E7A]" />
                )}
                <h3 className="text-lg font-bold text-[#18181B]">
                  {modalType === "terms" ? "서비스 이용약관" : "개인정보 처리방침"}
                </h3>
              </div>
              <button
                onClick={() => setModalType(null)}
                className="flex size-8 items-center justify-center rounded-full hover:bg-slate-100 transition text-[#6B6B72]"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* 모달 본문 */}
            <div className="max-h-[60vh] overflow-y-auto text-xs text-[#52525B] leading-relaxed space-y-3 pr-1">
              {modalType === "terms" ? (
                <>
                  <p className="font-semibold text-[#18181B]">제 1 조 (목적)</p>
                  <p>본 약관은 WanderMap(이하 &apos;서비스&apos;)이 제공하는 실시간 여행 동선 조율 및 협업 플랫폼의 이용 조건과 절차에 관한 기본 사항을 규정합니다.</p>
                  
                  <p className="font-semibold text-[#18181B] mt-2">제 2 조 (회원의 의무 및 방 생성)</p>
                  <p>1. 회원은 타인의 정보를 도용하지 않으며, 서비스 내 투표 및 일정 조율 기능을 건전한 목적으로 사용해야 합니다.<br />2. 생성된 여행 방의 초대 링크는 방 개설자 및 초대된 멤버의 동의 하에 공유되어야 합니다.</p>

                  <p className="font-semibold text-[#18181B] mt-2">제 3 조 (서비스의 제공 및 변경)</p>
                  <p>WanderMap은 실시간 투표, AI 기반 동선 추천, 구글 지도(Google Maps) 연동 및 여행 다이어리 기록 기능을 지속적으로 고도화하여 제공합니다.</p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[#18181B]">1. 수집하는 개인정보 항목</p>
                  <p>WanderMap은 간편 로그인 및 원활한 서비스 제공을 위해 아래 정보를 수집합니다.<br />- 필수 항목: 이메일, 닉네임, 비밀번호(암호화)<br />- 선택 항목: 여행 선호도 설문 데이터(음식/활동 카테고리, 메모 등)</p>
                  
                  <p className="font-semibold text-[#18181B] mt-2">2. 개인정보의 이용 목적</p>
                  <p>- 여행 방 생성 및 초대 멤버 식별<br />- AI 기반 맞춤형 여행지 추천 및 최적 동선 생성<br />- 실시간 투표 집계 및 상태 브로드캐스트</p>

                  <p className="font-semibold text-[#18181B] mt-2">3. 개인정보의 보유 및 파기</p>
                  <p>회원 탈퇴 시 또는 목적 달성 시 관련 법령에 따라 지체 없이 안전하게 파기됩니다.</p>
                </>
              )}
            </div>

            {/* 모달 닫기 버튼 */}
            <div className="pt-2">
              <button
                onClick={() => setModalType(null)}
                className="w-full rounded-xl bg-[#1A9E7A] py-2.5 text-xs font-bold text-white hover:bg-[#158063] transition"
              >
                확인 및 닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </GradientBackground>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F7F7F2]" />}>
      <LoginContent />
    </Suspense>
  )
}
