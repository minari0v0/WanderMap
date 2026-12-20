import axios from "axios"
import { apiClient } from "./api-client"

export interface UserResponse {
  id: number
  email: string
  nickname: string
  profileImage?: string | null
  bio?: string | null
  emailVerified: boolean
  hasPassword?: boolean
  provider: string
  linkedProviders?: string[]
  recordFont?: "batang" | "maru" | "dodum" | string
  createdAt: string
}

export interface AuthTokenResponse {
  user: UserResponse
  accessToken: string
  refreshToken: string
  redirect?: string
}

export interface PendingSocialSignup {
  provider: "GOOGLE" | "KAKAO" | "NAVER" | string
  suggestedNickname: string
  oauthProfileImage?: string | null
  hasOauthProfileImage: boolean
  defaultProfileImage: string
}

export interface SignupRequest {
  email: string
  password: string
  nickname: string
  profileImage?: string
}

export interface LoginRequest {
  email: string
  password: string
}

export interface ProfileUpdatePayload {
  userId: number
  nickname?: string
  profileImage?: string
  bio?: string
}

export interface PasswordChangePayload {
  userId: number
  currentPassword?: string
  newPassword: string
  newPasswordConfirm?: string
}

export interface UserTravelPreference {
  travelPace: "RELAXED" | "BALANCED" | "PACKED" | string
  foodCategories: string[]
  activityTypes: string[]
  excludedKeywords?: string | null
  summaryNote?: string | null
  updatedAt?: string | null
}

export interface UserTravelPreferencePayload {
  travelPace: "RELAXED" | "BALANCED" | "PACKED"
  foodCategories: string[]
  activityTypes: string[]
  excludedKeywords?: string
  summaryNote?: string
}

export function isSyntheticSocialEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase().endsWith("@social.wandermap.local"))
}

export function getDisplayAccountLabel(
  user?: { email?: string | null; provider?: string | null } | null
): string {
  if (!user) return ""
  const email = (user.email || "").trim()
  if (email && !isSyntheticSocialEmail(email)) {
    return email
  }
  const provider = (user.provider || "").toUpperCase()
  if (provider === "KAKAO" || email.startsWith("kakao_")) return "카카오 계정"
  if (provider === "NAVER" || email.startsWith("naver_")) return "네이버 계정"
  if (provider === "GOOGLE" || email.startsWith("google_")) return "Google 계정"
  return "소셜 연동 계정"
}

export const DEFAULT_PROFILE_IMAGE = "emoji:😺?bg=sage"

const PRESET_EMOJIS = [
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

const PRESET_BG_IDS = [
  "sage",
  "peach",
  "sand",
  "coral",
  "silver",
  "bluegray",
  "lavender",
  "white",
]

export function generateRandomProfileImage(): string {
  const emoji = PRESET_EMOJIS[Math.floor(Math.random() * PRESET_EMOJIS.length)]
  const bg = PRESET_BG_IDS[Math.floor(Math.random() * PRESET_BG_IDS.length)]
  return `emoji:${emoji}?bg=${bg}`
}

export function getProfileBgClass(imgUrl?: string | null): string {
  if (!imgUrl) return "bg-[#EDFAF4]"
  if (imgUrl.includes("bg=sage")) return "bg-[#EDFAF4]"
  if (imgUrl.includes("bg=peach")) return "bg-[#FFF4EE]"
  if (imgUrl.includes("bg=sand")) return "bg-[#F7F6F3]"
  if (imgUrl.includes("bg=coral")) return "bg-[#FFF0F0]"
  if (imgUrl.includes("bg=silver")) return "bg-[#F2F4F6]"
  if (imgUrl.includes("bg=bluegray")) return "bg-[#ECEFF2]"
  if (imgUrl.includes("bg=lavender")) return "bg-[#F1F0F5]"
  if (imgUrl.includes("bg=white")) return "bg-white"
  return "bg-[#EDFAF4]"
}

export function isCustomImageAvatar(imgUrl?: string | null): boolean {
  if (!imgUrl || !imgUrl.trim()) return false
  if (imgUrl.startsWith("data:")) return true
  if (imgUrl.startsWith("http://") || imgUrl.startsWith("https://")) return true
  return false
}

export function getProfileEmoji(imgUrl?: string | null): string {
  if (!imgUrl || !imgUrl.trim()) return "😺"
  if (imgUrl.startsWith("emoji:")) {
    const raw = imgUrl.slice("emoji:".length).split("?")[0].trim()
    return raw || "😺"
  }
  // 레거시 기본 캐릭터 경로 호환
  if (imgUrl.includes("profile_puppy")) return "🐶"
  if (imgUrl.includes("profile_fox")) return "🦊"
  if (imgUrl.includes("profile_squrel")) return "🐹"
  if (imgUrl.includes("profile_cat")) return "😺"
  return "😺"
}

export function getCleanAvatarUrl(imgUrl?: string | null): string {
  if (!imgUrl || !imgUrl.trim()) return DEFAULT_PROFILE_IMAGE
  if (imgUrl.startsWith("data:")) return imgUrl
  return imgUrl.split("?")[0]
}

export const authService = {
  signup: async (data: SignupRequest): Promise<AuthTokenResponse> => {
    const response = await apiClient.post<AuthTokenResponse>("/api/auth/signup", data)
    return response.data
  },

  login: async (data: LoginRequest): Promise<AuthTokenResponse> => {
    const response = await apiClient.post<AuthTokenResponse>("/api/auth/login", data)
    return response.data
  },

  refresh: async (): Promise<AuthTokenResponse | null> => {
    const refreshToken = authService.getRefreshToken()
    if (!refreshToken) return null
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"
    const response = await axios.post<AuthTokenResponse>(
      `${baseUrl}/api/auth/refresh`,
      { refreshToken },
      { headers: { "Content-Type": "application/json" } }
    )
    authService.setAuthSession(response.data)
    return response.data
  },

  logout: async (): Promise<void> => {
    const refreshToken = authService.getRefreshToken()
    try {
      await apiClient.post("/api/auth/logout", refreshToken ? { refreshToken } : {})
    } catch {
      // 서버 로그아웃 실패 여부와 무관하게 로컬 세션 정리
    } finally {
      authService.clearSession()
    }
  },

  getMe: async (_userId?: number): Promise<UserResponse> => {
    const response = await apiClient.get<UserResponse>("/api/auth/me")
    return response.data
  },

  checkNickname: async (nickname: string, _userId?: number): Promise<boolean> => {
    const res = await authService.checkNicknameWithSuggestion(nickname, _userId)
    return res.duplicate
  },

  checkNicknameWithSuggestion: async (
    nickname: string,
    _userId?: number
  ): Promise<{ duplicate: boolean; suggestedNickname: string | null }> => {
    const response = await apiClient.get<
      boolean | { duplicate: boolean; suggestedNickname?: string | null }
    >("/api/auth/check-nickname", {
      params: { nickname },
    })
    if (typeof response.data === "boolean") {
      return { duplicate: response.data, suggestedNickname: null }
    }
    return {
      duplicate: Boolean(response.data?.duplicate),
      suggestedNickname: response.data?.suggestedNickname ?? null,
    }
  },

  updateProfile: async (payload: ProfileUpdatePayload): Promise<UserResponse> => {
    const response = await apiClient.put<UserResponse>("/api/auth/profile", payload)
    authService.setSession(response.data)
    return response.data
  },

  updateSettings: async (payload: { recordFont: "batang" | "maru" | "dodum" }): Promise<UserResponse> => {
    const response = await apiClient.patch<UserResponse>("/api/users/me/settings", payload)
    authService.setSession(response.data)
    return response.data
  },

  changePassword: async (
    payload: PasswordChangePayload
  ): Promise<{ message: string; user?: UserResponse }> => {
    const response = await apiClient.post<{ message: string; user?: UserResponse }>(
      "/api/auth/password",
      payload
    )
    if (response.data.user && response.data.user.id) {
      authService.setSession(response.data.user)
    }
    return response.data
  },

  requestPasswordReset: async (email: string): Promise<{ message: string }> => {
    const response = await apiClient.post<{ message: string }>(
      "/api/auth/password-reset/request",
      { email }
    )
    return response.data
  },

  verifyPasswordResetToken: async (token: string): Promise<{ valid: boolean }> => {
    const response = await apiClient.get<{ valid: boolean }>(
      "/api/auth/password-reset/verify",
      { params: { token } }
    )
    return response.data
  },

  confirmPasswordReset: async (payload: {
    token: string
    newPassword: string
    newPasswordConfirm: string
  }): Promise<{ message: string }> => {
    const response = await apiClient.post<{ message: string }>(
      "/api/auth/password-reset/confirm",
      payload
    )
    return response.data
  },

  getOAuthLoginUrl: (
    provider: "google" | "kakao" | "naver",
    redirect = "/"
  ): string => {
    const baseUrl = (
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"
    ).replace(/\/+$/, "")
    const safeRedirect = redirect.startsWith("/") ? redirect : "/"
    return `${baseUrl}/api/auth/oauth/${provider}/authorize?redirect=${encodeURIComponent(
      safeRedirect
    )}`
  },

  createOAuthLinkUrl: async (
    provider: "google" | "kakao" | "naver"
  ): Promise<string> => {
    const response = await apiClient.post<{ authorizeUrl: string }>(
      `/api/auth/oauth/${provider}/link-url`
    )
    return response.data.authorizeUrl
  },

  confirmSocialLink: async (
    code: string
  ): Promise<{ provider: string; user: UserResponse }> => {
    const response = await apiClient.post<{ provider: string; user: UserResponse }>(
      "/api/auth/oauth/link-confirm",
      { code }
    )
    return response.data
  },

  exchangeOAuthCode: async (code: string): Promise<AuthTokenResponse> => {
    const response = await apiClient.post<AuthTokenResponse>(
      "/api/auth/oauth/exchange",
      { code }
    )
    return response.data
  },

  getPendingOAuthSignup: async (ticket: string): Promise<PendingSocialSignup> => {
    const response = await apiClient.get<PendingSocialSignup>(
      `/api/auth/oauth/pending/${encodeURIComponent(ticket)}`
    )
    return response.data
  },

  getRandomNickname: async (): Promise<string> => {
    const response = await apiClient.get<{ nickname: string }>(
      "/api/auth/oauth/random-nickname"
    )
    return response.data.nickname
  },

  completeSocialSignup: async (payload: {
    ticket: string
    nickname: string
    useOauthProfileImage: boolean
    defaultProfileImage?: string
  }): Promise<AuthTokenResponse> => {
    const response = await apiClient.post<AuthTokenResponse>(
      "/api/auth/oauth/complete-signup",
      payload
    )
    return response.data
  },

  requestEmailVerification: async (
    _userId: number,
    email: string
  ): Promise<{ message: string; devCode?: string }> => {
    const response = await apiClient.post<{ message: string; devCode?: string }>(
      "/api/auth/email/verification-request",
      { email }
    )
    return response.data
  },

  verifyEmailCode: async (
    _userId: number,
    email: string,
    code: string
  ): Promise<{ verified: boolean; message: string; user?: UserResponse }> => {
    const response = await apiClient.post<{
      verified: boolean
      message: string
      user?: UserResponse
    }>("/api/auth/email/verify", { email, code })
    if (response.data.user && response.data.user.id) {
      authService.setSession(response.data.user)
    } else {
      const current = authService.getSession()
      if (current) {
        authService.setSession({ ...current, emailVerified: true })
      }
    }
    return response.data
  },

  linkSocial: async (_userId: number, provider: string, oauthId?: string): Promise<UserResponse> => {
    const response = await apiClient.post<UserResponse>(`/api/auth/social/${provider}`, {
      oauthId,
    })
    authService.setSession(response.data)
    return response.data
  },

  unlinkSocial: async (_userId: number, provider: string): Promise<UserResponse> => {
    const response = await apiClient.delete<UserResponse>(`/api/auth/social/${provider}`)
    authService.setSession(response.data)
    return response.data
  },

  withdraw: async (_userId: number): Promise<void> => {
    await apiClient.delete("/api/auth/withdraw")
    authService.clearSession()
  },

  getAccessToken: (): string | null => {
    if (typeof window === "undefined") return null
    return localStorage.getItem("accessToken")
  },

  getRefreshToken: (): string | null => {
    if (typeof window === "undefined") return null
    return localStorage.getItem("refreshToken")
  },

  setTokens: (accessToken: string, refreshToken: string) => {
    if (typeof window === "undefined") return
    localStorage.setItem("accessToken", accessToken)
    localStorage.setItem("refreshToken", refreshToken)
  },

  setAuthSession: (auth: AuthTokenResponse) => {
    authService.setTokens(auth.accessToken, auth.refreshToken)
    authService.setSession(auth.user)
  },

  getMyTravelPreference: async (): Promise<UserTravelPreference | null> => {
    const res = await apiClient.get<UserTravelPreference>("/api/users/me/preference")
    if (res.status === 204 || !res.data) return null
    return res.data
  },

  upsertMyTravelPreference: async (
    payload: UserTravelPreferencePayload
  ): Promise<UserTravelPreference> => {
    const res = await apiClient.put<UserTravelPreference>("/api/users/me/preference", payload)
    return res.data
  },

  setSession: (user: UserResponse) => {
    if (typeof window === "undefined") return
    const existingAvatar = localStorage.getItem("profileImage")
    const resolvedAvatar =
      user.profileImage && user.profileImage.trim()
        ? user.profileImage
        : existingAvatar || generateRandomProfileImage()

    localStorage.setItem("isAuthenticated", "true")
    localStorage.setItem("userId", String(user.id))
    localStorage.setItem("email", user.email)
    localStorage.setItem("nickname", user.nickname)
    localStorage.setItem("profileImage", resolvedAvatar)
    localStorage.setItem("bio", user.bio || "")
    localStorage.setItem("emailVerified", String(user.emailVerified))
    if (user.hasPassword !== undefined) {
      localStorage.setItem("hasPassword", String(user.hasPassword))
    }
    localStorage.setItem("provider", user.provider || "LOCAL")
    localStorage.setItem("linkedProviders", JSON.stringify(user.linkedProviders || []))
    window.dispatchEvent(
      new CustomEvent("wandermap:user-updated", {
        detail: { ...user, profileImage: resolvedAvatar },
      })
    )
  },

  clearSession: () => {
    if (typeof window === "undefined") return
    localStorage.removeItem("isAuthenticated")
    localStorage.removeItem("userId")
    localStorage.removeItem("email")
    localStorage.removeItem("nickname")
    localStorage.removeItem("profileImage")
    localStorage.removeItem("bio")
    localStorage.removeItem("emailVerified")
    localStorage.removeItem("hasPassword")
    localStorage.removeItem("provider")
    localStorage.removeItem("linkedProviders")
    localStorage.removeItem("accessToken")
    localStorage.removeItem("refreshToken")
    window.dispatchEvent(new CustomEvent("wandermap:user-updated", { detail: null }))
  },

  getSession: (): UserResponse | null => {
    if (typeof window === "undefined") return null
    const isAuth = localStorage.getItem("isAuthenticated")
    const accessToken = localStorage.getItem("accessToken")
    if (isAuth !== "true" || !accessToken) return null
    const id = Number(localStorage.getItem("userId"))
    if (!id) return null
    let linkedProviders: string[] = []
    try {
      const raw = localStorage.getItem("linkedProviders")
      if (raw) linkedProviders = JSON.parse(raw)
    } catch {}
    return {
      id,
      email: localStorage.getItem("email") || "",
      nickname: localStorage.getItem("nickname") || "여행가",
      profileImage: localStorage.getItem("profileImage") || DEFAULT_PROFILE_IMAGE,
      bio: localStorage.getItem("bio") || "나만의 특별한 여정을 기록하고 관리하고 있습니다.",
      emailVerified: localStorage.getItem("emailVerified") === "true",
      hasPassword:
        localStorage.getItem("hasPassword") !== null
          ? localStorage.getItem("hasPassword") === "true"
          : (localStorage.getItem("provider") || "LOCAL") === "LOCAL",
      provider: localStorage.getItem("provider") || "LOCAL",
      linkedProviders,
      createdAt: "",
    }
  },
}
