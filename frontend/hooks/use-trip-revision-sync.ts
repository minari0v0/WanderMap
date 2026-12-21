"use client"

import { useCallback, useEffect, useRef } from "react"
import { tripService } from "@/lib/trip-service"

const POLL_INTERVAL_MS = 5_000

export interface UseTripRevisionSyncOptions {
  enabled: boolean
  tripId?: number | null
  inviteCode?: string | null
  isGuest: boolean
  /** 모달·메모·시간 편집 등 사용자가 편집 중일 때 true → 편집 종료 시 반영 */
  isPaused: boolean
  /** 리비전 변경 감지 시 조용히 최신 데이터를 다시 불러오는 콜백 */
  onSync: () => Promise<void> | void
  /** 리비전 조회가 403/404(강퇴·삭제 등)일 때 폴링 중지 후 호출 */
  onAccessLost?: () => void
}

/**
 * 5초마다 여행 방 변경 번호(rev)를 확인해 다른 멤버의 변경을 조용히 반영한다.
 * - 탭이 백그라운드면 폴링 중단, 복귀 시 즉시 1회 확인
 * - rev !== lastRev (크기 비교 아님, Redis 초기화 대비)
 * - 편집 중이면 보류했다가 편집 종료 직후 반영
 * - 403/404 응답 시 폴링을 즉시 중지하고 onAccessLost 호출
 */
export function useTripRevisionSync({
  enabled,
  tripId,
  inviteCode,
  isGuest,
  isPaused,
  onSync,
  onAccessLost,
}: UseTripRevisionSyncOptions) {
  const lastRevRef = useRef<number | null>(null)
  const pendingSyncRef = useRef(false)
  const stoppedRef = useRef(false)
  const inFlightCheckRef = useRef(false)
  const inFlightSyncRef = useRef(false)
  const isPausedRef = useRef(isPaused)
  const onSyncRef = useRef(onSync)
  const onAccessLostRef = useRef(onAccessLost)

  useEffect(() => {
    isPausedRef.current = isPaused
  }, [isPaused])

  useEffect(() => {
    onSyncRef.current = onSync
  }, [onSync])

  useEffect(() => {
    onAccessLostRef.current = onAccessLost
  }, [onAccessLost])

  const fetchRev = useCallback(async (): Promise<number | null> => {
    try {
      if (isGuest) {
        if (!inviteCode) return null
        const res = await tripService.getSharedTripRevision(inviteCode)
        return typeof res.rev === "number" ? res.rev : null
      }
      if (!tripId) return null
      const res = await tripService.getTripRevision(tripId)
      return typeof res.rev === "number" ? res.rev : null
    } catch (err: any) {
      const status = err?.response?.status
      if ((status === 403 || status === 404) && !stoppedRef.current) {
        stoppedRef.current = true
        onAccessLostRef.current?.()
      }
      return null
    }
  }, [isGuest, inviteCode, tripId])

  const runSync = useCallback(async () => {
    if (inFlightSyncRef.current || stoppedRef.current) return
    inFlightSyncRef.current = true
    pendingSyncRef.current = false
    try {
      await onSyncRef.current()
    } catch {
      // 다음 주기에 조용히 재시도
    } finally {
      inFlightSyncRef.current = false
    }
  }, [])

  // 내가 방금 저장한 직후 호출해 내 변경으로 인한 중복 재조회 방지
  const refreshKnownRevision = useCallback(async () => {
    if (stoppedRef.current) return
    const rev = await fetchRev()
    if (rev !== null) {
      lastRevRef.current = rev
    }
  }, [fetchRev])

  const checkRevision = useCallback(async () => {
    if (!enabled || stoppedRef.current || inFlightCheckRef.current) return
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return
    }
    inFlightCheckRef.current = true
    try {
      const rev = await fetchRev()
      if (rev === null || stoppedRef.current) return

      if (lastRevRef.current === null) {
        lastRevRef.current = rev
        return
      }

      if (rev !== lastRevRef.current) {
        lastRevRef.current = rev
        if (isPausedRef.current) {
          pendingSyncRef.current = true
        } else {
          await runSync()
        }
      }
    } finally {
      inFlightCheckRef.current = false
    }
  }, [enabled, fetchRev, runSync])

  // 대상 여행이 바뀌면 기준 리비전 및 중지 상태 초기화
  useEffect(() => {
    lastRevRef.current = null
    pendingSyncRef.current = false
    stoppedRef.current = false
  }, [tripId, inviteCode, isGuest])

  // 편집이 끝났을 때 보류된 변경이 있으면 즉시 반영
  useEffect(() => {
    if (!isPaused && pendingSyncRef.current && enabled) {
      void runSync()
    }
  }, [isPaused, enabled, runSync])

  // 5초 폴링 + 탭 가시성 복귀 시 즉시 1회 확인
  useEffect(() => {
    if (!enabled) return

    void checkRevision()
    const timer = window.setInterval(() => {
      void checkRevision()
    }, POLL_INTERVAL_MS)

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        void checkRevision()
      }
    }
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [enabled, checkRevision])

  return { refreshKnownRevision }
}
