"use client"

import { useState } from "react"
import {
  Check,
  Clock,
  MapPin,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react"
import { UserAvatar } from "@/components/ui/user-avatar"

interface DemoSpot {
  id: number
  order: number
  name: string
  category: string
  time: string
  address: string
  x: number
  y: number
  agree: number
  disagree: number
  confirmed: boolean
}

const DEMO_MEMBERS = [
  { id: "hedgehog", profileImage: "emoji:🦔?bg=sage", nickname: "동행자 1" },
  { id: "fox", profileImage: "emoji:🦊?bg=peach", nickname: "동행자 2" },
  { id: "cat", profileImage: "emoji:😺?bg=lavender", nickname: "동행자 3" },
]

const DEMO_SPOTS: DemoSpot[] = [
  {
    id: 1,
    order: 1,
    name: "미나미센바 로스터리 카페",
    category: "카페",
    time: "10:30",
    address: "오사카 주오구 미나미센바 3초메",
    x: 24,
    y: 34,
    agree: 3,
    disagree: 0,
    confirmed: true,
  },
  {
    id: 2,
    order: 2,
    name: "신사이바시 스시로",
    category: "식당",
    time: "12:30",
    address: "오사카 주오구 히가시신사이바시",
    x: 47,
    y: 26,
    agree: 2,
    disagree: 0,
    confirmed: false,
  },
  {
    id: 3,
    order: 3,
    name: "도톤보리 리버워크",
    category: "명소",
    time: "15:00",
    address: "오사카 주오구 도톤보리 1초메",
    x: 54,
    y: 66,
    agree: 3,
    disagree: 0,
    confirmed: true,
  },
  {
    id: 4,
    order: 4,
    name: "호젠지 골목 야키토리",
    category: "식당",
    time: "18:30",
    address: "오사카 주오구 난바 1초메",
    x: 78,
    y: 48,
    agree: 2,
    disagree: 1,
    confirmed: false,
  },
]

export function LandingMapPreview() {
  const [activeId, setActiveId] = useState<number>(2)
  const [userVotes, setUserVotes] = useState<Record<number, "AGREE" | "DISAGREE" | null>>({
    2: "AGREE",
  })

  const activeSpot = DEMO_SPOTS.find((s) => s.id === activeId) ?? DEMO_SPOTS[0]
  const myVote = userVotes[activeSpot.id] ?? null

  const baseAgree = activeSpot.id === 2 ? activeSpot.agree - 1 : activeSpot.agree
  const displayAgree = baseAgree + (myVote === "AGREE" ? 1 : 0)
  const displayDisagree = activeSpot.disagree + (myVote === "DISAGREE" ? 1 : 0)
  const isConfirmed = activeSpot.confirmed || displayAgree >= 2

  function handleVote(choice: "AGREE" | "DISAGREE") {
    setUserVotes((prev) => ({
      ...prev,
      [activeSpot.id]: prev[activeSpot.id] === choice ? null : choice,
    }))
  }

  return (
    <div className="relative">
      <div className="relative overflow-hidden rounded-3xl border border-[#E2E2DA] bg-white shadow-xl">
        {/* 상단 워크스페이스 미니 헤더 */}
        <div className="flex items-center justify-between border-b border-[#E2E2DA]/80 bg-white px-4 py-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-[#EDFAF4] text-[#1A9E7A]">
              <MapPin className="size-3.5" />
            </span>
            <div className="min-w-0">
              <h4 className="truncate text-xs sm:text-sm font-extrabold text-[#18181B]">
                오사카 미나미 동선 계획
              </h4>
              <p className="text-[11px] font-medium text-[#6B6B72]">
                Day 1 · 장소 4곳
              </p>
            </div>
          </div>

          {/* 원더맵 기본 프로필 3개 레이어 스택 */}
          <div className="flex items-center -space-x-2.5 shrink-0" aria-label="동행 멤버 3명">
            {DEMO_MEMBERS.map((member, idx) => (
              <div
                key={member.id}
                style={{ zIndex: DEMO_MEMBERS.length - idx }}
                className="relative rounded-full ring-2 ring-white shadow-sm"
              >
                <UserAvatar
                  profileImage={member.profileImage}
                  nickname={member.nickname}
                  size="sm"
                  className="!size-8 [&>span]:text-[16px] border border-black/10"
                />
              </div>
            ))}
          </div>
        </div>

        {/* 무채색 벡터 지도 캔버스 (Google Maps API 미사용, 하단 카드와 완전 분리) */}
        <div className="relative h-[212px] sm:h-[228px] w-full overflow-hidden bg-[#F4F3EE] select-none">
          <svg
            viewBox="0 0 600 320"
            preserveAspectRatio="xMidYMid slice"
            className="absolute inset-0 h-full w-full"
            aria-hidden
          >
            {/* 기본 지면 (#F4F3EE) */}
            <rect width="600" height="320" fill="#F4F3EE" />

            {/* 공원 영역 (#E6EDE3) */}
            <rect x="24" y="26" width="72" height="48" rx="6" fill="#E6EDE3" />
            <rect x="472" y="22" width="94" height="54" rx="6" fill="#E6EDE3" />
            <rect x="498" y="236" width="72" height="52" rx="6" fill="#E6EDE3" />

            {/* 운하 / 수로 (#DCE7E8) */}
            <path
              d="M 0 242 Q 160 234 310 242 T 600 236 L 600 256 Q 450 262 310 258 T 0 260 Z"
              fill="#DCE7E8"
            />

            {/* 도시 블록 사이 보조 도로 (#FFFFFF) */}
            <g stroke="#FFFFFF" strokeWidth="5" strokeLinecap="square">
              <line x1="92" y1="0" x2="92" y2="320" />
              <line x1="168" y1="0" x2="168" y2="320" />
              <line x1="244" y1="0" x2="244" y2="320" />
              <line x1="338" y1="0" x2="338" y2="320" />
              <line x1="418" y1="0" x2="418" y2="320" />
              <line x1="496" y1="0" x2="496" y2="320" />

              <line x1="0" y1="48" x2="600" y2="48" />
              <line x1="0" y1="106" x2="600" y2="106" />
              <line x1="0" y1="210" x2="600" y2="210" />
              <line x1="0" y1="286" x2="600" y2="286" />
            </g>

            {/* 주요 간선도로 (#FFFFFF 두꺼운 선 + #E8E6DF 외곽선) */}
            <g>
              <line x1="286" y1="0" x2="286" y2="320" stroke="#E8E6DF" strokeWidth="14" />
              <line x1="286" y1="0" x2="286" y2="320" stroke="#FFFFFF" strokeWidth="10" />

              <line x1="0" y1="162" x2="600" y2="162" stroke="#E8E6DF" strokeWidth="13" />
              <line x1="0" y1="162" x2="600" y2="162" stroke="#FFFFFF" strokeWidth="9" />
            </g>

            {/* 절제된 무채색 지명 / 도로 라벨 */}
            <g
              fill="#A3A39C"
              fontFamily="sans-serif"
              fontWeight="600"
              letterSpacing="0.02em"
            >
              <text x="108" y="88" fontSize="10">미나미센바</text>
              <text x="356" y="88" fontSize="10">히가시신사이바시</text>
              <text x="110" y="157" fontSize="9.5" fill="#8A8A85">나가호리 거리</text>
              <text x="434" y="157" fontSize="9.5" fill="#8A8A85">국도 308호선</text>
              <text x="180" y="232" fontSize="10">도톤보리</text>
              <text x="430" y="232" fontSize="10">난바</text>
              <text
                x="281"
                y="132"
                fontSize="9"
                fill="#9A9A92"
                transform="rotate(-90 281 132)"
              >
                미도스지 도로
              </text>
            </g>
          </svg>

          {/* 핀 간 에메랄드 점선 경로 오버레이 */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full"
            aria-hidden
          >
            {DEMO_SPOTS.slice(0, -1).map((spot, idx) => {
              const next = DEMO_SPOTS[idx + 1]
              const isHighlighted =
                spot.id === activeSpot.id || next.id === activeSpot.id
              return (
                <line
                  key={`${spot.id}-${next.id}`}
                  x1={spot.x}
                  y1={spot.y}
                  x2={next.x}
                  y2={next.y}
                  stroke={isHighlighted ? "#148466" : "#1A9E7A"}
                  strokeWidth={isHighlighted ? 0.9 : 0.65}
                  strokeDasharray="1.8 1.5"
                  strokeLinecap="round"
                  opacity={isHighlighted ? 0.95 : 0.6}
                />
              )
            })}
          </svg>

          {/* 원형 순번 핀 (움직임/펄스 없이 정적으로 선명하게) */}
          {DEMO_SPOTS.map((spot) => {
            const isActive = spot.id === activeSpot.id
            return (
              <button
                key={spot.id}
                type="button"
                onClick={() => setActiveId(spot.id)}
                style={{ left: `${spot.x}%`, top: `${spot.y}%` }}
                className="group absolute -translate-x-1/2 -translate-y-1/2 focus:outline-none cursor-pointer"
                aria-label={`${spot.order}번 장소 ${spot.name}`}
              >
                <span
                  className={`flex items-center justify-center rounded-full font-black shadow-md transition-transform duration-150 ${
                    isActive
                      ? "size-9 border-[3px] border-white bg-[#1A9E7A] text-sm text-white scale-105"
                      : "size-7 border-[2.5px] border-[#1A9E7A] bg-white text-xs text-[#148466] group-hover:scale-110"
                  }`}
                >
                  {spot.order}
                </span>
              </button>
            )
          })}
        </div>

        {/* 하단 장소 정보 & 투표 패널 (지도 영역과 완전 분리) */}
        <div className="border-t border-[#E2E2DA]/80 bg-white px-4 py-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-[#1A9E7A] text-[10px] font-black text-white">
                  {activeSpot.order}
                </span>
                <span className="rounded-md bg-[#F4F4F0] px-1.5 py-0.5 text-[10px] font-bold text-[#52525B]">
                  {activeSpot.category}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#71717A]">
                  <Clock className="size-2.5" />
                  {activeSpot.time}
                </span>
              </div>
              <h5 className="mt-1 truncate text-sm font-extrabold text-[#18181B]">
                {activeSpot.name}
              </h5>
              <p className="truncate text-[11px] text-[#6B6B72]">
                {activeSpot.address}
              </p>
            </div>

            {isConfirmed ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#EDFAF4] px-2.5 py-1 text-[10px] font-extrabold text-[#148466]">
                <Check className="size-3 stroke-[3]" />
                확정됨
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#FFF7E6] px-2.5 py-1 text-[10px] font-extrabold text-[#B45309]">
                투표 중
              </span>
            )}
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2 pt-2.5 border-t border-[#F0F0EA]">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleVote("AGREE")}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  myVote === "AGREE"
                    ? "border-[#1A9E7A] bg-[#EDFAF4] text-[#148466]"
                    : "border-[#E2E2DA] bg-white text-[#6B6B72] hover:border-[#1A9E7A]/60"
                }`}
              >
                <ThumbsUp className="size-3" />
                <span>{displayAgree}</span>
              </button>
              <button
                type="button"
                onClick={() => handleVote("DISAGREE")}
                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  myVote === "DISAGREE"
                    ? "border-rose-400 bg-rose-50 text-rose-600"
                    : "border-[#E2E2DA] bg-white text-[#6B6B72] hover:border-rose-300"
                }`}
              >
                <ThumbsDown className="size-3" />
                <span>{displayDisagree}</span>
              </button>
            </div>

            <div className="flex items-center gap-1">
              {DEMO_SPOTS.map((spot) => (
                <button
                  key={spot.id}
                  type="button"
                  onClick={() => setActiveId(spot.id)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    spot.id === activeSpot.id
                      ? "w-4 bg-[#1A9E7A]"
                      : "w-1.5 bg-[#D4D4CE] hover:bg-[#A1A1AA]"
                  }`}
                  aria-label={`${spot.order}번 장소로 이동`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
