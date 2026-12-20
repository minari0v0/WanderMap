"use client"

import React from "react"

export type RecordFontId = "batang" | "maru" | "dodum"

export interface RecordFontOption {
  id: RecordFontId
  label: string
  tagline: string
  sample: string
}

export const RECORD_FONT_OPTIONS: readonly RecordFontOption[] = [
  {
    id: "batang",
    label: "고운바탕",
    tagline: "차분한 여행 에세이 톤",
    sample: "비 갠 아침, 돌계단이 반짝였다.",
  },
  {
    id: "maru",
    label: "마루부리",
    tagline: "선명한 현대적 명조체",
    sample: "비 갠 아침, 돌계단이 반짝였다.",
  },
  {
    id: "dodum",
    label: "고운돋움",
    tagline: "담백하고 가벼운 산세리프",
    sample: "비 갠 아침, 돌계단이 반짝였다.",
  },
] as const

export function normalizeRecordFont(raw?: string | null): RecordFontId {
  const lower = (raw || "").trim().toLowerCase()
  if (lower === "maru" || lower === "dodum" || lower === "batang") {
    return lower
  }
  return "batang"
}

export function getRecordFontLabel(raw?: string | null): string {
  const id = normalizeRecordFont(raw)
  return RECORD_FONT_OPTIONS.find((opt) => opt.id === id)?.label ?? "고운바탕"
}

export interface RecordTextProps extends React.HTMLAttributes<HTMLDivElement> {
  font?: string | null
  variant?: "diary" | "memo"
  children: React.ReactNode
}

/**
 * 여행 기록(다이어리)과 일정 메모에 선택한 기록 폰트를 통일 적용하는 래퍼 컴포넌트.
 */
export function RecordText({
  font,
  variant = "diary",
  className = "",
  children,
  ...rest
}: RecordTextProps) {
  const normalized = normalizeRecordFont(font)
  const variantClass =
    variant === "diary" ? "record-diary-body" : "record-memo-body"

  return (
    <div
      data-record-font={normalized}
      className={`${variantClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  )
}
