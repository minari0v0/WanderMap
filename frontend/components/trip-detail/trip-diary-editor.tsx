"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  Bold,
  BookOpenText,
  CalendarPlus,
  Check,
  CheckSquare,
  ChevronRight,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Italic,
  List,
  Loader2,
  Minus,
  Pencil,
  Quote,
  Save,
  Table2,
  X,
} from "lucide-react"
import type {
  TripExpenseSummaryResponse,
  TripItineraryResponse,
} from "@/lib/trip-service"
import { formatMoney } from "@/components/trip-detail/day-expense-bar"
import { uploadImageToCloudinary } from "@/lib/cloudinary"
import { showToast } from "@/components/ui/system-alert"

export interface DiaryHeading {
  id: string
  level: 1 | 2 | 3
  text: string
}

export interface TripDiaryEditorProps {
  tripTitle: string
  destination: string
  dateRangeLabel: string
  diaryMemo: string
  diaryUpdatedAt?: string | null
  itinerary: TripItineraryResponse | null
  expenseSummary?: TripExpenseSummaryResponse | null
  onSave: (nextMemo: string) => Promise<void>
  onHeadingsChange?: (headings: DiaryHeading[]) => void
}

interface ImportOptions {
  includeHeader: boolean
  includePlaces: boolean
  includeTime: boolean
  includePlaceMemos: boolean
  includeExpenseSummary: boolean
  includeConclusion: boolean
}

/** 마크다운 본문에서 목차용 헤딩(#, ##, ###)을 추출한다. */
export function extractDiaryHeadings(markdown: string): DiaryHeading[] {
  if (!markdown) return []
  const lines = markdown.replace(/\r\n/g, "\n").split("\n")
  const headings: DiaryHeading[] = []
  let idx = 0
  for (const raw of lines) {
    const line = raw.trim()
    const match = /^(#{1,3})\s+(.+)$/.exec(line)
    if (!match) continue
    const level = match[1].length as 1 | 2 | 3
    const text = match[2].replace(/[*_`~]/g, "").trim()
    if (!text) continue
    headings.push({
      id: `diary-heading-${idx}`,
      level,
      text,
    })
    idx += 1
  }
  return headings
}

function formatExpenseSummaryText(
  expenseSummary?: TripExpenseSummaryResponse | null
): string | null {
  if (!expenseSummary) return null
  const totals = expenseSummary.tripTotalsByCurrency
  if (totals) {
    const entries = Object.entries(totals)
      .filter(([, v]) => Number(v) > 0)
      .sort(([a], [b]) => {
        if (a.toUpperCase() === "KRW" && b.toUpperCase() !== "KRW") return -1
        if (a.toUpperCase() !== "KRW" && b.toUpperCase() === "KRW") return 1
        return 0
      })
    if (entries.length > 0) {
      return entries.map(([c, v]) => formatMoney(v, c)).join(" · ")
    }
  }
  if ((expenseSummary.tripTotalAmount ?? 0) > 0) {
    return formatMoney(expenseSummary.tripTotalAmount, "KRW")
  }
  return null
}

/** 선택한 일차·항목 옵션만으로 마크다운 여행 기록 초안을 생성한다. */
function buildSelectedDiaryTemplate(
  tripTitle: string,
  destination: string,
  dateRangeLabel: string,
  itinerary: TripItineraryResponse | null,
  expenseSummary: TripExpenseSummaryResponse | null | undefined,
  selectedDayNumbers: number[],
  options: ImportOptions
): string {
  const lines: string[] = []

  if (options.includeHeader) {
    lines.push(`# ${tripTitle}`)
    lines.push(`> ${dateRangeLabel} · ${destination}`)
    lines.push("")
  }

  const allDays = itinerary?.days || []
  const chosenDays = allDays.filter((d) => selectedDayNumbers.includes(d.dayNumber))

  if (options.includePlaces && chosenDays.length > 0) {
    for (const day of chosenDays) {
      const dateSuffix = day.date ? ` · ${day.date}` : ""
      lines.push(`## Day ${day.dayNumber}${dateSuffix}`)
      if (!day.places || day.places.length === 0) {
        lines.push("- 이날의 기억을 자유롭게 적어 보세요.")
      } else {
        for (let i = 0; i < day.places.length; i++) {
          const p = day.places[i]
          const timePart =
            options.includeTime && p.expectedVisitTime
              ? `**${p.expectedVisitTime}** · `
              : ""
          const catPart = p.category ? ` _(${p.category})_` : ""
          lines.push(`### ${i + 1}. ${p.name}`)
          if (timePart || catPart) {
            lines.push(`- ${timePart}${catPart.trim()}`.replace(/·\s*$/, "").trim())
          }
          if (options.includePlaceMemos && p.memo && p.memo.trim()) {
            const cleanMemo = p.memo.trim().replace(/\r\n/g, "\n")
            lines.push(cleanMemo)
          }
          lines.push("")
        }
      }
      lines.push("")
    }
  }

  if (options.includeExpenseSummary) {
    const totalText = formatExpenseSummaryText(expenseSummary)
    lines.push("## 지출 요약")
    lines.push(totalText ? `- 총 지출: **${totalText}**` : "- 기록된 지출이 아직 없습니다.")
    lines.push("")
  }

  if (options.includeConclusion) {
    lines.push("## 여행 총평")
    lines.push("- 가장 기억에 남았던 순간:")
    lines.push("- 다음에 다시 가고 싶은 곳:")
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

function formatUpdatedAt(iso?: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  const mm = String(date.getMonth() + 1).padStart(2, "0")
  const dd = String(date.getDate()).padStart(2, "0")
  const hh = String(date.getHours()).padStart(2, "0")
  const min = String(date.getMinutes()).padStart(2, "0")
  return `${mm}.${dd} ${hh}:${min}`
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes("|")) return false
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "")
  return stripped.split("|").every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
}

function splitTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim())
}

function renderInline(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const pattern =
    /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g
  let lastIndex = 0
  let match: RegExpExecArray | null
  let key = 0

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index))
    }
    const token = match[0]
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key++} className="font-bold text-[#18181B]">
          {token.slice(2, -2)}
        </strong>
      )
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(
        <del key={key++} className="text-[#9A9AA3] line-through">
          {token.slice(2, -2)}
        </del>
      )
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key++}
          className="rounded-md bg-[#F2F2EE] px-1.5 py-0.5 font-mono text-[0.88em] text-[#148466]"
        >
          {token.slice(1, -1)}
        </code>
      )
    } else if (
      (token.startsWith("*") && token.endsWith("*")) ||
      (token.startsWith("_") && token.endsWith("_"))
    ) {
      nodes.push(
        <em key={key++} className="italic text-[#52525B]">
          {token.slice(1, -1)}
        </em>
      )
    } else if (match[2] && match[3]) {
      nodes.push(
        <a
          key={key++}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-[#1A9E7A] underline decoration-[#1A9E7A]/40 underline-offset-2 hover:decoration-[#1A9E7A]"
        >
          {match[2]}
        </a>
      )
    } else {
      nodes.push(token)
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex))
  }
  return nodes
}

interface RenderedMarkdownProps {
  content: string
  onToggleCheckbox?: (lineIndex: number) => void
  onImageClick?: (src: string, alt: string) => void
}

function TripDiaryMarkdownView({
  content,
  onToggleCheckbox,
  onImageClick,
}: RenderedMarkdownProps) {
  const lines = useMemo(() => content.replace(/\r\n/g, "\n").split("\n"), [content])

  const elements: React.ReactNode[] = []
  let headingIdx = 0
  let i = 0

  while (i < lines.length) {
    const raw = lines[i]
    const trimmed = raw.trim()

    if (!trimmed) {
      i += 1
      continue
    }

    // 1. 토글 블록 (:::toggle 제목 ... :::)
    if (trimmed.startsWith(":::toggle")) {
      const title = trimmed.replace(/^:::toggle\s*/, "").trim() || "자세히 보기"
      const bodyLines: string[] = []
      const startKey = i
      i += 1
      while (i < lines.length && lines[i].trim() !== ":::") {
        bodyLines.push(lines[i])
        i += 1
      }
      if (i < lines.length && lines[i].trim() === ":::") {
        i += 1
      }
      elements.push(
        <details
          key={`toggle-${startKey}`}
          className="group my-3.5 rounded-2xl border border-[#E6E6DF] bg-[#FAFAF8] px-4 py-3"
        >
          <summary className="flex cursor-pointer list-none items-center gap-2 text-[15px] font-bold text-[#18181B]">
            <ChevronRight className="size-4 text-[#71717A] transition-transform group-open:rotate-90" />
            <span>{title}</span>
          </summary>
          <div className="mt-2.5 pl-6 text-[14.5px] leading-relaxed text-[#3F3F46] whitespace-pre-wrap">
            {bodyLines.join("\n").trim() || "내용이 비어 있습니다."}
          </div>
        </details>
      )
      continue
    }

    // 2. 헤딩 (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1].length
      const text = headingMatch[2].trim()
      const anchorId = `diary-heading-${headingIdx}`
      headingIdx += 1

      if (level === 1) {
        elements.push(
          <h1
            key={`h-${i}`}
            id={anchorId}
            className="scroll-mt-6 mt-1 mb-4 text-2xl sm:text-[28px] font-black tracking-tight text-[#18181B]"
          >
            {renderInline(text)}
          </h1>
        )
      } else if (level === 2) {
        elements.push(
          <h2
            key={`h-${i}`}
            id={anchorId}
            className="scroll-mt-6 mt-8 mb-3 flex items-center gap-2.5 border-b border-[#EFEFE9] pb-2 text-lg sm:text-xl font-extrabold tracking-tight text-[#18181B]"
          >
            <span className="h-4.5 w-1 rounded-full bg-[#1A9E7A]" />
            <span>{renderInline(text)}</span>
          </h2>
        )
      } else {
        elements.push(
          <h3
            key={`h-${i}`}
            id={anchorId}
            className="scroll-mt-6 mt-5 mb-2 text-base font-bold text-[#18181B]"
          >
            {renderInline(text)}
          </h3>
        )
      }
      i += 1
      continue
    }

    // 3. 구분선
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} className="my-6 border-t border-[#E6E6DF]" />)
      i += 1
      continue
    }

    // 4. 이미지 (![alt](url))
    const imageMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed)
    if (imageMatch) {
      const alt = imageMatch[1] || "여행 사진"
      const src = imageMatch[2]
      elements.push(
        <figure key={`img-${i}`} className="my-5">
          <button
            type="button"
            onClick={() => onImageClick?.(src, alt)}
            className="block w-full overflow-hidden rounded-2xl border border-[#E6E6DF] bg-[#F4F4F0] text-left transition hover:border-[#1A9E7A]/40 cursor-zoom-in"
          >
            <img
              src={src}
              alt={alt}
              className="max-h-[480px] w-full object-cover"
              loading="lazy"
            />
          </button>
          {imageMatch[1] && imageMatch[1] !== "사진" && (
            <figcaption className="mt-1.5 text-center text-xs text-[#8A8A93]">
              {imageMatch[1]}
            </figcaption>
          )}
        </figure>
      )
      i += 1
      continue
    }

    // 5. 마크다운 표
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headerCells = splitTableCells(lines[i])
      const rows: string[][] = []
      const tableStart = i
      i += 2
      while (i < lines.length && lines[i].trim().includes("|")) {
        rows.push(splitTableCells(lines[i]))
        i += 1
      }
      elements.push(
        <div
          key={`table-${tableStart}`}
          className="my-4 overflow-x-auto rounded-2xl border border-[#E2E2DA]"
        >
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="bg-[#F6F6F2] text-xs font-bold text-[#52525B]">
                {headerCells.map((cell, cIdx) => (
                  <th
                    key={cIdx}
                    className="border-b border-[#E2E2DA] px-4 py-2.5 whitespace-nowrap"
                  >
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFEFE9] bg-white">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-[#FAFAF8]">
                  {headerCells.map((_, cIdx) => (
                    <td key={cIdx} className="px-4 py-2.5 text-[#27272A]">
                      {renderInline(row[cIdx] || "")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // 6. 인용구 (>)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = []
      const quoteStart = i
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""))
        i += 1
      }
      elements.push(
        <blockquote
          key={`quote-${quoteStart}`}
          className="my-3.5 rounded-r-xl border-l-[3px] border-[#1A9E7A] bg-[#F5FBF8] px-4 py-3 text-[14.5px] leading-relaxed text-[#3F3F46]"
        >
          {quoteLines.map((ql, idx) => (
            <p key={idx} className={idx > 0 ? "mt-1" : ""}>
              {renderInline(ql)}
            </p>
          ))}
        </blockquote>
      )
      continue
    }

    // 7. 체크리스트 (- [ ] / - [x])
    if (/^[-*]\s+\[([ xX])\]\s+/.test(trimmed)) {
      const checkItems: { lineIndex: number; checked: boolean; text: string }[] = []
      const listStart = i
      while (i < lines.length) {
        const m = /^[-*]\s+\[([ xX])\]\s+(.*)$/.exec(lines[i].trim())
        if (!m) break
        checkItems.push({
          lineIndex: i,
          checked: m[1].toLowerCase() === "x",
          text: m[2],
        })
        i += 1
      }
      elements.push(
        <ul key={`check-${listStart}`} className="my-3 space-y-2">
          {checkItems.map((ci) => (
            <li key={ci.lineIndex} className="flex items-start gap-2.5 text-[15px] leading-relaxed">
              <button
                type="button"
                onClick={() => onToggleCheckbox?.(ci.lineIndex)}
                disabled={!onToggleCheckbox}
                className={`mt-1 flex size-4.5 shrink-0 items-center justify-center rounded-md border transition ${
                  ci.checked
                    ? "border-[#1A9E7A] bg-[#1A9E7A] text-white"
                    : "border-[#D4D4CE] bg-white hover:border-[#1A9E7A]"
                } ${onToggleCheckbox ? "cursor-pointer" : "cursor-default"}`}
                aria-label={ci.checked ? "체크 해제" : "체크"}
              >
                {ci.checked && <Check className="size-3 stroke-[3]" />}
              </button>
              <span
                className={
                  ci.checked ? "text-[#9A9AA3] line-through" : "text-[#27272A]"
                }
              >
                {renderInline(ci.text)}
              </span>
            </li>
          ))}
        </ul>
      )
      continue
    }

    // 8. 일반 글머리 목록 (- / *)
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = []
      const listStart = i
      while (
        i < lines.length &&
        /^[-*]\s+/.test(lines[i].trim()) &&
        !/^[-*]\s+\[[ xX]\]\s+/.test(lines[i].trim())
      ) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""))
        i += 1
      }
      elements.push(
        <ul
          key={`ul-${listStart}`}
          className="my-3 space-y-1.5 pl-5 list-disc marker:text-[#1A9E7A]"
        >
          {items.map((it, idx) => (
            <li key={idx} className="text-[15px] leading-7 text-[#27272A]">
              {renderInline(it)}
            </li>
          ))}
        </ul>
      )
      continue
    }

    // 9. 번호 목록 (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      const listStart = i
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""))
        i += 1
      }
      elements.push(
        <ol
          key={`ol-${listStart}`}
          className="my-3 space-y-1.5 pl-5 list-decimal marker:font-bold marker:text-[#71717A]"
        >
          {items.map((it, idx) => (
            <li key={idx} className="text-[15px] leading-7 text-[#27272A]">
              {renderInline(it)}
            </li>
          ))}
        </ol>
      )
      continue
    }

    // 10. 일반 문단
    elements.push(
      <p key={`p-${i}`} className="my-2.5 text-[15px] leading-7.5 text-[#27272A]">
        {renderInline(raw)}
      </p>
    )
    i += 1
  }

  return <div className="min-w-0">{elements}</div>
}

export function TripDiaryEditor({
  tripTitle,
  destination,
  dateRangeLabel,
  diaryMemo,
  diaryUpdatedAt,
  itinerary,
  expenseSummary,
  onSave,
  onHeadingsChange,
}: TripDiaryEditorProps) {
  const [draft, setDraft] = useState(diaryMemo)
  const [mode, setMode] = useState<"edit" | "preview">(diaryMemo.trim() ? "preview" : "preview")
  const [isSaving, setIsSaving] = useState(false)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null)

  // 일정 불러오기 모달 상태 (일차 선택만 간결하게)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [selectedDays, setSelectedDays] = useState<number[]>([])
  const [insertMode, setInsertMode] = useState<"append" | "replace">("append")

  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setDraft(diaryMemo)
  }, [diaryMemo])

  const isDirty = draft !== diaryMemo
  const activeContent = mode === "edit" ? draft : diaryMemo
  const headings = useMemo(() => extractDiaryHeadings(activeContent), [activeContent])

  useEffect(() => {
    onHeadingsChange?.(headings)
  }, [headings, onHeadingsChange])

  async function handleSave(nextContent?: string) {
    const contentToSave = nextContent ?? draft
    setIsSaving(true)
    try {
      await onSave(contentToSave)
    } finally {
      setIsSaving(false)
    }
  }

  // Ctrl+S / Cmd+S 저장 단축키
  useEffect(() => {
    if (mode !== "edit") return
    function onKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault()
        if (!isSaving && draft !== diaryMemo) {
          void handleSave(draft)
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [mode, isSaving, draft, diaryMemo])

  function openImportModal() {
    const dayNums = (itinerary?.days || []).map((d) => d.dayNumber)
    setSelectedDays(dayNums)
    setInsertMode(draft.trim() ? "append" : "replace")
    setIsImportModalOpen(true)
  }

  function toggleDaySelection(dayNumber: number) {
    setSelectedDays((prev) =>
      prev.includes(dayNumber)
        ? prev.filter((d) => d !== dayNumber)
        : [...prev, dayNumber].sort((a, b) => a - b)
    )
  }

  function handleConfirmImport() {
    if (selectedDays.length === 0) {
      showToast("불러올 일차를 하나 이상 선택해 주세요.", "info")
      return
    }
    const generated = buildSelectedDiaryTemplate(
      tripTitle,
      destination,
      dateRangeLabel,
      itinerary,
      expenseSummary,
      selectedDays,
      {
        includeHeader: !draft.trim() || insertMode === "replace",
        includePlaces: true,
        includeTime: true,
        includePlaceMemos: false,
        includeExpenseSummary: false,
        includeConclusion: false,
      }
    )
    if (!generated) {
      showToast("불러올 일정이 없습니다.", "info")
      return
    }
    if (!draft.trim() || insertMode === "replace") {
      setDraft(generated)
    } else {
      setDraft((prev) => `${prev.trimEnd()}\n\n---\n\n${generated}`)
    }
    setIsImportModalOpen(false)
    setMode("edit")
    showToast(`${selectedDays.length}개 일차 일정을 불러왔어요.`, "success")
  }

  function insertSnippet(before: string, after = "", placeholder = "") {
    const el = textareaRef.current
    if (!el) {
      setDraft(
        (prev) =>
          `${prev}${prev && !prev.endsWith("\n") ? "\n" : ""}${before}${placeholder}${after}`
      )
      return
    }
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = draft.slice(start, end) || placeholder
    const next = draft.slice(0, start) + before + selected + after + draft.slice(end)
    setDraft(next)
    requestAnimationFrame(() => {
      el.focus()
      const cursorStart = start + before.length
      const cursorEnd = cursorStart + selected.length
      el.setSelectionRange(cursorStart, cursorEnd)
    })
  }

  function insertLinePrefix(prefix: string) {
    const el = textareaRef.current
    if (!el) {
      setDraft((prev) => `${prev}${prev && !prev.endsWith("\n") ? "\n" : ""}${prefix}`)
      return
    }
    const start = el.selectionStart
    const lineStart = draft.lastIndexOf("\n", start - 1) + 1
    const next = draft.slice(0, lineStart) + prefix + draft.slice(lineStart)
    setDraft(next)
    requestAnimationFrame(() => {
      el.focus()
      const pos = start + prefix.length
      el.setSelectionRange(pos, pos)
    })
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    setIsUploadingPhoto(true)
    try {
      const url = await uploadImageToCloudinary(file)
      const label = file.name.replace(/\.[^.]+$/, "").slice(0, 30) || "사진"
      insertSnippet(`\n![${label}](${url})\n`)
      showToast("사진이 본문에 삽입되었습니다.", "success")
    } catch {
      showToast("사진 업로드에 실패했습니다.", "error")
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  async function handleToggleCheckboxInPreview(lineIndex: number) {
    const source = isDirty ? draft : diaryMemo
    const lines = source.replace(/\r\n/g, "\n").split("\n")
    const target = lines[lineIndex]
    if (!target) return
    if (/^(\s*[-*]\s+)\[ \]/.test(target)) {
      lines[lineIndex] = target.replace(/^(\s*[-*]\s+)\[ \]/, "$1[x]")
    } else if (/^(\s*[-*]\s+)\[[xX]\]/.test(target)) {
      lines[lineIndex] = target.replace(/^(\s*[-*]\s+)\[[xX]\]/, "$1[ ]")
    } else {
      return
    }
    const updated = lines.join("\n")
    setDraft(updated)
    await handleSave(updated)
  }

  const updatedLabel = formatUpdatedAt(diaryUpdatedAt)
  const days = itinerary?.days || []
  const previewSource = isDirty ? draft : diaryMemo

  return (
    <div className="space-y-4">
      {/* 상단 액션 바 — 간결하고 높은 시인성 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-xl font-black tracking-tight text-[#18181B]">
            여행 기록
          </h2>
          {isDirty ? (
            <span className="inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700 border border-amber-200/80">
              저장 전
            </span>
          ) : (
            updatedLabel && (
              <span className="text-xs font-medium text-[#8A8A93]">
                {updatedLabel} 저장됨
              </span>
            )
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openImportModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#DEDED6] bg-white px-3 py-1.5 text-xs font-bold text-[#27272A] hover:border-[#1A9E7A] hover:text-[#148466] transition cursor-pointer shadow-2xs"
          >
            <CalendarPlus className="size-3.5 text-[#1A9E7A]" />
            <span>일정 불러오기</span>
          </button>

          {/* Obsidian 스타일 [ 작성 | 미리보기 ] 전환 */}
          <div className="inline-flex rounded-xl border border-[#DEDED6] bg-[#EFEFE9] p-0.5">
            <button
              type="button"
              onClick={() => setMode("edit")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold transition cursor-pointer ${
                mode === "edit"
                  ? "bg-white text-[#18181B] shadow-xs"
                  : "text-[#71717A] hover:text-[#18181B]"
              }`}
            >
              <Pencil className="size-3.5" />
              <span>작성</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-bold transition cursor-pointer ${
                mode === "preview"
                  ? "bg-white text-[#18181B] shadow-xs"
                  : "text-[#71717A] hover:text-[#18181B]"
              }`}
            >
              <Eye className="size-3.5" />
              <span>미리보기</span>
            </button>
          </div>

          <button
            type="button"
            disabled={isSaving || !isDirty}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] px-3.5 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-[#148466] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {isSaving ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Save className="size-3.5" />
            )}
            <span>저장</span>
          </button>
        </div>
      </div>

      {/* 본문 영역 */}
      {mode === "preview" ? (
        <section className="rounded-3xl border border-[#E2E2DA] bg-white px-7 py-8 sm:px-10 sm:py-9 shadow-xs">
          {previewSource.trim() ? (
            <TripDiaryMarkdownView
              content={previewSource}
              onToggleCheckbox={handleToggleCheckboxInPreview}
              onImageClick={(src, alt) => setLightboxImage({ src, alt })}
            />
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-[#EBF7F4] text-[#359E8C] mb-4">
                <BookOpenText className="size-6" />
              </div>
              <h3 className="text-base font-extrabold text-[#18181B]">
                아직 작성된 여행 기록이 없어요
              </h3>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={openImportModal}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2F9E8F] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#25877A] transition cursor-pointer"
                >
                  <CalendarPlus className="size-3.5" />
                  <span>일정 불러오기</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode("edit")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#DEDED6] bg-white px-4 py-2 text-xs font-bold text-[#27272A] hover:bg-[#F8F8F6] transition cursor-pointer"
                >
                  <Pencil className="size-3.5" />
                  <span>직접 작성하기</span>
                </button>
              </div>
            </div>
          )}
        </section>
      ) : (
        <section className="overflow-hidden rounded-3xl border border-[#E2E2DA] bg-white shadow-xs">
          {/* 간결한 마크다운 툴바 */}
          <div className="flex flex-wrap items-center gap-1 border-b border-[#EFEFE9] bg-[#FAFAF8] px-4 py-2.5">
            <button
              type="button"
              title="제목 1"
              onClick={() => insertLinePrefix("# ")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Heading1 className="size-4" />
            </button>
            <button
              type="button"
              title="제목 2"
              onClick={() => insertLinePrefix("## ")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Heading2 className="size-4" />
            </button>
            <button
              type="button"
              title="제목 3"
              onClick={() => insertLinePrefix("### ")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Heading3 className="size-4" />
            </button>

            <span className="mx-1 h-4 w-px bg-[#E2E2DA]" />

            <button
              type="button"
              title="굵게"
              onClick={() => insertSnippet("**", "**", "강조할 내용")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Bold className="size-4" />
            </button>
            <button
              type="button"
              title="기울임"
              onClick={() => insertSnippet("*", "*", "기울임")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Italic className="size-4" />
            </button>
            <button
              type="button"
              title="목록"
              onClick={() => insertLinePrefix("- ")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <List className="size-4" />
            </button>
            <button
              type="button"
              title="체크리스트"
              onClick={() => insertLinePrefix("- [ ] ")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <CheckSquare className="size-4" />
            </button>
            <button
              type="button"
              title="인용구"
              onClick={() => insertLinePrefix("> ")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Quote className="size-4" />
            </button>

            <span className="mx-1 h-4 w-px bg-[#E2E2DA]" />

            <button
              type="button"
              title="토글"
              onClick={() =>
                insertSnippet("\n:::toggle 제목\n", "\n:::\n", "접어둘 내용")
              }
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              title="표"
              onClick={() =>
                insertSnippet(
                  "\n| 항목 | 내용 | 비고 |\n| --- | --- | --- |\n| ",
                  " |  |  |\n",
                  "예시"
                )
              }
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Table2 className="size-4" />
            </button>
            <button
              type="button"
              title="구분선"
              onClick={() => insertSnippet("\n---\n")}
              className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
            >
              <Minus className="size-4" />
            </button>

            <span className="mx-1 h-4 w-px bg-[#E2E2DA]" />

            <button
              type="button"
              disabled={isUploadingPhoto}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-[#148466] hover:bg-[#EDFAF4] transition cursor-pointer disabled:opacity-50"
            >
              {isUploadingPhoto ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
              <span>사진</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoUpload}
            />
          </div>

          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={"# 여행 기록\n\n## Day 1\n- 마크다운으로 자유롭게 기록하고, 상단 '미리보기'로 바로 확인할 수 있어요.\n- '일정 불러오기'에서 원하는 일차와 장소 메모만 선택해 가져올 수도 있습니다."}
            className="min-h-[540px] w-full resize-y bg-white px-7 py-6 font-mono text-[14px] leading-7.5 text-[#18181B] placeholder:text-[#A1A1AA] focus:outline-none"
          />
        </section>
      )}

      {/* 일정 불러오기 모달 — 일차 그리드 선택만 단정하게 (파스텔 제이드-스카이 톤) */}
      {isImportModalOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[2px]"
          onClick={() => setIsImportModalOpen(false)}
        >
          <div
            className="w-full max-w-md overflow-hidden rounded-3xl border border-[#DCECE9] bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* 헤더 */}
            <div className="flex items-center justify-between px-6 pt-5 pb-3">
              <h3 className="text-base font-black tracking-tight text-[#18181B]">
                일정 불러오기
              </h3>
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="flex size-8 items-center justify-center rounded-xl text-[#8A8A93] hover:bg-[#F2F7F6] hover:text-[#18181B] transition cursor-pointer"
                aria-label="닫기"
              >
                <X className="size-4" />
              </button>
            </div>

            {/* 일차 선택 그리드 */}
            <div className="px-6 py-3 space-y-4">
              {days.length > 0 ? (
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#6B7280]">
                      가져올 일차
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedDays(
                          selectedDays.length === days.length
                            ? []
                            : days.map((d) => d.dayNumber)
                        )
                      }
                      className="text-xs font-bold text-[#2B8A80] hover:text-[#1E6E66] transition cursor-pointer"
                    >
                      {selectedDays.length === days.length ? "전체 해제" : "전체 선택"}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {days.map((day) => {
                      const active = selectedDays.includes(day.dayNumber)
                      const shortDate = day.date ? day.date.slice(5).replace("-", ".") : ""
                      return (
                        <button
                          key={day.dayNumber}
                          type="button"
                          onClick={() => toggleDaySelection(day.dayNumber)}
                          className={`relative flex flex-col items-start rounded-2xl border px-3.5 py-3 text-left transition cursor-pointer ${
                            active
                              ? "border-[#8BD0C5] bg-[#EAF6F5] text-[#175952] shadow-2xs"
                              : "border-[#EAECEB] bg-[#F8FAFA] text-[#71717A] hover:border-[#CDE5E1] hover:bg-[#F2F9F8]"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between">
                            <span className="text-sm font-extrabold">
                              Day {day.dayNumber}
                            </span>
                            <span
                              className={`flex size-4 items-center justify-center rounded-full transition ${
                                active
                                  ? "bg-[#3FA396] text-white"
                                  : "border border-[#D4DCD9] bg-white"
                              }`}
                            >
                              {active && <Check className="size-2.5 stroke-[3]" />}
                            </span>
                          </div>
                          <span className="mt-1 text-[11px] font-medium opacity-75">
                            {shortDate ? `${shortDate} · ` : ""}장소 {day.places.length}곳
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <p className="py-6 text-center text-xs text-[#8A8A93]">
                  등록된 일정이 없습니다.
                </p>
              )}

              {/* 기존 내용이 있을 때만 삽입 방식 선택 */}
              {draft.trim() && (
                <div className="flex items-center justify-between rounded-2xl bg-[#F4F8F7] px-3.5 py-2">
                  <span className="text-xs font-bold text-[#52605E]">삽입 방식</span>
                  <div className="inline-flex rounded-xl bg-[#E3EEEC] p-0.5">
                    <button
                      type="button"
                      onClick={() => setInsertMode("append")}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        insertMode === "append"
                          ? "bg-white text-[#175952] shadow-2xs"
                          : "text-[#6B7E7B]"
                      }`}
                    >
                      아래에 추가
                    </button>
                    <button
                      type="button"
                      onClick={() => setInsertMode("replace")}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        insertMode === "replace"
                          ? "bg-white text-[#175952] shadow-2xs"
                          : "text-[#6B7E7B]"
                      }`}
                    >
                      덮어쓰기
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* 푸터 */}
            <div className="mt-2 flex items-center justify-end gap-2 px-6 py-4">
              <button
                type="button"
                onClick={() => setIsImportModalOpen(false)}
                className="rounded-xl px-3.5 py-2 text-xs font-bold text-[#71717A] hover:bg-[#F3F6F5] transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                disabled={selectedDays.length === 0}
                onClick={handleConfirmImport}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#349C8F] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#298579] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>
                  {selectedDays.length > 0
                    ? `${selectedDays.length}개 일차 불러오기`
                    : "일차 선택"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 이미지 확대 라이트박스 */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute right-5 top-5 flex size-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition cursor-pointer"
            aria-label="닫기"
          >
            <X className="size-5" />
          </button>
          <img
            src={lightboxImage.src}
            alt={lightboxImage.alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  )
}
