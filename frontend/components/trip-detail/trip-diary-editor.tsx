"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import {
  AlertTriangle,
  BookOpenText,
  CalendarPlus,
  Check,
  Loader2,
  Pencil,
  RotateCcw,
  X,
} from "lucide-react"
import type {
  TripExpenseSummaryResponse,
  TripItineraryResponse,
} from "@/lib/trip-service"
import { showToast } from "@/components/ui/system-alert"
import { useDiaryAutosave } from "@/hooks/use-diary-autosave"
import {
  LiveMarkdownEditor,
  extractLiveHeadings,
  markdownToLiveBlocks,
  type LiveMarkdownHeading,
} from "@/components/ui/live-markdown-editor"
import {
  RECORD_FONT_OPTIONS,
  RecordText,
  getRecordFontLabel,
  normalizeRecordFont,
  type RecordFontId,
} from "@/components/ui/record-text"

export type DiaryHeading = LiveMarkdownHeading

export interface TripDiaryEditorProps {
  tripId: number
  tripTitle: string
  destination: string
  dateRangeLabel: string
  diaryMemo: string
  diaryFont?: string | null
  defaultUserFont?: string | null
  diaryUpdatedAt?: string | null
  itinerary: TripItineraryResponse | null
  expenseSummary?: TripExpenseSummaryResponse | null
  onSave: (payload: {
    diaryMemo: string
    font?: RecordFontId
    baseUpdatedAt?: string | null
    force?: boolean
  }) => Promise<{ diaryMemo?: string | null; diaryUpdatedAt?: string | null }>
  onHeadingsChange?: (headings: DiaryHeading[]) => void
}

export function extractDiaryHeadings(markdown: string): DiaryHeading[] {
  return extractLiveHeadings(markdownToLiveBlocks(markdown))
}

function buildSelectedDaysTemplate(
  tripTitle: string,
  destination: string,
  dateRangeLabel: string,
  itinerary: TripItineraryResponse | null,
  selectedDayNumbers: number[],
  includeHeader: boolean
): string {
  const lines: string[] = []
  if (includeHeader) {
    lines.push(`# ${tripTitle}`)
    lines.push(`> ${dateRangeLabel} · ${destination}`)
    lines.push("")
  }

  const chosenDays = (itinerary?.days || []).filter((d) =>
    selectedDayNumbers.includes(d.dayNumber)
  )

  for (const day of chosenDays) {
    const dateSuffix = day.date ? ` · ${day.date}` : ""
    lines.push(`## Day ${day.dayNumber}${dateSuffix}`)
    if (!day.places || day.places.length === 0) {
      lines.push("- 이날의 기억을 자유롭게 적어 보세요.")
    } else {
      for (let i = 0; i < day.places.length; i++) {
        const p = day.places[i]
        const metaParts: string[] = []
        if (p.expectedVisitTime) metaParts.push(p.expectedVisitTime)
        if (p.category) metaParts.push(p.category)
        lines.push(`### ${i + 1}. ${p.name}`)
        if (metaParts.length > 0) {
          lines.push(`- ${metaParts.join(" · ")}`)
        }
        lines.push("")
      }
    }
    lines.push("")
  }

  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim()
}

export function TripDiaryEditor({
  tripId,
  tripTitle,
  destination,
  dateRangeLabel,
  diaryMemo,
  diaryFont,
  defaultUserFont,
  diaryUpdatedAt,
  itinerary,
  onSave,
  onHeadingsChange,
}: TripDiaryEditorProps) {
  const [draft, setDraft] = useState(diaryMemo)
  const [selectedFont, setSelectedFont] = useState<RecordFontId>(() =>
    normalizeRecordFont(diaryFont ?? defaultUserFont)
  )
  const selectedFontRef = useRef<RecordFontId>(selectedFont)
  const [isFontPopoverOpen, setIsFontPopoverOpen] = useState(false)
  const fontPopoverRef = useRef<HTMLDivElement | null>(null)
  const [hasStartedWriting, setHasStartedWriting] = useState(
    () => Boolean(diaryMemo.trim())
  )
  const [externalSyncKey, setExternalSyncKey] = useState(0)

  useEffect(() => {
    selectedFontRef.current = selectedFont
  }, [selectedFont])

  useEffect(() => {
    if (!isFontPopoverOpen) return
    function handleOutside(e: MouseEvent) {
      if (fontPopoverRef.current && !fontPopoverRef.current.contains(e.target as Node)) {
        setIsFontPopoverOpen(false)
      }
    }
    document.addEventListener("mousedown", handleOutside)
    return () => document.removeEventListener("mousedown", handleOutside)
  }, [isFontPopoverOpen])

  const handleSaveWithFont = useCallback(
    (payload: { diaryMemo: string; baseUpdatedAt?: string | null; force?: boolean }) =>
      onSave({ ...payload, font: selectedFontRef.current }),
    [onSave]
  )

  // 일정 불러오기 모달 상태 (일차 선택만 간결하게)
  const [isImportModalOpen, setIsImportModalOpen] = useState(false)
  const [selectedDays, setSelectedDays] = useState<number[]>([])
  const [insertMode, setInsertMode] = useState<"append" | "replace">("append")

  const applyExternalContent = useCallback((nextContent: string) => {
    setDraft(nextContent)
    setHasStartedWriting(true)
    setExternalSyncKey((k) => k + 1)
  }, [])

  const {
    status: saveStatus,
    isDirty,
    savedTimeLabel,
    conflictData,
    recoverableDraft,
    saveNow,
    retryNow,
    restoreLocalDraft,
    discardLocalDraft,
    loadLatestFromConflict,
    forceOverwriteConflict,
  } = useDiaryAutosave({
    tripId,
    draft,
    initialServerContent: diaryMemo,
    initialServerUpdatedAt: diaryUpdatedAt,
    onSaveRequest: handleSaveWithFont,
    onApplyContent: applyExternalContent,
  })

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
    const generated = buildSelectedDaysTemplate(
      tripTitle,
      destination,
      dateRangeLabel,
      itinerary,
      selectedDays,
      !draft.trim() || insertMode === "replace"
    )
    if (!generated) {
      showToast("불러올 일정이 없습니다.", "info")
      return
    }
    const next =
      !draft.trim() || insertMode === "replace"
        ? generated
        : `${draft.trimEnd()}\n\n---\n\n${generated}`

    applyExternalContent(next)
    setIsImportModalOpen(false)
    showToast(`${selectedDays.length}개 일차 일정을 불러왔어요.`, "success")
  }

  const days = itinerary?.days || []
  const showEmptyState = !hasStartedWriting && !draft.trim()

  return (
    <div className="space-y-4">
      {/* 상단 액션 바 — 저장 버튼 없이 자동 저장 상태만 간결하게 표시 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <h2 className="text-xl font-black tracking-tight text-[#18181B]">
            여행 기록
          </h2>

          {saveStatus === "saving" && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#71717A]">
              <Loader2 className="size-3 animate-spin text-[#4CA69A]" />
              <span>저장 중…</span>
            </span>
          )}

          {saveStatus === "saved" && !isDirty && savedTimeLabel && (
            <span className="text-xs font-medium text-[#8A8A93]">
              {savedTimeLabel}
            </span>
          )}

          {saveStatus === "dirty" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8A8A93]">
              <span className="size-1.5 rounded-full bg-[#4CA69A]/70" />
              <span>자동 저장 대기</span>
            </span>
          )}

          {saveStatus === "error" && (
            <button
              type="button"
              onClick={() => void retryNow()}
              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-600 hover:bg-rose-100 transition cursor-pointer"
            >
              <RotateCcw className="size-3" />
              <span>저장 실패 · 다시 시도</span>
            </button>
          )}

          {saveStatus === "conflict" && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
              <AlertTriangle className="size-3" />
              <span>동시 수정 충돌</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {/* 글별 기록 폰트 선택 (Aa 팝오버) */}
          <div ref={fontPopoverRef} className="relative">
            <button
              type="button"
              onClick={() => setIsFontPopoverOpen((prev) => !prev)}
              aria-haspopup="listbox"
              aria-expanded={isFontPopoverOpen}
              title={`기록 폰트: ${getRecordFontLabel(selectedFont)}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4E6E2] bg-white px-3 py-1.5 text-xs font-extrabold text-[#1D4B45] hover:border-[#4CA69A] hover:bg-[#EBF5F3]/60 transition cursor-pointer shadow-2xs"
            >
              <span className="font-black">Aa</span>
              <span className="hidden sm:inline font-bold text-[#52605E]">
                {getRecordFontLabel(selectedFont)}
              </span>
            </button>

            {isFontPopoverOpen && (
              <div
                role="listbox"
                aria-label="기록 폰트 선택"
                className="absolute right-0 top-full mt-1.5 z-30 w-44 rounded-2xl border border-[#DCE6E3] bg-white p-1.5 shadow-lg space-y-0.5"
              >
                {RECORD_FONT_OPTIONS.map((opt) => {
                  const active = selectedFont === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedFont(opt.id)
                        selectedFontRef.current = opt.id
                        setIsFontPopoverOpen(false)
                        void onSave({
                          diaryMemo: draft,
                          font: opt.id,
                          baseUpdatedAt: diaryUpdatedAt,
                          force: true,
                        }).catch(() => {
                          showToast("폰트 변경 저장에 실패했습니다.", "error")
                        })
                      }}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition cursor-pointer ${
                        active
                          ? "bg-[#EDFAF4] text-[#148466]"
                          : "text-[#18181B] hover:bg-[#F7FAF9]"
                      }`}
                    >
                      <span data-record-font={opt.id} className="font-bold">
                        {opt.label}
                      </span>
                      {active && <Check className="size-3.5 text-[#1A9E7A]" />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={openImportModal}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4E6E2] bg-white px-3.5 py-1.5 text-xs font-bold text-[#1D4B45] hover:border-[#4CA69A] hover:bg-[#EBF5F3]/60 transition cursor-pointer shadow-2xs"
          >
            <CalendarPlus className="size-3.5 text-[#3B8E83]" />
            <span>일정 불러오기</span>
          </button>
        </div>
      </div>

      {/* 로컬 임시 초안 복원 배너 */}
      {recoverableDraft && !conflictData && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#8BD0C5] bg-[#EAF6F5] px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#175952]">
            <RotateCcw className="size-4 shrink-0 text-[#2B8A80]" />
            <span>저장되지 않은 초안이 있어요. 복원할까요?</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={restoreLocalDraft}
              className="rounded-xl bg-[#2F9E8F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#25877A] transition cursor-pointer"
            >
              복원
            </button>
            <button
              type="button"
              onClick={discardLocalDraft}
              className="rounded-xl border border-[#CBE5E0] bg-white px-3 py-1.5 text-xs font-bold text-[#52605E] hover:bg-[#F4FAF9] transition cursor-pointer"
            >
              버리기
            </button>
          </div>
        </div>
      )}

      {/* 동시 수정 충돌(409) 배너 */}
      {conflictData && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300/90 bg-amber-50 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-900">
            <AlertTriangle className="size-4 shrink-0 text-amber-600" />
            <span>다른 멤버가 방금 수정했어요. 자동 저장이 잠시 멈췄습니다.</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadLatestFromConflict}
              className="rounded-xl bg-[#18181B] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#27272A] transition cursor-pointer"
            >
              최신 내용 불러오기
            </button>
            <button
              type="button"
              onClick={() => void forceOverwriteConflict()}
              className="rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-100/60 transition cursor-pointer"
            >
              내 글로 덮어쓰기
            </button>
          </div>
        </div>
      )}

      {/* 본문 영역: 빈 상태 또는 공용 라이브 마크다운 에디터 */}
      {showEmptyState ? (
        <section className="rounded-3xl border border-[#E2E2DA] bg-white px-7 py-16 text-center shadow-xs">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#EBF5F3] text-[#3B8E83] mb-4">
            <BookOpenText className="size-6" />
          </div>
          <h3 className="text-base font-extrabold text-[#18181B]">
            아직 작성된 여행 기록이 없어요
          </h3>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={openImportModal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#349C8F] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#298579] transition cursor-pointer"
            >
              <CalendarPlus className="size-3.5" />
              <span>일정 불러오기</span>
            </button>
            <button
              type="button"
              onClick={() => setHasStartedWriting(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DEDED6] bg-white px-4 py-2 text-xs font-bold text-[#27272A] hover:bg-[#F8F8F6] transition cursor-pointer"
            >
              <Pencil className="size-3.5" />
              <span>직접 작성하기</span>
            </button>
          </div>
        </section>
      ) : (
        <RecordText font={selectedFont} variant="diary">
          <LiveMarkdownEditor
            value={draft}
            externalSyncKey={externalSyncKey}
            onChange={setDraft}
            onHeadingsChange={onHeadingsChange}
            onSaveShortcut={() => void saveNow()}
          />
        </RecordText>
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
                      const shortDate = day.date
                        ? day.date.slice(5).replace("-", ".")
                        : ""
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
                            {shortDate ? `${shortDate} · ` : ""}장소{" "}
                            {day.places.length}곳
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
                  <span className="text-xs font-bold text-[#52605E]">
                    삽입 방식
                  </span>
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
    </div>
  )
}
