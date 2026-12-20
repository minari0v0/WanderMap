"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  Link2,
  List,
  Loader2,
  Minus,
  Plus,
  Quote,
  Table2,
  Trash2,
  X,
} from "lucide-react"
import { uploadImageToCloudinary } from "@/lib/cloudinary"
import { showToast } from "@/components/ui/system-alert"
import {
  CodeFenceBlock,
  normalizeCodeLanguage,
} from "@/components/ui/code-fence-block"

export type LineBlockType =
  | "paragraph"
  | "h1"
  | "h2"
  | "h3"
  | "h4"
  | "quote"
  | "toggle"
  | "todo"
  | "bullet"
  | "divider"
  | "image"
  | "table"
  | "code"

export interface LiveLineBlock {
  id: string
  type: LineBlockType
  text: string
  checked?: boolean
  toggleOpen?: boolean
  toggleBody?: string
  imageAlt?: string
  imageUrl?: string
  tableRows?: string[][]
  codeLanguage?: string
}

export interface LiveMarkdownHeading {
  id: string
  level: 1 | 2 | 3
  text: string
}

function makeBlockId(): string {
  return `blk_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function cloneLiveBlocks(blocks: LiveLineBlock[]): LiveLineBlock[] {
  return blocks.map((b) => ({
    ...b,
    tableRows: b.tableRows ? b.tableRows.map((row) => [...row]) : undefined,
  }))
}

function isMarkdownTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim()
  if (!trimmed.includes("|")) return false
  const stripped = trimmed.replace(/^\|/, "").replace(/\|$/, "")
  return stripped.split("|").every((cell) => /^:?-{3,}:?$/.test(cell.trim()))
}

function parseTableRowCells(line: string): string[] {
  const trimmed = line.trim()
  const withoutStart = trimmed.startsWith("|") ? trimmed.slice(1) : trimmed
  const withoutEnd = withoutStart.endsWith("|")
    ? withoutStart.slice(0, -1)
    : withoutStart
  return withoutEnd.split("|").map((cell) => cell.trim())
}

function normalizeTableRows(rows: string[][]): string[][] {
  const safeRows = rows.length > 0 ? rows : [["", ""]]
  const colCount = Math.max(1, ...safeRows.map((r) => r.length))
  return safeRows.map((r) => {
    if (r.length === colCount) return [...r]
    const padded = [...r]
    while (padded.length < colCount) padded.push("")
    return padded.slice(0, colCount)
  })
}

/**
 * 블록 맨 앞에서 Backspace를 눌렀을 때 일반 텍스트로 되돌릴 원문 접두사(뒤 공백 제외).
 * 예: H2에서 Backspace → "##"가 그대로 보여짐
 */
export function getBlockRevertPrefix(type: LineBlockType): string | null {
  switch (type) {
    case "h1":
      return "#"
    case "h2":
      return "##"
    case "h3":
      return "###"
    case "h4":
      return "####"
    case "quote":
      return ">"
    case "toggle":
      return ">>"
    case "todo":
      return "- [ ]"
    case "bullet":
      return "-"
    default:
      return null
  }
}

export function parseRawLineToLiveBlock(rawLine: string): LiveLineBlock {
  const trimmedStart = rawLine.replace(/^\s+/, "")

  if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmedStart)) {
    return { id: makeBlockId(), type: "divider", text: "" }
  }

  const imgMatch = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmedStart)
  if (imgMatch) {
    return {
      id: makeBlockId(),
      type: "image",
      text: "",
      imageAlt: imgMatch[1] || "사진",
      imageUrl: imgMatch[2],
    }
  }

  if (/^####\s+/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "h4",
      text: trimmedStart.replace(/^####\s+/, ""),
    }
  }
  if (/^###\s+/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "h3",
      text: trimmedStart.replace(/^###\s+/, ""),
    }
  }
  if (/^##\s+/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "h2",
      text: trimmedStart.replace(/^##\s+/, ""),
    }
  }
  if (/^#\s+/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "h1",
      text: trimmedStart.replace(/^#\s+/, ""),
    }
  }
  if (/^(?:>>|▶)(?:\s|$)/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "toggle",
      text: trimmedStart.replace(/^(?:>>|▶)\s*/, ""),
      toggleOpen: true,
      toggleBody: "",
    }
  }
  if (/^>\s+/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "quote",
      text: trimmedStart.replace(/^>\s+/, ""),
    }
  }
  const todoMatch = trimmedStart.match(/^(?:-\s*)?\[([ xX]?)\](?:\s(.*)|$)$/)
  if (todoMatch) {
    return {
      id: makeBlockId(),
      type: "todo",
      text: todoMatch[2] ?? "",
      checked: todoMatch[1].toLowerCase() === "x",
    }
  }
  if (/^[-*•]\s+/.test(trimmedStart)) {
    return {
      id: makeBlockId(),
      type: "bullet",
      text: trimmedStart.replace(/^[-*•]\s+/, ""),
    }
  }

  return {
    id: makeBlockId(),
    type: "paragraph",
    text: rawLine,
  }
}

export function markdownToLiveBlocks(md: string): LiveLineBlock[] {
  if (!md || !md.trim()) {
    return [{ id: makeBlockId(), type: "paragraph", text: "" }]
  }
  const rawLines = md.split(/\r?\n/)
  const result: LiveLineBlock[] = []
  let i = 0

  while (i < rawLines.length) {
    const trimmed = rawLines[i].trim()
    const nextTrimmed = rawLines[i + 1]?.trim() ?? ""

    // 펜스 코드 블록 (```lang ... ```)
    const fenceStart = /^```([a-zA-Z0-9_-]*)\s*$/.exec(trimmed)
    if (fenceStart) {
      const lang = normalizeCodeLanguage(fenceStart[1])
      const codeLines: string[] = []
      i++
      while (i < rawLines.length && !/^```\s*$/.test(rawLines[i].trim())) {
        codeLines.push(rawLines[i])
        i++
      }
      if (i < rawLines.length && /^```\s*$/.test(rawLines[i].trim())) {
        i++
      }
      result.push({
        id: makeBlockId(),
        type: "code",
        text: codeLines.join("\n"),
        codeLanguage: lang,
      })
      continue
    }

    // :::toggle 제목 ... ::: 호환 파싱
    if (trimmed.startsWith(":::toggle")) {
      const title = trimmed.replace(/^:::toggle\s*/, "").trim()
      const bodyLines: string[] = []
      i++
      while (i < rawLines.length && rawLines[i].trim() !== ":::") {
        bodyLines.push(rawLines[i])
        i++
      }
      if (i < rawLines.length && rawLines[i].trim() === ":::") {
        i++
      }
      result.push({
        id: makeBlockId(),
        type: "toggle",
        text: title,
        toggleOpen: true,
        toggleBody: bodyLines.join("\n"),
      })
      continue
    }

    // 마크다운 표
    const looksLikeTableStart =
      trimmed.startsWith("|") &&
      (trimmed.endsWith("|") || nextTrimmed.startsWith("|"))

    if (looksLikeTableStart) {
      const tableLines: string[] = []
      while (i < rawLines.length && rawLines[i].trim().startsWith("|")) {
        tableLines.push(rawLines[i].trim())
        i++
      }
      const dataRows = tableLines
        .filter((l) => !isMarkdownTableSeparatorLine(l))
        .map((l) => parseTableRowCells(l))

      if (dataRows.length > 0) {
        result.push({
          id: makeBlockId(),
          type: "table",
          text: "",
          tableRows: normalizeTableRows(dataRows),
        })
      } else {
        for (const tl of tableLines) {
          result.push(parseRawLineToLiveBlock(tl))
        }
      }
      continue
    }

    // ▶ / >> 토글 + 들여쓰기 본문
    const trimmedStart = rawLines[i].replace(/^\s+/, "")
    const toggleMatch = trimmedStart.match(/^(?:>>|▶)(?:\s(.*)|$)$/)
    if (toggleMatch) {
      i++
      const bodyLines: string[] = []
      while (
        i < rawLines.length &&
        (rawLines[i].startsWith("  ") || rawLines[i].startsWith("\t"))
      ) {
        bodyLines.push(
          rawLines[i].startsWith("\t")
            ? rawLines[i].slice(1)
            : rawLines[i].slice(2)
        )
        i++
      }
      result.push({
        id: makeBlockId(),
        type: "toggle",
        text: toggleMatch[1] ?? "",
        toggleOpen: true,
        toggleBody: bodyLines.join("\n"),
      })
      continue
    }

    result.push(parseRawLineToLiveBlock(rawLines[i]))
    i++
  }

  return result.length > 0
    ? result
    : [{ id: makeBlockId(), type: "paragraph", text: "" }]
}

export function liveBlocksToMarkdown(blocks: LiveLineBlock[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case "h1":
          return `# ${b.text}`
        case "h2":
          return `## ${b.text}`
        case "h3":
          return `### ${b.text}`
        case "h4":
          return `#### ${b.text}`
        case "quote":
          return `> ${b.text}`
        case "toggle": {
          const header = `▶ ${b.text}`
          if (b.toggleBody && b.toggleBody.length > 0) {
            const indentedBody = b.toggleBody
              .split("\n")
              .map((line) => `  ${line}`)
              .join("\n")
            return `${header}\n${indentedBody}`
          }
          return header
        }
        case "todo":
          return `- [${b.checked ? "x" : " "}] ${b.text}`
        case "bullet":
          return `- ${b.text}`
        case "divider":
          return "---"
        case "image":
          return `![${b.imageAlt || "사진"}](${b.imageUrl || ""})`
        case "code": {
          const lang =
            b.codeLanguage && b.codeLanguage !== "plain" ? b.codeLanguage : ""
          return `\`\`\`${lang}\n${b.text}\n\`\`\``
        }
        case "table": {
          const normalizedRows = normalizeTableRows(
            b.tableRows && b.tableRows.length > 0
              ? b.tableRows
              : [
                  ["항목", "내용", "비고"],
                  ["", "", ""],
                ]
          )
          const mdLines: string[] = []
          normalizedRows.forEach((row, rIdx) => {
            const cells = row.map(
              (c) => (c || "").replace(/\|/g, "/").trim() || " "
            )
            mdLines.push(`| ${cells.join(" | ")} |`)
            if (rIdx === 0) {
              mdLines.push(`| ${cells.map(() => "---").join(" | ")} |`)
            }
          })
          return mdLines.join("\n")
        }
        case "paragraph":
        default:
          return b.text
      }
    })
    .join("\n")
}

export function detectLiveMarkdownShortcut(inputVal: string): {
  matched: boolean
  type?: LineBlockType
  restText?: string
  checked?: boolean
  codeLanguage?: string
} {
  const codeFenceMatch = /^```([a-zA-Z0-9_-]*)\s$/.exec(inputVal)
  if (codeFenceMatch) {
    return {
      matched: true,
      type: "code",
      restText: "",
      codeLanguage: normalizeCodeLanguage(codeFenceMatch[1]),
    }
  }
  if (/^---\s$/.test(inputVal)) {
    return { matched: true, type: "divider", restText: "" }
  }
  if (/^(?:>>|▶)\s/.test(inputVal)) {
    return {
      matched: true,
      type: "toggle",
      restText: inputVal.replace(/^(?:>>|▶)\s/, ""),
    }
  }
  if (/^>\s/.test(inputVal)) {
    return {
      matched: true,
      type: "quote",
      restText: inputVal.replace(/^>\s/, ""),
    }
  }
  if (/^####\s/.test(inputVal)) {
    return {
      matched: true,
      type: "h4",
      restText: inputVal.replace(/^####\s/, ""),
    }
  }
  if (/^###\s/.test(inputVal)) {
    return {
      matched: true,
      type: "h3",
      restText: inputVal.replace(/^###\s/, ""),
    }
  }
  if (/^##\s/.test(inputVal)) {
    return {
      matched: true,
      type: "h2",
      restText: inputVal.replace(/^##\s/, ""),
    }
  }
  if (/^#\s/.test(inputVal)) {
    return {
      matched: true,
      type: "h1",
      restText: inputVal.replace(/^#\s/, ""),
    }
  }
  const todoMatch = inputVal.match(/^(?:-\s*)?\[([ xX]?)\]\s(.*)$/)
  if (todoMatch) {
    return {
      matched: true,
      type: "todo",
      checked: todoMatch[1].toLowerCase() === "x",
      restText: todoMatch[2] || "",
    }
  }
  if (/^[-*]\s/.test(inputVal)) {
    return {
      matched: true,
      type: "bullet",
      restText: inputVal.replace(/^[-*]\s/, ""),
    }
  }
  return { matched: false }
}

export function extractLiveHeadings(blocks: LiveLineBlock[]): LiveMarkdownHeading[] {
  const result: LiveMarkdownHeading[] = []
  let idx = 0
  for (const b of blocks) {
    if (b.type === "h1" || b.type === "h2" || b.type === "h3") {
      const level = b.type === "h1" ? 1 : b.type === "h2" ? 2 : 3
      const text = b.text.replace(/[*_`~]/g, "").trim()
      if (text) {
        result.push({ id: `diary-heading-${idx}`, level, text })
      }
      idx += 1
    }
  }
  return result
}

function formatBareUrlLabel(url: string): string {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.replace(/^www\./, "")
    const path = parsed.pathname === "/" ? "" : parsed.pathname
    const combined = `${host}${path}`
    return combined.length > 36 ? `${combined.slice(0, 34)}…` : combined
  } catch {
    return url.length > 36 ? `${url.slice(0, 34)}…` : url
  }
}

function renderInlineMarkdown(text: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = []
  const pattern =
    /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>()]+))/g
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
        <strong key={key++} className="font-extrabold text-[#18181B]">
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
          className="rounded-md bg-[#EBF5F3] px-1.5 py-0.5 font-mono text-[0.94em] font-semibold text-[#164E47] ring-1 ring-[#CDE5E0]/70"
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
          onClick={(e) => e.stopPropagation()}
          className="font-semibold text-[#2B7A70] underline decoration-[#4CA69A]/50 underline-offset-2 hover:decoration-[#2B7A70]"
        >
          {match[2]}
        </a>
      )
    } else if (match[4]) {
      nodes.push(
        <a
          key={key++}
          href={match[4]}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          title={match[4]}
          className="font-semibold text-[#2B7A70] underline decoration-[#4CA69A]/50 underline-offset-2 hover:decoration-[#2B7A70]"
        >
          {formatBareUrlLabel(match[4])}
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

function hasInlineSyntax(text: string): boolean {
  return /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_|\[[^\]]+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>()]+)/.test(
    text
  )
}

function renderTypingInlineCodeOverlay(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = []
  const regex = /(`[^`\n]+`)/g
  let last = 0
  let match: RegExpExecArray | null
  let k = 0
  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index))
    }
    const token = match[0]
    parts.push(
      <span key={k++} className="rounded bg-[#EBF5F3] text-[#1D4B45]">
        <span className="text-[#4CA69A]/45">`</span>
        {token.slice(1, -1)}
        <span className="text-[#4CA69A]/45">`</span>
      </span>
    )
    last = match.index + token.length
  }
  if (last < text.length) {
    parts.push(text.slice(last))
  }
  // 마지막이 개행이면 오버레이 높이 동기화를 위해 빈 공백 추가
  if (text.endsWith("\n")) {
    parts.push("\u200B")
  }
  return parts
}

function AutoResizeTextarea({
  value,
  isFocused,
  readOnly,
  onChange,
  onKeyDown,
  onPaste,
  onFocus,
  onBlur,
  placeholder,
  className,
  inputRef,
}: {
  value: string
  isFocused?: boolean
  readOnly?: boolean
  onChange: (val: string) => void
  onKeyDown: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  onPaste?: (e: React.ClipboardEvent<HTMLTextAreaElement>) => void
  onFocus?: () => void
  onBlur?: () => void
  placeholder?: string
  className?: string
  inputRef?: (el: HTMLTextAreaElement | null) => void
}) {
  const localRef = useRef<HTMLTextAreaElement | null>(null)
  const showRendered = !isFocused && hasInlineSyntax(value)
  const hasLiveInlineCode = Boolean(isFocused && /`[^`\n]+`/.test(value))

  useEffect(() => {
    const el = localRef.current
    if (!el || showRendered) return
    el.style.height = "auto"
    el.style.height = `${el.scrollHeight}px`
  }, [value, showRendered])

  if (showRendered) {
    return (
      <div
        role="textbox"
        tabIndex={readOnly ? -1 : 0}
        onClick={() => {
          if (readOnly) return
          onFocus?.()
          requestAnimationFrame(() => {
            const el = localRef.current
            if (el) {
              el.focus()
              const len = el.value.length
              el.setSelectionRange(len, len)
            }
          })
        }}
        onFocus={() => {
          if (readOnly) return
          onFocus?.()
          requestAnimationFrame(() => localRef.current?.focus())
        }}
        className={`w-full whitespace-pre-wrap break-words cursor-text ${className || ""}`}
      >
        {renderInlineMarkdown(value)}
      </div>
    )
  }

  return (
    <div className="relative w-full">
      {hasLiveInlineCode && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 whitespace-pre-wrap break-words ${className || ""}`}
        >
          {renderTypingInlineCodeOverlay(value)}
        </div>
      )}
      <textarea
        ref={(el) => {
          localRef.current = el
          inputRef?.(el)
        }}
        rows={1}
        readOnly={readOnly}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onFocus={onFocus}
        onBlur={onBlur}
        placeholder={placeholder}
        className={`relative block w-full resize-none overflow-hidden bg-transparent outline-none ${className || ""} ${
          hasLiveInlineCode ? "!text-transparent caret-[#18181B]" : ""
        }`}
      />
    </div>
  )
}

export interface LiveMarkdownEditorProps {
  value: string
  /** 외부에서 문서를 강제 교체할 때만(초안 복원, 일정 불러오기, 충돌 최신화) 증가시킨다 */
  externalSyncKey?: number
  onChange: (nextMarkdown: string) => void
  onHeadingsChange?: (headings: LiveMarkdownHeading[]) => void
  onSaveShortcut?: () => void
  placeholder?: string
  minHeightClass?: string
  readOnly?: boolean
}

export function LiveMarkdownEditor({
  value,
  externalSyncKey = 0,
  onChange,
  onHeadingsChange,
  onSaveShortcut,
  placeholder = "'## '으로 제목, '- '로 목록, '- [ ] '로 체크리스트를 바로 입력해 보세요",
  minHeightClass = "min-h-[500px]",
  readOnly = false,
}: LiveMarkdownEditorProps) {
  const [blocks, setBlocks] = useState<LiveLineBlock[]>(() =>
    markdownToLiveBlocks(value)
  )
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null)
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false)
  const [isLinkPopoverOpen, setIsLinkPopoverOpen] = useState(false)
  const [linkLabel, setLinkLabel] = useState("")
  const [linkUrl, setLinkUrl] = useState("")
  const [lightboxImage, setLightboxImage] = useState<{
    src: string
    alt: string
  } | null>(null)

  const inputRefs = useRef<Record<string, HTMLTextAreaElement | null>>({})
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const historyRef = useRef<LiveLineBlock[][]>([])
  const redoRef = useRef<LiveLineBlock[][]>([])
  const lastSyncKeyRef = useRef(externalSyncKey)

  // 외부 강제 동기화 시에만 블록 재파싱 (자동 저장 응답 시에는 절대 덮어쓰지 않음)
  useEffect(() => {
    if (externalSyncKey !== lastSyncKeyRef.current) {
      lastSyncKeyRef.current = externalSyncKey
      const next = markdownToLiveBlocks(value)
      historyRef.current = []
      redoRef.current = []
      setBlocks(next)
    }
  }, [externalSyncKey, value])

  useEffect(() => {
    onHeadingsChange?.(extractLiveHeadings(blocks))
  }, [blocks, onHeadingsChange])

  const commitBlocks = useCallback(
    (
      nextBlocks: LiveLineBlock[],
      options?: { recordHistory?: boolean; focusId?: string; cursorPos?: number }
    ) => {
      const safeBlocks =
        nextBlocks.length > 0
          ? nextBlocks
          : [{ id: makeBlockId(), type: "paragraph" as const, text: "" }]

      if (options?.recordHistory !== false) {
        historyRef.current = [
          ...historyRef.current.slice(-49),
          cloneLiveBlocks(blocks),
        ]
        redoRef.current = []
      }

      setBlocks(safeBlocks)
      onChange(liveBlocksToMarkdown(safeBlocks))

      if (options?.focusId) {
        const targetId = options.focusId
        const cursorPos = options.cursorPos
        requestAnimationFrame(() => {
          const el = inputRefs.current[targetId]
          if (el) {
            el.focus()
            if (typeof cursorPos === "number") {
              el.setSelectionRange(cursorPos, cursorPos)
            } else {
              const len = el.value.length
              el.setSelectionRange(len, len)
            }
          }
        })
      }
    },
    [blocks, onChange]
  )

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.pop()
    if (!prev) return
    redoRef.current.push(cloneLiveBlocks(blocks))
    setBlocks(prev)
    onChange(liveBlocksToMarkdown(prev))
  }, [blocks, onChange])

  const handleRedo = useCallback(() => {
    const next = redoRef.current.pop()
    if (!next) return
    historyRef.current.push(cloneLiveBlocks(blocks))
    setBlocks(next)
    onChange(liveBlocksToMarkdown(next))
  }, [blocks, onChange])

  function focusNeighbor(fromIdx: number, direction: -1 | 1) {
    let idx = fromIdx + direction
    while (idx >= 0 && idx < blocks.length) {
      const candidate = blocks[idx]
      if (
        candidate.type !== "divider" &&
        candidate.type !== "image" &&
        candidate.type !== "table"
      ) {
        const el = inputRefs.current[candidate.id]
        if (el) {
          el.focus()
          const len = el.value.length
          el.setSelectionRange(len, len)
        }
        return
      }
      idx += direction
    }
  }

  function handleBlockTextChange(idx: number, nextVal: string) {
    const current = blocks[idx]
    if (!current) return

    if (current.type === "paragraph") {
      const shortcut = detectLiveMarkdownShortcut(nextVal)
      if (shortcut.matched && shortcut.type) {
        if (shortcut.type === "divider") {
          const nextPara: LiveLineBlock = {
            id: makeBlockId(),
            type: "paragraph",
            text: "",
          }
          const updated = [...blocks]
          updated.splice(
            idx,
            1,
            { id: current.id, type: "divider", text: "" },
            nextPara
          )
          commitBlocks(updated, { focusId: nextPara.id, cursorPos: 0 })
          return
        }
        if (shortcut.type === "code") {
          const updated = blocks.map((b, i) =>
            i === idx
              ? {
                  id: b.id,
                  type: "code" as const,
                  text: "",
                  codeLanguage: shortcut.codeLanguage || "plain",
                }
              : b
          )
          if (idx === updated.length - 1) {
            updated.push({ id: makeBlockId(), type: "paragraph", text: "" })
          }
          commitBlocks(updated, { focusId: current.id, cursorPos: 0 })
          return
        }
        const updated = blocks.map((b, i) =>
          i === idx
            ? {
                ...b,
                type: shortcut.type!,
                text: shortcut.restText ?? "",
                checked: shortcut.checked,
                toggleOpen: shortcut.type === "toggle" ? true : b.toggleOpen,
                toggleBody: shortcut.type === "toggle" ? "" : b.toggleBody,
              }
            : b
        )
        commitBlocks(updated, {
          focusId: current.id,
          cursorPos: (shortcut.restText ?? "").length,
        })
        return
      }
    }

    const updated = blocks.map((b, i) =>
      i === idx ? { ...b, text: nextVal } : b
    )
    commitBlocks(updated, { recordHistory: false })
  }

  function handleBlockKeyDown(
    idx: number,
    e: React.KeyboardEvent<HTMLTextAreaElement>
  ) {
    const current = blocks[idx]
    if (!current) return

    // Ctrl+S / Cmd+S 즉시 저장
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault()
      onSaveShortcut?.()
      return
    }

    // Ctrl+Z / Cmd+Z (Shift 포함 시 Redo)
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault()
      if (e.shiftKey) {
        handleRedo()
      } else {
        handleUndo()
      }
      return
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
      e.preventDefault()
      handleRedo()
      return
    }

    const target = e.currentTarget
    const selStart = target.selectionStart
    const selEnd = target.selectionEnd

    // Backspace 맨 앞: 서식 블록 → 원문 기호(##, >, - 등) 복원 / 일반 문단 → 이전 줄과 병합
    if (e.key === "Backspace" && selStart === 0 && selEnd === 0) {
      const revertPrefix = getBlockRevertPrefix(current.type)
      if (revertPrefix !== null) {
        e.preventDefault()
        const restoredText = `${revertPrefix}${current.text}`
        const updated = blocks.map((b, i) =>
          i === idx
            ? {
                id: b.id,
                type: "paragraph" as const,
                text: restoredText,
              }
            : b
        )
        commitBlocks(updated, {
          focusId: current.id,
          cursorPos: revertPrefix.length,
        })
        return
      }

      if (idx > 0) {
        e.preventDefault()
        const prev = blocks[idx - 1]
        if (
          prev.type === "divider" ||
          prev.type === "image" ||
          prev.type === "table" ||
          prev.type === "code"
        ) {
          const updated = blocks.filter((_, i) => i !== idx - 1)
          commitBlocks(updated, { focusId: current.id, cursorPos: 0 })
          return
        }
        const mergeCursor = prev.text.length
        const updated = [...blocks]
        updated[idx - 1] = { ...prev, text: prev.text + current.text }
        updated.splice(idx, 1)
        commitBlocks(updated, { focusId: prev.id, cursorPos: mergeCursor })
        return
      }
    }

    // Enter: ```lang 엔터 시 즉시 코드 블록 전환, 빈 서식 블록이면 일반 문단으로 초기화
    if (e.key === "Enter" && !e.shiftKey) {
      if (e.nativeEvent.isComposing) return
      e.preventDefault()

      if (current.type === "paragraph") {
        const fenceEnter = /^```([a-zA-Z0-9_-]*)\s*$/.exec(current.text.trim())
        if (fenceEnter) {
          const updated = blocks.map((b, i) =>
            i === idx
              ? {
                  id: b.id,
                  type: "code" as const,
                  text: "",
                  codeLanguage: normalizeCodeLanguage(fenceEnter[1]),
                }
              : b
          )
          if (idx === updated.length - 1) {
            updated.push({ id: makeBlockId(), type: "paragraph", text: "" })
          }
          commitBlocks(updated, { focusId: current.id, cursorPos: 0 })
          return
        }
      }

      if (current.type !== "paragraph" && current.text.trim() === "") {
        const updated = blocks.map((b, i) =>
          i === idx
            ? { id: b.id, type: "paragraph" as const, text: "" }
            : b
        )
        commitBlocks(updated, { focusId: current.id, cursorPos: 0 })
        return
      }

      const before = current.text.slice(0, selStart)
      const after = current.text.slice(selEnd)
      const nextType: LineBlockType =
        current.type === "bullet" || current.type === "todo"
          ? current.type
          : "paragraph"
      const nextBlock: LiveLineBlock = {
        id: makeBlockId(),
        type: nextType,
        text: after,
        checked: nextType === "todo" ? false : undefined,
      }
      const updated = [...blocks]
      updated[idx] = { ...current, text: before }
      updated.splice(idx + 1, 0, nextBlock)
      commitBlocks(updated, { focusId: nextBlock.id, cursorPos: 0 })
      return
    }

    if (e.key === "ArrowUp" && selStart === 0 && selEnd === 0) {
      e.preventDefault()
      focusNeighbor(idx, -1)
    } else if (
      e.key === "ArrowDown" &&
      selStart === target.value.length &&
      selEnd === target.value.length
    ) {
      e.preventDefault()
      focusNeighbor(idx, 1)
    }
  }

  function handlePaste(
    idx: number,
    e: React.ClipboardEvent<HTMLTextAreaElement>
  ) {
    const pasted = e.clipboardData.getData("text/plain")
    if (!pasted || !pasted.includes("\n")) return
    e.preventDefault()

    const current = blocks[idx]
    const target = e.currentTarget
    const before = current.text.slice(0, target.selectionStart)
    const after = current.text.slice(target.selectionEnd)

    const parsed = markdownToLiveBlocks(pasted)
    if (parsed.length === 0) return

    const updated = [...blocks]
    if (before.trim() === "" && after.trim() === "") {
      updated.splice(idx, 1, ...parsed)
    } else {
      updated[idx] = { ...current, text: before }
      const tailBlocks: LiveLineBlock[] = after
        ? [{ id: makeBlockId(), type: "paragraph", text: after }]
        : []
      updated.splice(idx + 1, 0, ...parsed, ...tailBlocks)
    }
    const lastInserted = parsed[parsed.length - 1]
    commitBlocks(updated, { focusId: lastInserted.id })
  }

  function applyToolbarBlock(type: LineBlockType) {
    const activeIdx = focusedBlockId
      ? blocks.findIndex((b) => b.id === focusedBlockId)
      : blocks.length - 1
    const idx = activeIdx >= 0 ? activeIdx : blocks.length - 1
    const current = blocks[idx]

    if (type === "code") {
      const codeBlock: LiveLineBlock = {
        id: makeBlockId(),
        type: "code",
        text: "",
        codeLanguage: "plain",
      }
      const afterPara: LiveLineBlock = {
        id: makeBlockId(),
        type: "paragraph",
        text: "",
      }
      const updated = [...blocks]
      updated.splice(idx + 1, 0, codeBlock, afterPara)
      commitBlocks(updated, { focusId: codeBlock.id, cursorPos: 0 })
      return
    }

    if (type === "table") {
      const tableBlock: LiveLineBlock = {
        id: makeBlockId(),
        type: "table",
        text: "",
        tableRows: [
          ["항목", "내용", "비고"],
          ["", "", ""],
        ],
      }
      const afterPara: LiveLineBlock = {
        id: makeBlockId(),
        type: "paragraph",
        text: "",
      }
      const updated = [...blocks]
      updated.splice(idx + 1, 0, tableBlock, afterPara)
      commitBlocks(updated)
      return
    }

    if (type === "divider") {
      const divBlock: LiveLineBlock = {
        id: makeBlockId(),
        type: "divider",
        text: "",
      }
      const afterPara: LiveLineBlock = {
        id: makeBlockId(),
        type: "paragraph",
        text: "",
      }
      const updated = [...blocks]
      updated.splice(idx + 1, 0, divBlock, afterPara)
      commitBlocks(updated, { focusId: afterPara.id, cursorPos: 0 })
      return
    }

    if (
      current &&
      current.type !== "divider" &&
      current.type !== "image" &&
      current.type !== "table"
    ) {
      const nextType = current.type === type ? "paragraph" : type
      const updated = blocks.map((b, i) =>
        i === idx
          ? {
              ...b,
              type: nextType,
              checked: nextType === "todo" ? false : b.checked,
              toggleOpen: nextType === "toggle" ? true : b.toggleOpen,
              toggleBody: nextType === "toggle" ? b.toggleBody ?? "" : b.toggleBody,
            }
          : b
      )
      commitBlocks(updated, { focusId: current.id })
    } else {
      const newBlock: LiveLineBlock = {
        id: makeBlockId(),
        type,
        text: "",
        checked: type === "todo" ? false : undefined,
        toggleOpen: type === "toggle" ? true : undefined,
        toggleBody: type === "toggle" ? "" : undefined,
      }
      const updated = [...blocks]
      updated.splice(idx + 1, 0, newBlock)
      commitBlocks(updated, { focusId: newBlock.id, cursorPos: 0 })
    }
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    setIsUploadingPhoto(true)
    try {
      const url = await uploadImageToCloudinary(file)
      const label = file.name.replace(/\.[^.]+$/, "").slice(0, 30) || "사진"
      const activeIdx = focusedBlockId
        ? blocks.findIndex((b) => b.id === focusedBlockId)
        : blocks.length - 1
      const idx = activeIdx >= 0 ? activeIdx : blocks.length - 1
      const imgBlock: LiveLineBlock = {
        id: makeBlockId(),
        type: "image",
        text: "",
        imageAlt: label,
        imageUrl: url,
      }
      const afterPara: LiveLineBlock = {
        id: makeBlockId(),
        type: "paragraph",
        text: "",
      }
      const updated = [...blocks]
      updated.splice(idx + 1, 0, imgBlock, afterPara)
      commitBlocks(updated, { focusId: afterPara.id, cursorPos: 0 })
      showToast("사진이 본문에 삽입되었습니다.", "success")
    } catch {
      showToast("사진 업로드에 실패했습니다.", "error")
    } finally {
      setIsUploadingPhoto(false)
    }
  }

  function handleInsertLink(e: React.FormEvent) {
    e.preventDefault()
    const rawUrl = linkUrl.trim()
    if (!rawUrl) return
    const normalizedUrl = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`
    const label = linkLabel.trim()
    const token = label ? `[${label}](${normalizedUrl})` : normalizedUrl

    const activeIdx = focusedBlockId
      ? blocks.findIndex((b) => b.id === focusedBlockId)
      : blocks.length - 1
    const idx = activeIdx >= 0 ? activeIdx : blocks.length - 1
    const current = blocks[idx]

    if (
      current &&
      current.type !== "divider" &&
      current.type !== "image" &&
      current.type !== "table"
    ) {
      const separator = current.text && !current.text.endsWith(" ") ? " " : ""
      const updated = blocks.map((b, i) =>
        i === idx ? { ...b, text: `${b.text}${separator}${token}` } : b
      )
      commitBlocks(updated)
    } else {
      const newPara: LiveLineBlock = {
        id: makeBlockId(),
        type: "paragraph",
        text: token,
      }
      const updated = [...blocks]
      updated.splice(idx + 1, 0, newPara)
      commitBlocks(updated)
    }
    setLinkLabel("")
    setLinkUrl("")
    setIsLinkPopoverOpen(false)
    setFocusedBlockId(null)
  }

  let headingCounter = 0

  return (
    <div className="overflow-hidden rounded-3xl border border-[#E2E2DA] bg-white shadow-xs">
      {/* 미니멀 서식 툴바 */}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-1 border-b border-[#EFEFE9] bg-[#FAFAF8] px-4 py-2">
          <button
            type="button"
            title="제목 1 (# )"
            onClick={() => applyToolbarBlock("h1")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Heading1 className="size-4" />
          </button>
          <button
            type="button"
            title="제목 2 (## )"
            onClick={() => applyToolbarBlock("h2")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Heading2 className="size-4" />
          </button>
          <button
            type="button"
            title="제목 3 (### )"
            onClick={() => applyToolbarBlock("h3")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Heading3 className="size-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-[#E2E2DA]" />

          <button
            type="button"
            title="목록 (- )"
            onClick={() => applyToolbarBlock("bullet")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <List className="size-4" />
          </button>
          <button
            type="button"
            title="체크리스트 (- [ ] )"
            onClick={() => applyToolbarBlock("todo")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <CheckSquare className="size-4" />
          </button>
          <button
            type="button"
            title="인용구 (> )"
            onClick={() => applyToolbarBlock("quote")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Quote className="size-4" />
          </button>
          <button
            type="button"
            title="토글 (>> )"
            onClick={() => applyToolbarBlock("toggle")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <ChevronRight className="size-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-[#E2E2DA]" />

          <button
            type="button"
            title="코드 블록 (``` )"
            onClick={() => applyToolbarBlock("code")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Code2 className="size-4" />
          </button>
          <button
            type="button"
            title="표 삽입"
            onClick={() => applyToolbarBlock("table")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Table2 className="size-4" />
          </button>
          <button
            type="button"
            title="구분선 (--- )"
            onClick={() => applyToolbarBlock("divider")}
            className="rounded-lg p-1.5 text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
          >
            <Minus className="size-4" />
          </button>

          <span className="mx-1 h-4 w-px bg-[#E2E2DA]" />

          <button
            type="button"
            title="링크 삽입"
            onClick={() => setIsLinkPopoverOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold transition cursor-pointer ${
              isLinkPopoverOpen
                ? "bg-[#EBF5F3] text-[#1D4B45]"
                : "text-[#52525B] hover:bg-[#EFEFE9] hover:text-[#18181B]"
            }`}
          >
            <Link2 className="size-3.5" />
            <span>링크</span>
          </button>

          <button
            type="button"
            disabled={isUploadingPhoto}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-[#2B7A70] hover:bg-[#EBF5F3] transition cursor-pointer disabled:opacity-50"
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
      )}

      {/* 링크 간편 삽입 바 */}
      {!readOnly && isLinkPopoverOpen && (
        <form
          onSubmit={handleInsertLink}
          className="flex flex-wrap items-center gap-2 border-b border-[#EFEFE9] bg-[#F4FAF8] px-4 py-2.5"
        >
          <input
            type="text"
            value={linkLabel}
            onChange={(e) => setLinkLabel(e.target.value)}
            placeholder="표시할 이름 (선택)"
            className="w-40 rounded-xl border border-[#D4E6E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#18181B] placeholder:text-[#A1A1AA] outline-none focus:border-[#4CA69A]"
          />
          <input
            type="text"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            autoFocus
            className="min-w-[200px] flex-1 rounded-xl border border-[#D4E6E2] bg-white px-3 py-1.5 text-xs font-semibold text-[#18181B] placeholder:text-[#A1A1AA] outline-none focus:border-[#4CA69A]"
          />
          <button
            type="submit"
            disabled={!linkUrl.trim()}
            className="rounded-xl bg-[#349C8F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#298579] transition cursor-pointer disabled:opacity-40"
          >
            추가
          </button>
          <button
            type="button"
            onClick={() => setIsLinkPopoverOpen(false)}
            className="rounded-xl px-2 py-1.5 text-xs font-bold text-[#71717A] hover:bg-[#E6F0EE] transition cursor-pointer"
          >
            취소
          </button>
        </form>
      )}

      {/* 라이브 마크다운 본문 캔버스 */}
      <div
        className={`${minHeightClass} px-7 py-7 sm:px-10 sm:py-8 space-y-1.5`}
        onClick={(e) => {
          if (e.target === e.currentTarget && blocks.length > 0 && !readOnly) {
            const last = blocks[blocks.length - 1]
            if (
              last.type === "code" ||
              last.type === "table" ||
              last.type === "image" ||
              last.type === "divider"
            ) {
              const newPara: LiveLineBlock = {
                id: makeBlockId(),
                type: "paragraph",
                text: "",
              }
              commitBlocks([...blocks, newPara], {
                focusId: newPara.id,
                cursorPos: 0,
              })
            } else {
              const el = inputRefs.current[last.id]
              el?.focus()
            }
          }
        }}
      >
        {blocks.map((block, idx) => {
          const isHeading =
            block.type === "h1" || block.type === "h2" || block.type === "h3"
          const anchorId = isHeading
            ? `diary-heading-${headingCounter++}`
            : undefined

          if (block.type === "divider") {
            return (
              <div
                key={block.id}
                className="group relative my-4 flex items-center py-1"
              >
                <hr className="w-full border-t border-[#E6E6DF]" />
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      commitBlocks(blocks.filter((_, i) => i !== idx))
                    }
                    className="absolute right-0 rounded-lg bg-white p-1 text-[#A1A1AA] opacity-0 group-hover:opacity-100 hover:text-rose-500 transition cursor-pointer"
                    aria-label="구분선 삭제"
                  >
                    <X className="size-3.5" />
                  </button>
                )}
              </div>
            )
          }

          if (block.type === "image") {
            const imageUrl = (block.imageUrl || "").trim()
            const isSafeHttpsImage = /^https:\/\//i.test(imageUrl)

            return (
              <figure key={block.id} className="group relative my-4">
                {isSafeHttpsImage ? (
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        src: imageUrl,
                        alt: block.imageAlt || "사진",
                      })
                    }
                    className="block w-full overflow-hidden rounded-2xl border border-[#E6E6DF] bg-[#F4F4F0] cursor-zoom-in"
                  >
                    <img
                      src={imageUrl}
                      alt={block.imageAlt || "사진"}
                      className="max-h-[460px] w-full object-cover"
                      loading="lazy"
                    />
                  </button>
                ) : (
                  <div className="flex items-center justify-center rounded-2xl border border-dashed border-[#D9D9D0] bg-[#F7F7F3] px-4 py-6 text-xs font-medium text-[#71717A]">
                    표시할 수 없는 이미지 주소예요
                  </div>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() =>
                      commitBlocks(blocks.filter((_, i) => i !== idx))
                    }
                    className="absolute right-3 top-3 flex size-8 items-center justify-center rounded-xl bg-black/55 text-white opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition cursor-pointer"
                    aria-label="사진 삭제"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </figure>
            )
          }

          if (block.type === "code") {
            return (
              <CodeFenceBlock
                key={block.id}
                code={block.text}
                language={block.codeLanguage || "plain"}
                readOnly={readOnly}
                textareaRef={(el) => {
                  inputRefs.current[block.id] = el
                }}
                onChangeCode={(nextCode) => {
                  const updated = blocks.map((b, i) =>
                    i === idx ? { ...b, text: nextCode } : b
                  )
                  commitBlocks(updated, { recordHistory: false })
                }}
                onChangeLanguage={(nextLang) => {
                  const updated = blocks.map((b, i) =>
                    i === idx ? { ...b, codeLanguage: nextLang } : b
                  )
                  commitBlocks(updated)
                }}
                onRevertToParagraph={() => {
                  const lang = normalizeCodeLanguage(block.codeLanguage)
                  const restored = lang !== "plain" ? `\`\`\`${lang}` : "```"
                  const updated = blocks.map((b, i) =>
                    i === idx
                      ? { id: b.id, type: "paragraph" as const, text: restored }
                      : b
                  )
                  commitBlocks(updated, {
                    focusId: block.id,
                    cursorPos: restored.length,
                  })
                }}
                onMoveUp={() => focusNeighbor(idx, -1)}
                onMoveDown={() => focusNeighbor(idx, 1)}
                onExitDown={() => {
                  const nextPara: LiveLineBlock = {
                    id: makeBlockId(),
                    type: "paragraph",
                    text: "",
                  }
                  const updated = [...blocks]
                  updated.splice(idx + 1, 0, nextPara)
                  commitBlocks(updated, { focusId: nextPara.id, cursorPos: 0 })
                }}
                onDelete={() =>
                  commitBlocks(blocks.filter((_, i) => i !== idx))
                }
              />
            )
          }

          if (block.type === "table") {
            const rows = normalizeTableRows(
              block.tableRows || [
                ["항목", "내용", "비고"],
                ["", "", ""],
              ]
            )
            return (
              <div
                key={block.id}
                className="group relative my-4 rounded-2xl border border-[#E2E2DA] overflow-hidden"
              >
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-sm">
                    <tbody>
                      {rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className={
                            rIdx === 0
                              ? "bg-[#F6F6F2] font-bold text-[#3F3F46]"
                              : "border-t border-[#EFEFE9] bg-white"
                          }
                        >
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="border-r last:border-r-0 border-[#EFEFE9] px-3 py-2 min-w-[90px]"
                            >
                              <input
                                type="text"
                                value={cell}
                                readOnly={readOnly}
                                onChange={(e) => {
                                  const nextRows = rows.map((r, ri) =>
                                    ri === rIdx
                                      ? r.map((c, ci) =>
                                          ci === cIdx ? e.target.value : c
                                        )
                                      : r
                                  )
                                  const updated = blocks.map((b, i) =>
                                    i === idx ? { ...b, tableRows: nextRows } : b
                                  )
                                  commitBlocks(updated, { recordHistory: false })
                                }}
                                placeholder={rIdx === 0 ? "제목" : ""}
                                className="w-full bg-transparent outline-none text-[#18181B] placeholder:text-[#B4B4BC]"
                              />
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {!readOnly && (
                  <div className="flex items-center justify-between border-t border-[#EFEFE9] bg-[#FAFAF8] px-3 py-1.5 text-[11px] font-bold text-[#71717A]">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const nextRows = [...rows, rows[0].map(() => "")]
                          commitBlocks(
                            blocks.map((b, i) =>
                              i === idx ? { ...b, tableRows: nextRows } : b
                            )
                          )
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
                      >
                        <Plus className="size-3" />행 추가
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const nextRows = rows.map((r) => [...r, ""])
                          commitBlocks(
                            blocks.map((b, i) =>
                              i === idx ? { ...b, tableRows: nextRows } : b
                            )
                          )
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 hover:bg-[#EFEFE9] hover:text-[#18181B] transition cursor-pointer"
                      >
                        <Plus className="size-3" />열 추가
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        commitBlocks(blocks.filter((_, i) => i !== idx))
                      }
                      className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-rose-500 hover:bg-rose-50 transition cursor-pointer"
                    >
                      <Trash2 className="size-3" />표 삭제
                    </button>
                  </div>
                )}
              </div>
            )
          }

          if (block.type === "toggle") {
            const isOpen = block.toggleOpen !== false
            return (
              <div
                key={block.id}
                className="my-2 rounded-2xl border border-[#E6E6DF] bg-[#FAFAF8] px-4 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      commitBlocks(
                        blocks.map((b, i) =>
                          i === idx ? { ...b, toggleOpen: !isOpen } : b
                        ),
                        { recordHistory: false }
                      )
                    }
                    className="flex size-5 shrink-0 items-center justify-center rounded-md text-[#71717A] hover:bg-[#EFEFE9] cursor-pointer"
                  >
                    {isOpen ? (
                      <ChevronDown className="size-4" />
                    ) : (
                      <ChevronRight className="size-4" />
                    )}
                  </button>
                  <AutoResizeTextarea
                    value={block.text}
                    isFocused={focusedBlockId === block.id}
                    readOnly={readOnly}
                    onChange={(val) => handleBlockTextChange(idx, val)}
                    onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                    onPaste={(e) => handlePaste(idx, e)}
                    onFocus={() => setFocusedBlockId(block.id)}
                    onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                    inputRef={(el) => {
                      inputRefs.current[block.id] = el
                    }}
                    placeholder="토글 제목"
                    className="text-[15px] font-bold text-[#18181B] placeholder:text-[#A1A1AA]"
                  />
                </div>
                {isOpen && (
                  <div className="mt-2 pl-7">
                    <textarea
                      rows={2}
                      value={block.toggleBody || ""}
                      readOnly={readOnly}
                      onChange={(e) => {
                        const updated = blocks.map((b, i) =>
                          i === idx ? { ...b, toggleBody: e.target.value } : b
                        )
                        commitBlocks(updated, { recordHistory: false })
                      }}
                      placeholder="접어둘 내용을 입력하세요"
                      className="w-full resize-y bg-transparent text-sm leading-relaxed text-[#3F3F46] placeholder:text-[#A1A1AA] outline-none"
                    />
                  </div>
                )}
              </div>
            )
          }

          if (block.type === "todo") {
            return (
              <div key={block.id} className="flex items-start gap-2.5 py-0.5">
                <button
                  type="button"
                  onClick={() =>
                    commitBlocks(
                      blocks.map((b, i) =>
                        i === idx ? { ...b, checked: !b.checked } : b
                      )
                    )
                  }
                  className={`mt-1.5 flex size-4.5 shrink-0 items-center justify-center rounded-md border transition cursor-pointer ${
                    block.checked
                      ? "border-[#1A9E7A] bg-[#1A9E7A] text-white"
                      : "border-[#D4D4CE] bg-white hover:border-[#1A9E7A]"
                  }`}
                  aria-label="체크리스트 토글"
                >
                  {block.checked && <Check className="size-3 stroke-[3]" />}
                </button>
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="할 일"
                  className={`text-[15px] leading-7 ${
                    block.checked
                      ? "text-[#9A9AA3] line-through"
                      : "text-[#27272A]"
                  } placeholder:text-[#B4B4BC]`}
                />
              </div>
            )
          }

          if (block.type === "bullet") {
            return (
              <div key={block.id} className="flex items-start gap-2.5 pl-1.5 py-0.5">
                <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-[#4CA69A]" />
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="목록 항목"
                  className="text-[15px] leading-7 text-[#27272A] placeholder:text-[#B4B4BC]"
                />
              </div>
            )
          }

          if (block.type === "quote") {
            return (
              <div
                key={block.id}
                className="my-2 rounded-r-xl border-l-[3px] border-[#4CA69A] bg-[#F2F9F7] px-4 py-2"
              >
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="인용구"
                  className="text-[15px] leading-7 text-[#374B5E] placeholder:text-[#96A7B8]"
                />
              </div>
            )
          }

          if (block.type === "h1") {
            return (
              <div key={block.id} id={anchorId} className="scroll-mt-6 pt-2 pb-1">
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="제목 1"
                  className="text-2xl sm:text-[28px] font-black tracking-tight leading-snug text-[#18181B] placeholder:text-[#C4C4CC]"
                />
              </div>
            )
          }

          if (block.type === "h2") {
            return (
              <div
                key={block.id}
                id={anchorId}
                className="scroll-mt-6 mt-5 mb-1 flex items-center gap-2.5 border-b border-[#EFEFE9] pb-1.5"
              >
                <span className="h-4.5 w-1 shrink-0 rounded-full bg-[#4CA69A]" />
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="제목 2"
                  className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug text-[#18181B] placeholder:text-[#C4C4CC]"
                />
              </div>
            )
          }

          if (block.type === "h3") {
            return (
              <div key={block.id} id={anchorId} className="scroll-mt-6 pt-3 pb-0.5">
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="제목 3"
                  className="text-base font-bold leading-snug text-[#18181B] placeholder:text-[#C4C4CC]"
                />
              </div>
            )
          }

          if (block.type === "h4") {
            return (
              <div key={block.id} className="pt-2 pb-0.5">
                <AutoResizeTextarea
                  value={block.text}
                  isFocused={focusedBlockId === block.id}
                  readOnly={readOnly}
                  onChange={(val) => handleBlockTextChange(idx, val)}
                  onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                  onPaste={(e) => handlePaste(idx, e)}
                  onFocus={() => setFocusedBlockId(block.id)}
                  onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                  inputRef={(el) => {
                    inputRefs.current[block.id] = el
                  }}
                  placeholder="제목 4"
                  className="text-sm font-extrabold text-[#3F3F46] placeholder:text-[#C4C4CC]"
                />
              </div>
            )
          }

          return (
            <div key={block.id} className="py-0.5">
              <AutoResizeTextarea
                value={block.text}
                isFocused={focusedBlockId === block.id}
                readOnly={readOnly}
                onChange={(val) => handleBlockTextChange(idx, val)}
                onKeyDown={(e) => handleBlockKeyDown(idx, e)}
                onPaste={(e) => handlePaste(idx, e)}
                onFocus={() => setFocusedBlockId(block.id)}
                onBlur={() => setFocusedBlockId((prev) => (prev === block.id ? null : prev))}
                inputRef={(el) => {
                  inputRefs.current[block.id] = el
                }}
                placeholder={idx === 0 && blocks.length === 1 ? placeholder : ""}
                className="text-[15px] leading-7 text-[#27272A] placeholder:text-[#B4B4BC]"
              />
            </div>
          )
        })}
      </div>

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
