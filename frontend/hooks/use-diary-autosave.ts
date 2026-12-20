"use client"

import { useCallback, useEffect, useRef, useState } from "react"

export type DiarySaveStatus =
  | "idle"
  | "dirty"
  | "saving"
  | "saved"
  | "error"
  | "conflict"

export interface DiaryConflictData {
  serverMemo: string
  serverUpdatedAt: string | null
}

export interface RecoverableLocalDraft {
  tripId: number
  content: string
  baseUpdatedAt: string | null
  savedAt: number
}

export interface UseDiaryAutosaveOptions {
  tripId: number
  draft: string
  initialServerContent: string
  initialServerUpdatedAt?: string | null
  onSaveRequest: (payload: {
    diaryMemo: string
    baseUpdatedAt?: string | null
    force?: boolean
  }) => Promise<{ diaryMemo?: string | null; diaryUpdatedAt?: string | null }>
  onApplyContent: (nextContent: string) => void
}

const DEBOUNCE_MS = 3_000
const MAX_WAIT_MS = 30_000
const AUTO_RETRY_MS = 10_000

function getStorageKey(tripId: number): string {
  return `wandermap_diary_draft_${tripId}`
}

function readLocalDraft(tripId: number): RecoverableLocalDraft | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(getStorageKey(tripId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<RecoverableLocalDraft>
    if (
      typeof parsed?.content !== "string" ||
      typeof parsed?.savedAt !== "number"
    ) {
      return null
    }
    return {
      tripId,
      content: parsed.content,
      baseUpdatedAt:
        typeof parsed.baseUpdatedAt === "string" ? parsed.baseUpdatedAt : null,
      savedAt: parsed.savedAt,
    }
  } catch {
    return null
  }
}

function writeLocalDraft(draft: RecoverableLocalDraft): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      getStorageKey(draft.tripId),
      JSON.stringify(draft)
    )
  } catch {
    // quota 초과 또는 프라이빗 모드 등 무시
  }
}

function removeLocalDraft(tripId: number): void {
  if (typeof window === "undefined") return
  try {
    window.localStorage.removeItem(getStorageKey(tripId))
  } catch {
    // 무시
  }
}

function formatRelativeSavedTime(iso: string | null, nowMs: number): string | null {
  if (!iso) return null
  const savedMs = new Date(iso).getTime()
  if (Number.isNaN(savedMs)) return null
  const diffSec = Math.max(0, Math.floor((nowMs - savedMs) / 1000))
  if (diffSec < 60) return "방금 저장됨"
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}분 전 저장됨`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour}시간 전 저장됨`
  const d = new Date(savedMs)
  const mm = String(d.getMonth() + 1).padStart(2, "0")
  const dd = String(d.getDate()).padStart(2, "0")
  return `${mm}.${dd} 저장됨`
}

export function useDiaryAutosave({
  tripId,
  draft,
  initialServerContent,
  initialServerUpdatedAt,
  onSaveRequest,
  onApplyContent,
}: UseDiaryAutosaveOptions) {
  const [status, setStatus] = useState<DiarySaveStatus>(
    initialServerUpdatedAt ? "saved" : "idle"
  )
  const [lastSavedContent, setLastSavedContent] = useState(initialServerContent)
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    initialServerUpdatedAt ?? null
  )
  const [conflictData, setConflictData] = useState<DiaryConflictData | null>(null)
  const [recoverableDraft, setRecoverableDraft] =
    useState<RecoverableLocalDraft | null>(null)
  const [nowMs, setNowMs] = useState(() => Date.now())

  const draftRef = useRef(draft)
  draftRef.current = draft

  const lastSavedContentRef = useRef(lastSavedContent)
  lastSavedContentRef.current = lastSavedContent

  const baseUpdatedAtRef = useRef<string | null>(lastSavedAt)
  baseUpdatedAtRef.current = lastSavedAt

  const onSaveRequestRef = useRef(onSaveRequest)
  onSaveRequestRef.current = onSaveRequest

  const conflictRef = useRef<DiaryConflictData | null>(conflictData)
  conflictRef.current = conflictData

  const inFlightRef = useRef(false)
  const queuedWhileInFlightRef = useRef(false)
  const pendingForceRef = useRef(false)
  const autoRetryUsedRef = useRef(false)
  const dirtySinceRef = useRef<number | null>(null)

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const maxWaitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clearTimers = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
      debounceTimerRef.current = null
    }
    if (maxWaitTimerRef.current) {
      clearTimeout(maxWaitTimerRef.current)
      maxWaitTimerRef.current = null
    }
    if (retryTimerRef.current) {
      clearTimeout(retryTimerRef.current)
      retryTimerRef.current = null
    }
  }, [])

  // 상대 시간 텍스트 주기 갱신 ("방금 저장됨" → "1분 전 저장됨")
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [])

  // 최초 마운트 시 로컬 초안 복구 가능 여부 확인
  useEffect(() => {
    const local = readLocalDraft(tripId)
    if (!local) return
    if (local.content === initialServerContent) {
      removeLocalDraft(tripId)
      return
    }
    const serverMs = initialServerUpdatedAt
      ? new Date(initialServerUpdatedAt).getTime()
      : 0
    if (Number.isNaN(serverMs) || local.savedAt > serverMs) {
      setRecoverableDraft(local)
    } else {
      removeLocalDraft(tripId)
    }
    // 최초 로드 시 1회만 확인
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId])

  const executeSave = useCallback(
    async (options?: { force?: boolean; explicitContent?: string }) => {
      const force = Boolean(options?.force)
      const contentToSave = options?.explicitContent ?? draftRef.current

      if (!force && contentToSave === lastSavedContentRef.current) {
        return
      }
      if (conflictRef.current && !force) {
        return
      }

      // 동시 저장 요청은 1개만 유지; 진행 중 변경분은 완료 후 최신 본문으로 1회 추가 저장
      if (inFlightRef.current) {
        queuedWhileInFlightRef.current = true
        if (force) pendingForceRef.current = true
        return
      }

      clearTimers()
      inFlightRef.current = true
      setStatus("saving")

      let succeeded = false
      try {
        const res = await onSaveRequestRef.current({
          diaryMemo: contentToSave,
          baseUpdatedAt: baseUpdatedAtRef.current,
          force,
        })

        // 저장 응답으로 draft를 덮어쓰지 않고, 마지막 저장 기준만 갱신한다.
        lastSavedContentRef.current = contentToSave
        setLastSavedContent(contentToSave)

        const nextUpdatedAt = res.diaryUpdatedAt ?? new Date().toISOString()
        baseUpdatedAtRef.current = nextUpdatedAt
        setLastSavedAt(nextUpdatedAt)
        setNowMs(Date.now())

        conflictRef.current = null
        setConflictData(null)
        setRecoverableDraft(null)
        removeLocalDraft(tripId)

        dirtySinceRef.current = null
        autoRetryUsedRef.current = false
        succeeded = true

        if (draftRef.current === contentToSave) {
          setStatus("saved")
        } else {
          setStatus("dirty")
        }
      } catch (err: unknown) {
        const axiosLike = err as {
          response?: {
            status?: number
            data?: {
              code?: string
              diaryMemo?: string | null
              diaryUpdatedAt?: string | null
            }
          }
        }
        if (
          axiosLike?.response?.status === 409 ||
          axiosLike?.response?.data?.code === "DIARY_CONFLICT"
        ) {
          const serverMemo = axiosLike.response?.data?.diaryMemo ?? ""
          const serverUpdatedAt = axiosLike.response?.data?.diaryUpdatedAt ?? null

          if (serverMemo === contentToSave) {
            // 직전 언마운트 저장 등이 방금 반영된 자기 충돌은 성공으로 처리
            lastSavedContentRef.current = contentToSave
            setLastSavedContent(contentToSave)

            const nextUpdatedAt = serverUpdatedAt ?? new Date().toISOString()
            baseUpdatedAtRef.current = nextUpdatedAt
            setLastSavedAt(nextUpdatedAt)
            setNowMs(Date.now())

            conflictRef.current = null
            setConflictData(null)
            setRecoverableDraft(null)
            removeLocalDraft(tripId)

            dirtySinceRef.current = null
            autoRetryUsedRef.current = false
            succeeded = true

            if (draftRef.current === contentToSave) {
              setStatus("saved")
            } else {
              setStatus("dirty")
            }
          } else {
            const nextConflict: DiaryConflictData = { serverMemo, serverUpdatedAt }
            conflictRef.current = nextConflict
            setConflictData(nextConflict)
            setStatus("conflict")
            queuedWhileInFlightRef.current = false
            pendingForceRef.current = false
          }
        } else {
          setStatus("error")
          if (!autoRetryUsedRef.current) {
            autoRetryUsedRef.current = true
            retryTimerRef.current = setTimeout(() => {
              retryTimerRef.current = null
              if (!conflictRef.current && draftRef.current !== lastSavedContentRef.current) {
                void executeSave()
              }
            }, AUTO_RETRY_MS)
          }
        }
      } finally {
        inFlightRef.current = false
        const shouldFollowUp =
          succeeded &&
          !conflictRef.current &&
          (queuedWhileInFlightRef.current ||
            draftRef.current !== lastSavedContentRef.current)
        if (shouldFollowUp) {
          const followUpForce = pendingForceRef.current
          queuedWhileInFlightRef.current = false
          pendingForceRef.current = false
          void executeSave({ force: followUpForce })
        } else {
          queuedWhileInFlightRef.current = false
          pendingForceRef.current = false
        }
      }
    },
    [clearTimers, tripId]
  )

  // 입력 변경 시: 3초 디바운스 + 30초 최대 대기 자동 저장
  useEffect(() => {
    if (conflictData) return

    if (draft === lastSavedContentRef.current) {
      clearTimers()
      dirtySinceRef.current = null
      if (status === "dirty") {
        setStatus(lastSavedAt ? "saved" : "idle")
      }
      return
    }

    autoRetryUsedRef.current = false
    if (!inFlightRef.current) {
      setStatus("dirty")
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current)
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null
      void executeSave()
    }, DEBOUNCE_MS)

    if (dirtySinceRef.current === null) {
      dirtySinceRef.current = Date.now()
      maxWaitTimerRef.current = setTimeout(() => {
        maxWaitTimerRef.current = null
        void executeSave()
      }, MAX_WAIT_MS)
    }
  }, [draft, conflictData, clearTimers, executeSave, lastSavedAt, status])

  // 창 숨김/종료 시 로컬 초안 보관 및 beforeunload 경고
  useEffect(() => {
    function backupIfDirty() {
      if (draftRef.current !== lastSavedContentRef.current) {
        writeLocalDraft({
          tripId,
          content: draftRef.current,
          baseUpdatedAt: baseUpdatedAtRef.current,
          savedAt: Date.now(),
        })
      }
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "hidden") {
        backupIfDirty()
      }
    }

    function handlePageHide() {
      backupIfDirty()
    }

    function handleBeforeUnload(e: BeforeUnloadEvent) {
      if (draftRef.current !== lastSavedContentRef.current) {
        backupIfDirty()
        e.preventDefault()
        e.returnValue = ""
      }
    }

    document.addEventListener("visibilitychange", handleVisibilityChange)
    window.addEventListener("pagehide", handlePageHide)
    window.addEventListener("beforeunload", handleBeforeUnload)
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange)
      window.removeEventListener("pagehide", handlePageHide)
      window.removeEventListener("beforeunload", handleBeforeUnload)
    }
  }, [tripId])

  // 언마운트(좌측 메뉴 전환, 일정 탭 이동) 시 저장 안 된 내용이 있으면 즉시 저장
  useEffect(() => {
    return () => {
      clearTimers()
      if (
        !conflictRef.current &&
        draftRef.current !== lastSavedContentRef.current
      ) {
        const unsaved = draftRef.current
        writeLocalDraft({
          tripId,
          content: unsaved,
          baseUpdatedAt: baseUpdatedAtRef.current,
          savedAt: Date.now(),
        })
        void onSaveRequestRef
          .current({
            diaryMemo: unsaved,
            baseUpdatedAt: baseUpdatedAtRef.current,
            force: false,
          })
          .then(() => {
            removeLocalDraft(tripId)
          })
          .catch((err: unknown) => {
            const axiosLike = err as {
              response?: {
                status?: number
                data?: {
                  code?: string
                  diaryMemo?: string | null
                }
              }
            }
            if (
              (axiosLike?.response?.status === 409 ||
                axiosLike?.response?.data?.code === "DIARY_CONFLICT") &&
              (axiosLike.response?.data?.diaryMemo ?? "") === unsaved
            ) {
              removeLocalDraft(tripId)
              return
            }
            // 실패 시 localStorage 초안으로 다음 진입 때 복구 가능
          })
      }
    }
  }, [clearTimers, tripId])

  const saveNow = useCallback(
    (explicitContent?: string) => {
      autoRetryUsedRef.current = false
      return executeSave({ explicitContent })
    },
    [executeSave]
  )

  const retryNow = useCallback(() => {
    autoRetryUsedRef.current = false
    return executeSave()
  }, [executeSave])

  const restoreLocalDraft = useCallback(() => {
    if (!recoverableDraft) return
    onApplyContent(recoverableDraft.content)
    setRecoverableDraft(null)
  }, [recoverableDraft, onApplyContent])

  const discardLocalDraft = useCallback(() => {
    removeLocalDraft(tripId)
    setRecoverableDraft(null)
  }, [tripId])

  const loadLatestFromConflict = useCallback(() => {
    if (!conflictData) return
    const { serverMemo, serverUpdatedAt } = conflictData
    lastSavedContentRef.current = serverMemo
    setLastSavedContent(serverMemo)
    baseUpdatedAtRef.current = serverUpdatedAt
    setLastSavedAt(serverUpdatedAt)
    conflictRef.current = null
    setConflictData(null)
    removeLocalDraft(tripId)
    onApplyContent(serverMemo)
    setStatus(serverUpdatedAt ? "saved" : "idle")
  }, [conflictData, onApplyContent, tripId])

  const forceOverwriteConflict = useCallback(() => {
    return executeSave({ force: true })
  }, [executeSave])

  const isDirty = draft !== lastSavedContent
  const savedTimeLabel = formatRelativeSavedTime(lastSavedAt, nowMs)

  return {
    status,
    isDirty,
    lastSavedContent,
    lastSavedAt,
    savedTimeLabel,
    conflictData,
    recoverableDraft,
    saveNow,
    retryNow,
    restoreLocalDraft,
    discardLocalDraft,
    loadLatestFromConflict,
    forceOverwriteConflict,
  }
}
