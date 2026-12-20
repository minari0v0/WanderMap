"use client"

import React, { useEffect, useId, useMemo, useRef, useState } from "react"
import { Check, ChevronDown, Copy, Eye, Search, Trash2 } from "lucide-react"
import { showToast } from "@/components/ui/system-alert"

export interface CodeLanguageOption {
  id: string
  label: string
  aliases: readonly string[]
}

export const SUPPORTED_CODE_LANGUAGES: readonly CodeLanguageOption[] = [
  { id: "plain", label: "Plain", aliases: ["text", "txt", "plaintext"] },
  { id: "bash", label: "Bash", aliases: ["sh", "shell", "zsh"] },
  { id: "python", label: "Python", aliases: ["py"] },
  { id: "javascript", label: "JavaScript", aliases: ["js"] },
  { id: "typescript", label: "TypeScript", aliases: ["ts"] },
  { id: "java", label: "Java", aliases: [] },
  { id: "sql", label: "SQL", aliases: ["postgres", "mysql"] },
  { id: "json", label: "JSON", aliases: [] },
  { id: "html", label: "HTML", aliases: ["xml"] },
  { id: "css", label: "CSS", aliases: [] },
  { id: "mermaid", label: "Mermaid", aliases: ["mmd", "diagram"] },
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

function getLanguageLabel(langId: string): string {
  const found = SUPPORTED_CODE_LANGUAGES.find((l) => l.id === langId)
  return found ? found.label : langId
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
          <span key={k++} className="text-[#B45309]">
            {tok}
          </span>
        )
      } else if (/^\d/.test(tok)) {
        tokens.push(
          <span key={k++} className="text-[#0F766E]">
            {tok}
          </span>
        )
      } else if (
        keywords &&
        (keywords.has(tok) || (lang === "sql" && keywords.has(tok.toUpperCase())))
      ) {
        tokens.push(
          <span key={k++} className="font-bold text-[#148466]">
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
  onMoveUp?: () => void
  onMoveDown?: () => void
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
  onMoveUp,
  onMoveDown,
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

  // 언어 선택 커스텀 팝오버 상태
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false)
  const [langQuery, setLangQuery] = useState("")
  const [activeLangIdx, setActiveLangIdx] = useState(0)

  const localRef = useRef<HTMLTextAreaElement | null>(null)
  const langPopoverRef = useRef<HTMLDivElement | null>(null)
  const langSearchInputRef = useRef<HTMLInputElement | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, "")

  const filteredLanguages = useMemo(() => {
    const q = langQuery.trim().toLowerCase()
    if (!q) return SUPPORTED_CODE_LANGUAGES
    return SUPPORTED_CODE_LANGUAGES.filter(
      (lang) =>
        lang.id.toLowerCase().includes(q) ||
        lang.label.toLowerCase().includes(q) ||
        lang.aliases.some((alias) => alias.toLowerCase().includes(q))
    )
  }, [langQuery])

  useEffect(() => {
    setActiveLangIdx(0)
  }, [langQuery])

  useEffect(() => {
    if (!isLangMenuOpen) return
    requestAnimationFrame(() => {
      langSearchInputRef.current?.focus()
    })

    function handleOutsideMouseDown(e: MouseEvent) {
      if (
        langPopoverRef.current &&
        !langPopoverRef.current.contains(e.target as Node)
      ) {
        setIsLangMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handleOutsideMouseDown)
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown)
    }
  }, [isLangMenuOpen])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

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

  function focusCodeEditor() {
    if (readOnly) return
    setIsFocused(true)
    requestAnimationFrame(() => {
      localRef.current?.focus()
    })
  }

  function handleSelectLanguage(nextLang: string) {
    onChangeLanguage(nextLang)
    setIsLangMenuOpen(false)
    setLangQuery("")
    if (nextLang === "mermaid" && code.trim()) {
      setMermaidMode("diagram")
    } else {
      if (mermaidMode === "diagram" && nextLang !== "mermaid") {
        setMermaidMode("code")
      }
      focusCodeEditor()
    }
  }

  function handleLangSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault()
      setActiveLangIdx((prev) =>
        filteredLanguages.length > 0 ? (prev + 1) % filteredLanguages.length : 0
      )
    } else if (e.key === "ArrowUp") {
      e.preventDefault()
      setActiveLangIdx((prev) =>
        filteredLanguages.length > 0
          ? (prev - 1 + filteredLanguages.length) % filteredLanguages.length
          : 0
      )
    } else if (e.key === "Enter") {
      e.preventDefault()
      const picked = filteredLanguages[activeLangIdx]
      if (picked) {
        handleSelectLanguage(picked.id)
      }
    } else if (e.key === "Escape") {
      e.preventDefault()
      setIsLangMenuOpen(false)
      setLangQuery("")
      focusCodeEditor()
    }
  }

  async function handleCopy() {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard API unavailable")
      }
      await navigator.clipboard.writeText(code)
      setCopied(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 1500)
    } catch {
      showToast("복사하지 못했어요", "error")
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const el = e.currentTarget

    if (e.key === "Escape") {
      e.preventDefault()
      el.blur()
      setIsFocused(false)
      return
    }

    // 맨 앞 Backspace: 빈 블록이면 원문(``` / ```lang)으로 복원, 내용 있으면 병합 방지
    if (
      e.key === "Backspace" &&
      el.selectionStart === 0 &&
      el.selectionEnd === 0
    ) {
      e.preventDefault()
      if (code.length === 0) {
        onRevertToParagraph()
      }
      return
    }

    // 첫 줄 맨 앞에서 ↑ → 이전 블록
    if (
      e.key === "ArrowUp" &&
      el.selectionStart === 0 &&
      el.selectionEnd === 0
    ) {
      e.preventDefault()
      onMoveUp?.()
      return
    }

    // 마지막 줄 끝에서 ↓ → 다음 블록
    if (
      e.key === "ArrowDown" &&
      el.selectionStart === code.length &&
      el.selectionEnd === code.length
    ) {
      e.preventDefault()
      onMoveDown?.()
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

  const controlsForceVisible = isLangMenuOpen || copied

  return (
    <div
      className={`group relative my-3 rounded-2xl border bg-[#F7FAF9] transition-colors ${
        isFocused || isLangMenuOpen
          ? "border-[#1A9E7A]"
          : "border-[#E3ECEA]"
      }`}
    >
      {/* 노션 방식 우측 상단 플로팅 컨트롤 묶음 */}
      <div
        className={`absolute top-2 right-2 z-20 flex items-center gap-1 rounded-xl bg-[#F7FAF9]/90 px-1.5 py-1 backdrop-blur-sm transition-opacity duration-150 ${
          controlsForceVisible
            ? "opacity-100 pointer-events-auto"
            : readOnly
              ? "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto [@media(hover:none)]:opacity-100 [@media(hover:none)]:pointer-events-auto"
              : "opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto group-focus-within:opacity-100 group-focus-within:pointer-events-auto"
        }`}
      >
        {/* 1) Mermaid 전용 코드 | 다이어그램 전환 */}
        {isMermaid && !readOnly && (
          <div className="inline-flex rounded-full border border-[#DCE6E3] bg-white p-0.5 text-[11px] font-bold">
            <button
              type="button"
              onClick={() => {
                setMermaidMode("code")
                focusCodeEditor()
              }}
              className={`rounded-full px-2 py-0.5 transition cursor-pointer ${
                mermaidMode === "code"
                  ? "bg-[#1A9E7A] text-white"
                  : "text-[#556B67] hover:text-[#1D4B45]"
              }`}
            >
              코드
            </button>
            <button
              type="button"
              onClick={() => setMermaidMode("diagram")}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition cursor-pointer ${
                mermaidMode === "diagram"
                  ? "bg-[#1A9E7A] text-white"
                  : "text-[#556B67] hover:text-[#1D4B45]"
              }`}
            >
              <Eye className="size-3" />
              <span>다이어그램</span>
            </button>
          </div>
        )}

        {/* 2) 언어 칩 (지도 비활성 핀 톤: 흰 바탕 + 에메랄드 테두리/글자) */}
        {readOnly ? (
          <span className="inline-flex items-center rounded-full border border-[#1A9E7A]/60 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#148466] [@media(hover:none)]:hidden">
            {getLanguageLabel(normalizedLang)}
          </span>
        ) : (
          <div ref={langPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setLangQuery("")
                setIsLangMenuOpen((prev) => !prev)
              }}
              aria-haspopup="listbox"
              aria-expanded={isLangMenuOpen}
              aria-label="코드 언어 선택"
              className="inline-flex items-center gap-1 rounded-full border border-[#1A9E7A]/70 bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#148466] hover:bg-[#EDFAF4] transition cursor-pointer"
            >
              <span>{getLanguageLabel(normalizedLang)}</span>
              <ChevronDown className="size-3" />
            </button>

            {isLangMenuOpen && (
              <div
                role="listbox"
                aria-label="언어 목록"
                className="absolute right-0 top-full mt-1.5 z-30 w-48 rounded-xl border border-[#DCE6E3] bg-white p-1.5 shadow-lg"
              >
                <div className="relative mb-1">
                  <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 size-3.5 text-[#9AA6A4]" />
                  <input
                    ref={langSearchInputRef}
                    type="text"
                    value={langQuery}
                    onChange={(e) => setLangQuery(e.target.value)}
                    onKeyDown={handleLangSearchKeyDown}
                    placeholder="언어 검색..."
                    aria-label="언어 검색"
                    className="w-full rounded-lg border border-[#E3ECEA] bg-[#F7FAF9] py-1 pl-7 pr-2 text-xs text-[#18181B] placeholder:text-[#9AA6A4] outline-none focus:border-[#1A9E7A] focus:bg-white"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto space-y-0.5">
                  {filteredLanguages.length === 0 ? (
                    <p className="px-2 py-2 text-center text-[11px] text-[#8C9896]">
                      일치하는 언어가 없어요
                    </p>
                  ) : (
                    filteredLanguages.map((lang, i) => {
                      const isSelected = lang.id === normalizedLang
                      const isActive = i === activeLangIdx
                      return (
                        <button
                          key={lang.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          onMouseEnter={() => setActiveLangIdx(i)}
                          onClick={() => handleSelectLanguage(lang.id)}
                          className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs transition cursor-pointer ${
                            isActive
                              ? "bg-[#EDFAF4] text-[#148466] font-bold"
                              : "text-[#27272A] hover:bg-[#F7FAF9]"
                          }`}
                        >
                          <span>{lang.label}</span>
                          {isSelected && (
                            <Check className="size-3.5 text-[#1A9E7A]" />
                          )}
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3) 복사 버튼 */}
        <button
          type="button"
          onClick={handleCopy}
          aria-label="코드 복사"
          title="코드 복사"
          className={`inline-flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-bold text-[#556B67] hover:bg-white hover:text-[#1D4B45] transition cursor-pointer ${
            readOnly && !copied ? "[@media(hover:none)]:opacity-60" : ""
          }`}
        >
          {copied ? (
            <>
              <Check className="size-3.5 text-[#1A9E7A]" />
              <span className="text-[#148466]">복사됨</span>
            </>
          ) : (
            <Copy className="size-3.5" />
          )}
        </button>

        {/* 4) 삭제 버튼 (오클릭 방지 간격 + 호버 시에만 로즈 강조) */}
        {!readOnly && (
          <button
            type="button"
            onClick={onDelete}
            title="코드 블록 삭제"
            aria-label="코드 블록 삭제"
            className="ml-1.5 rounded-lg p-1 text-[#8C9896] hover:bg-rose-50 hover:text-rose-500 transition cursor-pointer"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>

      {/* 본문: Mermaid 다이어그램 또는 코드 에디터/하이라이트 */}
      {isMermaid && mermaidMode === "diagram" ? (
        <div
          onDoubleClick={() => !readOnly && setMermaidMode("code")}
          className="min-h-[120px] rounded-2xl bg-white p-5 flex items-center justify-center overflow-x-auto"
        >
          {mermaidError ? (
            <div className="text-center space-y-2">
              <p className="text-xs font-bold text-amber-700">{mermaidError}</p>
              <button
                type="button"
                onClick={() => {
                  setMermaidMode("code")
                  focusCodeEditor()
                }}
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
          onClick={focusCodeEditor}
          onFocus={focusCodeEditor}
          className="min-h-[76px] rounded-2xl px-4 py-3.5 font-mono text-[13px] leading-6 text-[#18181B] overflow-x-auto whitespace-pre cursor-text"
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
          className="block min-h-[76px] w-full resize-none overflow-hidden rounded-2xl bg-transparent px-4 py-3.5 font-mono text-[13px] leading-6 text-[#18181B] placeholder:text-[#9AA6A4] outline-none"
        />
      )}
    </div>
  )
}
