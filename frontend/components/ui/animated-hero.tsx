"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, Link2, Map, ThumbsUp } from "lucide-react"

const WORDS = ["지도를 보며", "싸우지 않고", "투표로 쉽게", "AI 추천으로"]

export function Hero() {
  const router = useRouter()
  const [index, setIndex] = useState(0)
  const [fade, setFade] = useState(true)

  useEffect(() => {
    const interval = setInterval(() => {
      setFade(false)
      setTimeout(() => {
        setIndex((prev) => (prev + 1) % WORDS.length)
        setFade(true)
      }, 250)
    }, 2600)

    return () => clearInterval(interval)
  }, [])

  return (
    <div className="space-y-6 text-left lg:pb-2">
      {/* 헤드라인 + 자연스러운 간격(4.85em)의 단어 고정 슬롯 */}
      <h1 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight leading-[1.25] text-[#18181B] break-keep">
        <span className="block mb-1.5">엑셀로 싸우던 여행 계획,</span>
        <span className="inline-flex items-baseline whitespace-nowrap">
          <span className="relative inline-block w-[4.85em] shrink-0 text-left">
            <span
              className={`inline-block text-[#1A9E7A] transition-all duration-250 transform ${
                fade ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-1.5"
              }`}
            >
              {WORDS[index]}
            </span>
          </span>
          <span className="inline-block">함께 결정해요.</span>
        </span>
      </h1>

      <p className="text-sm sm:text-[15px] text-[#4A4A52] max-w-[540px] leading-relaxed break-keep">
        가고 싶은 곳을 지도에 담고, 친구와 함께 일정을 맞춰보세요.
        <br className="hidden sm:inline" /> 공유부터 동선 정리까지 원더맵에서 한 번에 끝나요.
      </p>

      {/* 핵심 기능 요약 */}
      <div className="grid grid-cols-3 gap-3 max-w-[540px] pt-5 border-t border-[#E2E2DA]/60 text-xs text-[#52525B]">
        <div className="flex items-center gap-1.5 font-medium">
          <Map className="size-3.5 shrink-0 text-[#1A9E7A]" /> 지도 위 동선 정리
        </div>
        <div className="flex items-center gap-1.5 font-medium">
          <ThumbsUp className="size-3.5 shrink-0 text-[#1A9E7A]" /> 함께하는 찬반 투표
        </div>
        <div className="flex items-center gap-1.5 font-medium">
          <Link2 className="size-3.5 shrink-0 text-[#1A9E7A]" /> 링크 하나로 공유
        </div>
      </div>

      {/* 하단 우측 시작하기 버튼 */}
      <div className="flex justify-end max-w-[540px] pt-1">
        <button
          onClick={() => router.push("/login")}
          className="flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#1A9E7A] px-7 py-3.5 text-sm font-bold text-white hover:bg-[#158063] transition shadow-lg shadow-[#1A9E7A]/25 hover:shadow-xl hover:shadow-[#1A9E7A]/30 cursor-pointer"
        >
          시작하기 <ArrowRight className="size-4" />
        </button>
      </div>
    </div>
  )
}
