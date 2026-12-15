"use client"

import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { Check, Code2, Copy, Eye, Trash2 } from "lucide-react"

export const SUPPORTED_CODE_LANGUAGES = [
  { id: "plain", label: "Plain" },
  { id: "bash", label: "Bash" },
  { id: "python", label: "Python" },
  { id: "javascript", label: "JavaScript" },
  { id: "typescript", label: "TypeScript" },
  { id: "java", label: "Java" },
  { id: "sql", label: "SQL" },
  { id: "json", label: "JSON" },
  { id: "html", label: "HTML" },
  { id: "css", label: "CSS" },
  { id: "mermaid", label: "Mermaid" },
] as const

export function normalizeCodeLanguage(raw?: string): string {
  const lower = (raw || "").trim().toLowerCase()
  if (!lower) return "plain"
  if (lower === "sh" || lower === "shell" || lower === "zsh") return "bash"
  if (lower === "py") return "python"
  if (lower === "js") return "javascript"
  if (lower === "ts") return "typescript"
  if (lower === "xml") return "html"
  const matched = SUPPORTED_CODE_LANGUAGES.find((l) => l.id === lower)
  return matched ? matched.id : lower
}

const KEYWORD_SETS: Record<string, Set<string>> = {
  bash: new Set([
    "if", "then", "else", "elif", "fi", "for", "in", "do", "done", "while",
    "case", "esac", "function", "echo", "export", "local", "return", "exit",
    "cd", "ls", "mkdir", "rm", "cp", "mv", "cat", "grep", "curl", "git",
    "npm", "pnpm", "docker", "sudo",
  ]),
  python: new Set([
    "def", "class", "return", "if", "elif", "else", "for", "while", "in",
    "import", "from", "as", "try", "except", "finally", "with", "yield",
    "lambda", "pass", "break", "continue", "True", "False", "None", "and",
    "or", "not", "is", "async", "await", "print",
  ]),
  javascript: new Set([
    "const", "let", "var", "function", "return", "if", "else", "for", "while",
    "switch", "case", "break", "continue", "import", "export", "default",
    "from", "async", "await", "try", "catch", "finally", "throw", "new",
    "class", "extends", "true", "false", "null", "undefined", "typeof",
  ]),
  typescript: new Set([
    "const", "let", "var", "function", "return", "if", "else", "for", "while",
    "switch", "case", "break", "continue", "import", "export", "default",
    "from", "async", "await", "try", "catch", "finally", "throw", "new",
    "class", "extends", "interface", "type", "enum", "implements", "readonly",
    "public", "private", "protected", "true", "false", "null", "undefined",
  ]),
  java: new Set([
    "public", "private", "protected", "class", "interface", "enum", "record",
    "extends", "implements", "static", "final", "void", "return", "if", "else",
    "for", "while", "switch", "case", "new", "try", "catch", "finally", "throw",
    "throws", "import", "package", "true", "false", "null", "var",
  ]),
  sql: new Set([
    "SELECT", "FROM", "WHERE", "INSERT", "INTO", "VALUES", "UPDATE", "SET",
    "DELETE", "CREATE", "TABLE", "ALTER", "ADD", "DROP", "JOIN", "LEFT",
    "RIGHT", "INNER", "ON", "GROUP", "BY", "ORDER", "ASC", "DESC", "LIMIT",
    "AND", "OR", "NOT", "NULL", "AS", "PRIMARY", "KEY", "REFERENCES",
  ]),
}

function renderHighlightedCode(code: string, language: string): React.ReactNode {
  const lang = normalizeCodeLanguage(language)
  const keywords = KEYWORD_SETS[lang]
  const lines = code.split("\n")

  return lines.map((line, lineIdx) => {
    const tokens: React.ReactNode[] = []
    const regex =
      /(\/\/.*$|#.*$|--.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g
    let last = 0
    let match: RegExpExecArray | null
    let k = 0

    while ((match = regex.exec(line)) !== null) {
      if (match.index > last) {
        tokens.push(line.slice(last, match.index))
      }
      const tok = match[0]
      if (
        (tok.startsWith("//") && lang !== "python" && lang !== "bash") ||
        (tok.startsWith("#") && (lang === "python" || lang === "bash")) ||
        (tok.startsWith("--") && lang === "sql")
      ) {
        tokens.push(
          <span key={k++} className="text-[#8E9A98] italic">
            {tok}
          </span>
        )
      } else if (
        tok.startsWith('"') ||
        tok.startsWith("'") ||
        tok.startsWith("`")
      ) {
        tokens.push(
          <span key={k++} className="text-[#1F7A68]">
            {tok}
          </span>
        )
      } else if (/^\d/.test(tok)) {
        tokens.push(
          <span key={k++} className="text-[#B45309]">
            {tok}
          </span>
        )
      } else if (
        keywords &&
        (keywords.has(tok) || (lang === "sql" && keywords.has(tok.toUpperCase())))
      ) {
        tokens.push(
          <span key={k++} className="font-bold text-[#2563EB]">
            {tok}
          </span>
        )
      } else {
        tokens.push(tok)
      }
      last = match.index + tok.length
    }

    if (last < line.length) {
      tokens.push(line.slice(last))
    }

    return (
      <div key={lineIdx} className="min-h-[1.5rem]">
        {tokens.length > 0 ? tokens : "\u00A0"}
      </div>
    )
  })
}

let mermaidInitialized = false

export interface CodeFenceBlockProps {
  code: string
  language: string
  readOnly?: boolean
  onChangeCode: (nextCode: string) => void
  onChangeLanguage: (nextLang: string) => void
  onRevertToParagraph: () => void
  onExitDown: () => void
  onDelete: () => void
  textareaRef?: (el: HTMLTextAreaElement | null) => void
}

export function CodeFenceBlock({
  code,
  language,
  readOnly = false,
  onChangeCode,
  onChangeLanguage,
  onRevertToParagraph,
  onExitDown,
  onDelete,
  textareaRef,
}: CodeFenceBlockProps) {
  const normalizedLang = normalizeCodeLanguage(language)
  const isMermaid = normalizedLang === "mermaid"

  const [isFocused, setIsFocused] = useState(false)
  const [mermaidMode, setMermaidMode] = useState<"diagram" | "code">(() =>
    isMermaid && code.trim() ? "diagram" : "code"
  )
  const [mermaidSvg, setMermaidSvg] = useState<string>("")
  const [mermaidError, setMermaidError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  const localRef = useRef<HTMLTextAreaElement | null>(null)
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "")

  useEffect(() => {
    const el = localRef.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = `${Math.max(76, el.scrollHeight)}px`
  }, [code, isFocused, mermaidMode])

  // Mermaid 다이어그램 동적 로드 및 렌더링
  useEffect(() => {
    if (!isMermaid || mermaidMode !== "diagram") return
    const trimmed = code.trim()
    if (!trimmed) {
      setMermaidSvg("")
      setMermaidError(null)
      return
    }

    let cancelled = false
    const timer = setTimeout(async () => {
      try {
        const mermaidMod = await import("mermaid")
        const mermaid = mermaidMod.default
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            theme: "neutral",
            securityLevel: "strict",
            fontFamily: "inherit",
          })
          mermaidInitialized = true
        }
        const renderId = `wm_mmd_${reactId}_${Date.now()}`
        const { svg } = await mermaid.render(renderId, trimmed)
        if (!cancelled) {
          setMermaidSvg(svg)
          setMermaidError(null)
        }
      } catch {
        if (!cancelled) {
          setMermaidSvg("")
          setMermaidError("Mermaid 문법을 확인해 주세요.")
        }
      }
    }, 220)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [isMermaid, mermaidMode, code, reactId])

  const highlighted = useMemo(
    () => renderHighlightedCode(code, normalizedLang),
    [code, normalizedLang]
  )

  function handleCopy() {
    navigator.clipboard?.writeText(code).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget
    // 노션처럼 빈 코드 블록 맨 앞에서 Backspace 시 여는/닫는 백틱 함께 제거 후 일반 문단 복귀
    if (
      e.key === "Backspace" &&
      code.length === 0 &&
      el.selectionStart === 0 &&
      el.selectionEnd === 0
    ) {
      e.preventDefault()
      onRevertToParagraph()
      return
    }

    // Tab → 2칸 들여쓰기
    if (e.key === "Tab") {
      e.preventDefault()
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = code.slice(0, start) + "  " + code.slice(end)
      onChangeCode(next)
      requestAnimationFrame(() => {
        el.setSelectionRange(start + 2, start + 2)
      })
      return
    }

    // Ctrl+Enter / Cmd+Enter → 코드 블록 아래에 새 문단 생성 후 이동
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault()
      onExitDown()
    }
  }

  return (
    <div className="group my-3 overflow-hidden rounded-2xl border border-[#DCE6E3] bg-[#F7FAF9]">
      {/* 상단 언어 선택 & 컨트롤 바 */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E3ECEA] bg-[#EEF5F3] px-3.5 py-1.5">
        <div className="flex items-center gap-2">
          <Code2 className="size-3.5 text-[#3B8E83]" />
          <select
            value={normalizedLang}
            disabled={readOnly}
            onChange={(e) => {
              const nextLang = e.target.value
              onChangeLanguage(nextLang)
              if (nextLang === "mermaid" && code.trim()) {
                setMermaidMode("diagram")
              }
            }}
            aria-label="코드 언어 선택"
            className="rounded-lg bg-transparent px-1 py-0.5 text-xs font-bold text-[#1D4B45] outline-none hover:bg-white/60 cursor-pointer"
          >
            {SUPPORTED_CODE_LANGUAGES.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label}
              </option>
            ))}
          </select>

          {isMermaid && (
            <div className="inline-flex rounded-lg bg-white/75 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setMermaidMode("code")}
                className={`rounded-md px-2 py-0.5 transition cursor-pointer ${
                  mermaidMode === "code"
                    ? "bg-[#3B8E83] text-white"
                    : "text-[#556B67] hover:text-[#1D4B45]"
                }`}
              >
                코드
              </button>
              <button
                type="button"
                onClick={() => setMermaidMode("diagram")}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 transition cursor-pointer ${
                  mermaidMode === "diagram"
                    ? "bg-[#3B8E83] text-white"
                    : "text-[#556B67] hover:text-[#1D4B45]"
                }`}
              >
                <Eye className="size-3" />
                <span>다이어그램</span>
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-[#556B67] hover:bg-white/70 hover:text-[#1D4B45] transition cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="size-3 text-[#1A9E7A]" />
                <span>복사됨</span>
              </>
            ) : (
              <>
                <Copy className="size-3" />
                <span>복사</span>
              </>
            )}
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={onDelete}
              title="코드 블록 삭제"
              className="rounded-lg p-1 text-[#8C9896] opacity-0 group-hover:opacity-100 hover:bg-rose-50 hover:text-rose-500 transition cursor-pointer"
              aria-label="코드 블록 삭제"
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 본문: Mermaid 다이어그램 또는 코드 에디터/하이라이트 */}
      {isMermaid && mermaidMode === "diagram" ? (
        <div
          onDoubleClick={() => !readOnly && setMermaidMode("code")}
          className="min-h-[120px] bg-white p-5 flex items-center justify-center overflow-x-auto"
        >
          {mermaidError ? (
            <div className="text-center space-y-2">
              <p className="text-xs font-bold text-amber-700">{mermaidError}</p>
              <button
                type="button"
                onClick={() => setMermaidMode("code")}
                className="rounded-lg bg-[#EBF5F3] px-3 py-1 text-xs font-bold text-[#1D4B45] hover:bg-[#DCECE9] cursor-pointer"
              >
                코드 수정하기
              </button>
            </div>
          ) : mermaidSvg ? (
            <div
              className="w-full flex justify-center [&>svg]:max-w-full [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: mermaidSvg }}
            />
          ) : (
            <p className="text-xs text-[#8C9896]">
              Mermaid 코드를 입력하면 다이어그램이 렌더링됩니다.
            </p>
          )}
        </div>
      ) : !isFocused && code.trim().length > 0 ? (
        <div
          role="textbox"
          tabIndex={readOnly ? -1 : 0}
          onClick={() => {
            if (readOnly) return
            setIsFocused(true)
            requestAnimationFrame(() => localRef.current?.focus())
          }}
          onFocus={() => {
            if (readOnly) return
            setIsFocused(true)
            requestAnimationFrame(() => localRef.current?.focus())
          }}
          className="min-h-[76px] px-4 py-3.5 font-mono text-[13px] leading-6 text-[#18181B] overflow-x-auto whitespace-pre cursor-text"
        >
          {highlighted}
        </div>
      ) : (
        <textarea
          ref={(el) => {
            localRef.current = el
            textareaRef?.(el)
          }}
          value={code}
          readOnly={readOnly}
          onChange={(e) => onChangeCode(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onKeyDown={handleKeyDown}
          spellCheck={false}
          placeholder={
            isMermaid ? "flowchart LR\n  A[출발] --> B[도착]" : ""
          }
          className="min-h-[76px] w-full resize-none overflow-hidden bg-transparent px-4 py-3.5 font-mono text-[13px] leading-6 text-[#18181B] placeholder:text-[#9AA6A4] outline-none"
        />
      )}
    </div>
  )
}
