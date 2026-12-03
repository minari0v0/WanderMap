"use client"

import { useEffect, use } from "react"
import { useRouter } from "next/navigation"

interface JoinPageProps {
  params: Promise<{ inviteCode: string }>
}

export default function JoinPage({ params }: JoinPageProps) {
  const router = useRouter()
  const { inviteCode } = use(params)

  useEffect(() => {
    router.replace(`/trips/${encodeURIComponent(inviteCode)}`)
  }, [inviteCode, router])

  return (
    <div className="flex h-dvh items-center justify-center bg-[#F7F7F2] text-slate-500">
      <div className="text-center space-y-2 px-4">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#1A9E7A] border-t-transparent mx-auto" />
        <p className="text-sm font-bold text-[#52525B]">여행 페이지로 이동하는 중...</p>
      </div>
    </div>
  )
}
