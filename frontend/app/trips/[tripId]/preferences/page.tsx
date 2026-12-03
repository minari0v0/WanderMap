"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"

export default function LegacyTripPreferencesRedirectPage() {
  const router = useRouter()

  useEffect(() => {
    router.replace("/mypage?openPreference=1")
  }, [router])

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F8F8F6] text-sm font-semibold text-[#6B6B72]">
      마이페이지 여행 취향 설정으로 이동 중입니다...
    </div>
  )
}
