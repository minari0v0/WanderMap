"use client"

import React, { useState, useEffect, useMemo, useRef } from "react"
import { INITIAL_PLACES } from "@/lib/trip-data"
import { MapView } from "@/components/map-view"
import { MembersBox } from "@/components/trip-detail/members-box"
import {
  ItineraryTimeline,
  type EnrichedPlace,
} from "@/components/trip-detail/itinerary-timeline"
import { AddPlaceModal } from "@/components/trip-detail/add-place-modal"
import { TripRecordView } from "@/components/trip-detail/trip-record-view"
import { TripManageMenu } from "@/components/trip-detail/trip-manage-menu"
import { GuestLockNotice } from "@/components/trip-detail/guest-lock-notice"
import {
  MobileScheduleSheet,
  MOBILE_SNAP_PEEK,
  MOBILE_SNAP_HALF,
} from "@/components/trip-detail/mobile-schedule-sheet"
import { openMobileSidebar } from "@/components/layout/workspace-sidebar"
import { useTripRevisionSync } from "@/hooks/use-trip-revision-sync"
import {
  tripService,
  type TripResponse,
  type TripItineraryResponse,
  type SharedTripResponse,
  type UpdatePlaceDiaryPayload,
  type TripExpenseSummaryResponse,
  type TripSettlementResponse,
  type CreateExpensePayload,
  type UpdateExpensePayload,
  type PlaceSearchItem,
} from "@/lib/trip-service"
import { authService, type UserResponse } from "@/lib/auth-service"
import {
  computeLegDistances,
  computeTotalDistanceLabel,
} from "@/lib/distance"
import { showConfirm, showToast } from "@/components/ui/system-alert"
import { UserAvatar } from "@/components/ui/user-avatar"
import { useRouter } from "next/navigation"
import {
  Compass,
  MapPin,
  Calendar,
  AlertCircle,
  UserPlus,
  Loader2,
  X,
  Map as MapIcon,
  BookOpen,
  Menu,
} from "lucide-react"

interface WanderMapProps {
  tripId: string
  readOnly?: boolean
}

function formatCleanTripTitle(title: string, destination: string): string {
  if (!title) return `${destination} 여행`
  const trimmed = title.trim()
  const dupPrefix = `${destination} ${destination}`
  if (trimmed.startsWith(dupPrefix)) {
    return trimmed.slice(destination.length).trim()
  }
  return trimmed
}

function formatHeaderPeriod(start?: string, end?: string): {
  rangeText: string
  nightsText: string | null
} {
  if (!start || !end) {
    return { rangeText: "일정 미정", nightsText: null }
  }
  const s = new Date(start)
  const e = new Date(end)
  const dotStart = start.replace(/-/g, ".")
  const dotEnd = end.split("-").slice(1).join(".")
  if (isNaN(s.getTime()) || isNaN(e.getTime())) {
    return { rangeText: `${start} ~ ${end}`, nightsText: null }
  }
  const diff = Math.round(Math.abs(e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24))
  const nightsText = diff === 0 ? "당일치기" : `${diff}박 ${diff + 1}일`
  return {
    rangeText: `${dotStart} – ${dotEnd}`,
    nightsText,
  }
}

function sortPlacesByTimeAscending(list: EnrichedPlace[]): EnrichedPlace[] {
  return [...list]
    .sort((a, b) => (a.time || "23:59").localeCompare(b.time || "23:59"))
    .map((item, idx) => ({
      ...item,
      order: idx + 1,
    }))
}

function mapItineraryToEnrichedPlaces(
  itinerary: TripItineraryResponse | null,
  activeDay: number
): EnrichedPlace[] {
  if (!itinerary) return []
  const targetDay =
    itinerary.days.find((d) => d.dayNumber === activeDay) || itinerary.days[0]
  if (!targetDay) return []

  const mapped: EnrichedPlace[] = targetDay.places.map((p, idx) => ({
    id: String(p.id),
    numericId: p.id,
    dayNumber: p.dayNumber,
    order: p.visitOrder || idx + 1,
    name: p.name,
    category: p.category || "관광 · 명소",
    address: p.address || "",
    status: p.status === "CONFIRMED" ? "confirmed" : "voting",
    time: p.expectedVisitTime || "14:00",
    votesUp: p.votesUp ?? 0,
    votesDown: p.votesDown ?? 0,
    myVote: p.myVote ?? null,
    voters: p.voters || [],
    memo: p.memo || "",
    rating: p.rating ?? null,
    review: p.review || "",
    photos: p.photos || [],
    latitude: p.latitude ?? null,
    longitude: p.longitude ?? null,
    x: 24 + ((idx * 19 + activeDay * 7) % 54),
    y: 24 + ((idx * 23 + activeDay * 11) % 52),
  }))

  return sortPlacesByTimeAscending(mapped)
}

export function WanderMap({ tripId, readOnly = false }: WanderMapProps) {
  const router = useRouter()
  const [currentUser, setCurrentUser] = useState<UserResponse | null>(null)
  const [trip, setTrip] = useState<TripResponse | null>(null)
  const [itinerary, setItinerary] = useState<TripItineraryResponse | null>(null)
  const [fallbackPlaces, setFallbackPlaces] = useState<EnrichedPlace[]>(() =>
    sortPlacesByTimeAscending(INITIAL_PLACES)
  )
  const [activeDay, setActiveDay] = useState(1)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [isDetailViewOpen, setIsDetailViewOpen] = useState(false)
  const [detailTab, setDetailTab] = useState<"info" | "diary">("info")
  const [expenseSummary, setExpenseSummary] = useState<TripExpenseSummaryResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [isAddPlaceModalOpen, setIsAddPlaceModalOpen] = useState(false)
  const [modalInitialPlace, setModalInitialPlace] = useState<PlaceSearchItem | null>(null)
  const [isMember, setIsMember] = useState(false)
  const [sharedOwner, setSharedOwner] = useState<{
    nickname: string
    profileImage?: string | null
    memberCount: number
  } | null>(null)
  const [isInviteBarDismissed, setIsInviteBarDismissed] = useState(false)
  const [isJoining, setIsJoining] = useState(false)
  const [settlement, setSettlement] = useState<TripSettlementResponse | null>(null)
  const [activeMainTab, setActiveMainTab] = useState<"schedule" | "record">(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      if (params.get("tab") === "record") return "record"
    }
    return "schedule"
  })
  const voteSeqRef = useRef<Record<string, number>>({})

  function handleSwitchMainTab(nextTab: "schedule" | "record") {
    setActiveMainTab(nextTab)
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href)
      if (nextTab === "record") {
        url.searchParams.set("tab", "record")
      } else {
        url.searchParams.delete("tab")
      }
      window.history.replaceState(null, "", url.pathname + url.search)
    }
  }

  function applySharedTripData(shared: SharedTripResponse) {
    setTrip({
      id: shared.trip.id,
      inviteCode: shared.trip.inviteCode,
      title: shared.trip.title,
      destination: shared.trip.destination,
      startDate: shared.trip.startDate,
      endDate: shared.trip.endDate,
      status: shared.trip.status,
      createdById: null,
      createdByName: shared.trip.ownerNickname,
      members: [],
    })
    const convertedItinerary: TripItineraryResponse = {
      tripId: shared.itinerary.tripId,
      totalDays: shared.itinerary.totalDays,
      memberCount: shared.itinerary.memberCount,
      days: shared.itinerary.days.map((d) => ({
        id: d.id,
        dayNumber: d.dayNumber,
        date: d.date,
        memo: "",
        places: d.places.map((p) => ({
          id: p.id,
          placeId: null,
          dayNumber: p.dayNumber,
          visitOrder: p.visitOrder,
          name: p.name,
          category: p.category,
          address: p.address,
          latitude: p.latitude ?? null,
          longitude: p.longitude ?? null,
          expectedVisitTime: p.expectedVisitTime,
          durationMinutes: 60,
          travelMinutesFromPrev: 0,
          memo: "",
          rating: null,
          review: "",
          photos: [],
          status: p.status,
          votesUp: p.votesUp,
          votesDown: p.votesDown,
          myVote: null,
          voters: [],
        })),
      })),
    }
    setItinerary(convertedItinerary)
    setExpenseSummary(null)
    setIsMember(false)
    setSharedOwner({
      nickname: shared.trip.ownerNickname,
      profileImage: shared.trip.ownerProfileImage,
      memberCount: shared.trip.memberCount,
    })
    const firstDayPlaces = convertedItinerary.days[0]?.places || []
    if (firstDayPlaces.length > 0) {
      setActiveId(String(firstDayPlaces[0].id))
    }
  }

  useEffect(() => {
    const user = authService.getSession()
    setCurrentUser(user)

    function handleUserUpdated(e: Event) {
      const customEvent = e as CustomEvent<UserResponse | null | undefined>
      if (customEvent.detail === undefined) {
        setCurrentUser(authService.getSession())
        return
      }
      setCurrentUser(customEvent.detail)
    }
    window.addEventListener("wandermap:user-updated", handleUserUpdated)
    return () => window.removeEventListener("wandermap:user-updated", handleUserUpdated)
  }, [])

  useEffect(() => {
    async function loadTripAndItinerary() {
      const session = authService.getSession()
      const hasToken = Boolean(session && authService.getAccessToken())
      setIsInviteBarDismissed(false)

      try {
        const cleanTripId = decodeURIComponent(tripId || "").trim()
        const isNumericId = /^\d+$/.test(cleanTripId)

        // 초대코드 링크 + 비로그인 게스트 → 공개 공유 API로 즉시 보기 전용 렌더링
        if (!isNumericId && !hasToken) {
          const shared = await tripService.getSharedTrip(cleanTripId)
          applySharedTripData(shared)
          return
        }

        let tripData: TripResponse | null = null
        try {
          tripData = await tripService.getTrip(cleanTripId)
        } catch (tripErr: any) {
          const status = tripErr?.response?.status
          // 초대코드로 진입한 로그인 비멤버(403) 또는 만료 토큰(401) → 공유 보기 전용으로 자연스럽게 전환
          if (!isNumericId && (status === 403 || status === 401)) {
            if (status === 401) {
              authService.clearSession()
              setCurrentUser(null)
            }
            const shared = await tripService.getSharedTrip(cleanTripId)
            applySharedTripData(shared)
            return
          }
          throw tripErr
        }

        setTrip(tripData)
        setIsMember(true)
        setSharedOwner(null)

        const [itinResult, expenseResult, settlementResult] = await Promise.allSettled([
          tripService.getItinerary(tripData.id, session?.id),
          tripService.getExpenses(tripData.id),
          tripService.getSettlement(tripData.id),
        ])

        if (itinResult.status === "fulfilled") {
          const itinData = itinResult.value
          setItinerary(itinData)
          const firstDayPlaces = itinData.days[0]?.places || []
          if (firstDayPlaces.length > 0) {
            setActiveId(String(firstDayPlaces[0].id))
          }
        } else {
          console.warn("일정 데이터를 불러오지 못해 기본 상태로 표시합니다:", itinResult.reason)
        }

        if (expenseResult.status === "fulfilled") {
          setExpenseSummary(expenseResult.value)
        }
        if (settlementResult.status === "fulfilled") {
          setSettlement(settlementResult.value)
        }
      } catch (err: any) {
        const status = err?.response?.status
        if (status === 401 && typeof window !== "undefined") {
          const currentPath = `${window.location.pathname}${window.location.search}`
          router.replace(`/login?redirect=${encodeURIComponent(currentPath)}`)
          return
        }
        if (status === 403) {
          setError("이 여행 방에 접근 권한이 없습니다.")
          return
        }
        setError(
          err?.response?.data?.message ||
          err?.response?.data?.error ||
          err?.message ||
          "여행 정보를 불러오는 데 실패했습니다."
        )
      } finally {
        setLoading(false)
      }
    }
    loadTripAndItinerary()
  }, [tripId, router])

  const isUnauthenticatedGuest = !currentUser
  const isNonMemberLoggedIn = Boolean(currentUser && !isMember && !readOnly)
  const isGuest = readOnly || !currentUser || !isMember

  // 5초마다 여행 방 변경 번호(rev) 확인 후 조용히 동기화 (깜빡임·토스트 없음, 편집 중엔 보류)
  const { refreshKnownRevision } = useTripRevisionSync({
    enabled: Boolean(trip && !loading && !error),
    tripId: trip?.id,
    inviteCode: trip?.inviteCode,
    isGuest,
    isPaused: isAddPlaceModalOpen || isDetailViewOpen,
    onSync: async () => {
      if (!trip) return
      if (isGuest) {
        if (!trip.inviteCode) return
        const shared = await tripService.getSharedTrip(trip.inviteCode)
        setTrip((prev) =>
          prev
            ? {
                ...prev,
                title: shared.trip.title,
                destination: shared.trip.destination,
                startDate: shared.trip.startDate,
                endDate: shared.trip.endDate,
                status: shared.trip.status,
              }
            : prev
        )
        setItinerary({
          tripId: shared.itinerary.tripId,
          totalDays: shared.itinerary.totalDays,
          memberCount: shared.trip.memberCount,
          days: shared.itinerary.days.map((d) => ({
            id: d.dayNumber,
            dayNumber: d.dayNumber,
            date: d.date,
            memo: "",
            places: d.places.map((p) => ({
              id: p.id,
              placeId: null,
              dayNumber: p.dayNumber,
              visitOrder: p.visitOrder,
              name: p.name,
              category: p.category,
              address: p.address,
              latitude: p.latitude ?? null,
              longitude: p.longitude ?? null,
              expectedVisitTime: p.expectedVisitTime,
              durationMinutes: 60,
              travelMinutesFromPrev: 0,
              memo: "",
              rating: null,
              review: "",
              photos: [],
              status: p.status,
              votesUp: p.votesUp,
              votesDown: p.votesDown,
              myVote: null,
              voters: [],
            })),
          })),
        })
        return
      }
      const [latestTrip, latestItinerary, latestExpenses] = await Promise.all([
        tripService.getTrip(trip.id),
        tripService.getItinerary(trip.id),
        tripService.getExpenses(trip.id),
      ])
      setTrip(latestTrip)
      setItinerary(latestItinerary)
      setExpenseSummary(latestExpenses)
      refreshSettlement(trip.id)
    },
    onAccessLost: () => {
      showToast("이 여행에서 나가게 되었어요", "warning")
      window.dispatchEvent(new Event("wandermap:trips-updated"))
      router.replace("/")
    },
  })

  function requireLoginToast() {
    if (isNonMemberLoggedIn) {
      showToast("이 여행에 참여한 멤버만 편집할 수 있습니다. 상단의 '참여하기'를 눌러 주세요.", "warning")
      return
    }
    showToast("로그인이 필요한 기능입니다.", "warning")
  }

  async function handleJoinTrip() {
    if (!currentUser || !trip?.inviteCode || isJoining) return
    setIsJoining(true)
    try {
      const joinedTrip = await tripService.joinTrip(trip.inviteCode)
      setTrip(joinedTrip)
      setIsMember(true)
      setSharedOwner(null)
      setIsInviteBarDismissed(true)

      const [itinResult, expenseResult, settlementResult] = await Promise.allSettled([
        tripService.getItinerary(joinedTrip.id, currentUser.id),
        tripService.getExpenses(joinedTrip.id),
        tripService.getSettlement(joinedTrip.id),
      ])
      if (itinResult.status === "fulfilled") {
        setItinerary(itinResult.value)
      }
      if (expenseResult.status === "fulfilled") {
        setExpenseSummary(expenseResult.value)
      }
      if (settlementResult.status === "fulfilled") {
        setSettlement(settlementResult.value)
      }
      window.dispatchEvent(new Event("wandermap:trips-updated"))
      showToast(`'${joinedTrip.title}' 여행에 참여했습니다! 이제 함께 편집할 수 있어요.`, "success")
    } catch (err: any) {
      showToast(
        err?.response?.data?.message ||
        err?.response?.data?.error ||
        "여행 참여에 실패했습니다. 잠시 후 다시 시도해 주세요.",
        "error"
      )
    } finally {
      setIsJoining(false)
    }
  }

  const currentDayObj = useMemo(() => {
    if (!itinerary) return null
    return itinerary.days.find((d) => d.dayNumber === activeDay) || itinerary.days[0] || null
  }, [itinerary, activeDay])

  const places: EnrichedPlace[] = useMemo(() => {
    if (itinerary) {
      return mapItineraryToEnrichedPlaces(itinerary, activeDay)
    }
    return sortPlacesByTimeAscending(fallbackPlaces)
  }, [itinerary, activeDay, fallbackPlaces])

  // 일자(Day) 전환 시 해당 일자의 첫 번째 장소를 자동 선택
  useEffect(() => {
    if (places.length > 0 && !places.some((p) => p.id === activeId)) {
      setActiveId(places[0].id)
    } else if (places.length === 0) {
      setActiveId(null)
    }
  }, [activeDay, places, activeId])

  const selectedPlace = useMemo(
    () => places.find((p) => p.id === activeId) || places[0] || null,
    [places, activeId]
  )

  const [isMobileViewport, setIsMobileViewport] = useState(false)
  const [viewportHeight, setViewportHeight] = useState(844)
  const [mobileSnapPoint, setMobileSnapPoint] = useState<number | string | null>(MOBILE_SNAP_HALF)
  const mobileDefaultSnapAppliedRef = useRef<number | null>(null)

  useEffect(() => {
    if (typeof window === "undefined") return
    const mq = window.matchMedia("(max-width: 1023px)")
    const sync = () => {
      setIsMobileViewport(mq.matches)
      setViewportHeight(window.innerHeight || 844)
    }
    sync()
    mq.addEventListener("change", sync)
    window.addEventListener("resize", sync)
    return () => {
      mq.removeEventListener("change", sync)
      window.removeEventListener("resize", sync)
    }
  }, [])

  // 여행 기간 중(오늘이 여행 날짜)이면 접힘(peek) + 오늘 이동 구간 카드를 기본으로, 계획 중이면 중간(half) 기본
  useEffect(() => {
    if (!trip || mobileDefaultSnapAppliedRef.current === trip.id) return
    mobileDefaultSnapAppliedRef.current = trip.id

    const now = new Date()
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
    const isDuringTrip =
      Boolean(trip.startDate && trip.endDate) &&
      todayKey >= trip.startDate &&
      todayKey <= trip.endDate

    if (isDuringTrip) {
      setMobileSnapPoint(MOBILE_SNAP_PEEK)
      const todayDayObj = itinerary?.days?.find((d) => d.date === todayKey)
      if (todayDayObj) {
        setActiveDay(todayDayObj.dayNumber)
        const nowMin = now.getHours() * 60 + now.getMinutes()
        const dayPlaces = todayDayObj.places || []
        let targetPlaceId: string | null = dayPlaces[0] ? String(dayPlaces[0].id) : null
        for (let i = 0; i < dayPlaces.length - 1; i++) {
          const m1 = (dayPlaces[i].expectedVisitTime || "").match(/^(\d{1,2}):(\d{2})/)
          const m2 = (dayPlaces[i + 1].expectedVisitTime || "").match(/^(\d{1,2}):(\d{2})/)
          if (m1 && m2) {
            const sMin = Number(m1[1]) * 60 + Number(m1[2])
            const eMin = Number(m2[1]) * 60 + Number(m2[2])
            if (nowMin >= sMin && nowMin < eMin) {
              targetPlaceId = String(dayPlaces[i + 1].id)
              break
            }
          }
        }
        if (targetPlaceId) setActiveId(targetPlaceId)
      }
    } else {
      setMobileSnapPoint(MOBILE_SNAP_HALF)
    }
  }, [trip, itinerary])

  const mobileFitBoundsPadding = useMemo(() => {
    if (!isMobileViewport) return undefined
    // 시트 높이가 바뀌어도 지도가 덜컥거리지 않도록 고정 패딩 사용 (최초 로드/Day 전환 시에만 맞춤)
    return {
      top: 124,
      right: 28,
      bottom: Math.round(viewportHeight * 0.36),
      left: 28,
    }
  }, [isMobileViewport, viewportHeight])

  function handleSelectPlaceFromMap(id: string) {
    setActiveId(id)
    if (isMobileViewport) {
      // 모바일에서는 핀 클릭 시 시트 카드/목록이 그 장소로 이동하도록 강조만 유지
      if (typeof mobileSnapPoint === "number" && mobileSnapPoint > MOBILE_SNAP_HALF + 0.05) {
        setMobileSnapPoint(MOBILE_SNAP_HALF)
      }
      return
    }
    setDetailTab("info")
    setIsDetailViewOpen(true)
  }

  function handleSelectPlaceFromList(id: string) {
    setActiveId(id)
    setDetailTab("info")
    setIsDetailViewOpen(true)
  }

  function handleChangeDay(day: number) {
    setActiveDay(day)
    setIsDetailViewOpen(false)
  }

  async function refreshSettlement(targetTripId: number) {
    try {
      const next = await tripService.getSettlement(targetTripId)
      setSettlement(next)
    } catch { }
  }

  async function handleAddExpense(payload: CreateExpensePayload) {
    if (isGuest || !currentUser || !trip) {
      requireLoginToast()
      return
    }
    try {
      const updated = await tripService.addExpense(trip.id, payload)
      setExpenseSummary(updated)
      refreshSettlement(trip.id)
      showToast("지출이 기록되었습니다.", "success")
    } catch (err: any) {
      showToast(
        err.response?.data?.message || err.response?.data?.error || "지출 기록에 실패했습니다.",
        "error"
      )
    }
  }

  async function handleUpdateExpense(expenseId: number, payload: UpdateExpensePayload) {
    if (isGuest || !currentUser || !trip) {
      requireLoginToast()
      return
    }
    const previousSummary = expenseSummary

    // 0ms 낙관적 UI 즉시 반영 (결제자·분담 멤버 변경 체감 지연 제거)
    setExpenseSummary((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        days: prev.days.map((day) => ({
          ...day,
          items: day.items.map((item) => {
            if (item.id !== expenseId) return item
            const nextPayerType = payload.payerType ?? item.payerType
            const nextPayerUserId =
              payload.payerType === "SHARED"
                ? null
                : payload.payerUserId !== undefined
                  ? payload.payerUserId
                  : item.payerUserId
            const nextPayerLabel =
              nextPayerType === "SHARED"
                ? "우리"
                : payload.payerName || item.payerLabel
            return {
              ...item,
              payerType: nextPayerType,
              payerUserId: nextPayerUserId,
              payerLabel: nextPayerLabel,
              participantUserIds:
                payload.participantUserIds !== undefined
                  ? payload.participantUserIds
                  : item.participantUserIds,
            }
          }),
        })),
      }
    })

    try {
      const updated = await tripService.updateExpense(trip.id, expenseId, payload)
      setExpenseSummary(updated)
      refreshSettlement(trip.id)
      void refreshKnownRevision()
    } catch (err) {
      setExpenseSummary(previousSummary)
      throw err
    }
  }

  async function handleDeleteExpense(expenseId: number) {
    if (isGuest || !currentUser || !trip) {
      requireLoginToast()
      return
    }
    try {
      const updated = await tripService.deleteExpense(trip.id, expenseId)
      setExpenseSummary(updated)
      refreshSettlement(trip.id)
      void refreshKnownRevision()
      showToast("지출 항목이 삭제되었습니다.", "info")
    } catch (err: any) {
      showToast(
        err.response?.data?.message || err.response?.data?.error || "지출 삭제에 실패했습니다.",
        "error"
      )
    }
  }

  async function handleVote(id: string, dir: "up" | "down") {
    if (isGuest || !currentUser) {
      requireLoginToast()
      return
    }
    setActiveId(id)

    if (itinerary && trip && /^\d+$/.test(id)) {
      const numericPlaceId = Number(id)
      const voteType: "UP" | "DOWN" = dir === "up" ? "UP" : "DOWN"
      const previousItinerary = itinerary
      const seq = (voteSeqRef.current[id] || 0) + 1
      voteSeqRef.current[id] = seq

      const memberCount = Math.max(1, itinerary.memberCount || 1)
      const requiredVotes =
        memberCount <= 1 ? 1 : Math.ceil(memberCount * (2 / 3))

      // 0ms 낙관적 UI 즉시 반영
      setItinerary((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          days: prev.days.map((day) => ({
            ...day,
            places: day.places.map((p) => {
              if (p.id !== numericPlaceId) return p
              let votesUp = p.votesUp ?? 0
              let votesDown = p.votesDown ?? 0
              let nextMyVote: "UP" | "DOWN" | null = voteType

              if (p.myVote === voteType) {
                if (voteType === "UP") votesUp = Math.max(0, votesUp - 1)
                else votesDown = Math.max(0, votesDown - 1)
                nextMyVote = null
              } else {
                if (p.myVote === "UP") votesUp = Math.max(0, votesUp - 1)
                if (p.myVote === "DOWN") votesDown = Math.max(0, votesDown - 1)
                if (voteType === "UP") votesUp += 1
                else votesDown += 1
              }

              const nextStatus =
                votesUp >= requiredVotes ? "CONFIRMED" : "VOTING"
              const prevVoters = (p.voters || []).filter((v) => v.userId !== currentUser.id)
              const nextVoters = nextMyVote
                ? [
                  ...prevVoters,
                  {
                    userId: currentUser.id,
                    nickname: currentUser.nickname,
                    profileImage: currentUser.profileImage,
                    voteType: nextMyVote,
                  },
                ]
                : prevVoters
              return {
                ...p,
                votesUp,
                votesDown,
                myVote: nextMyVote,
                voters: nextVoters,
                status: nextStatus,
              }
            }),
          })),
        }
      })

      try {
        const res = await tripService.votePlace(
          trip.id,
          numericPlaceId,
          currentUser.id,
          voteType
        )
        if (voteSeqRef.current[id] === seq) {
          setItinerary((prev) => {
            if (!prev) return prev
            return {
              ...prev,
              days: prev.days.map((day) => ({
                ...day,
                places: day.places.map((p) =>
                  p.id === numericPlaceId
                    ? {
                      ...p,
                      votesUp: res.votesUp,
                      votesDown: res.votesDown,
                      myVote: res.myVote,
                      status: res.status,
                    }
                    : p
                ),
              })),
            }
          })
        }
        return
      } catch (err: any) {
        if (voteSeqRef.current[id] === seq) {
          setItinerary(previousItinerary)
        }
        showToast(
          err.response?.data?.message || "투표 반영에 실패했습니다.",
          "error"
        )
        return
      }
    }

    setFallbackPlaces((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
            ...p,
            votesUp: dir === "up" ? p.votesUp + 1 : p.votesUp,
            votesDown: dir === "down" ? p.votesDown + 1 : p.votesDown,
          }
          : p
      )
    )
  }

  async function handleSaveTripDiary(payload: {
    diaryMemo: string
    baseUpdatedAt?: string | null
    force?: boolean
  }) {
    if (!trip || isGuest || !currentUser) {
      throw new Error("unauthorized-diary-save")
    }
    const updated = await tripService.updateTripDiary(trip.id, payload)
    setTrip(updated)
    return {
      diaryMemo: updated.diaryMemo ?? "",
      diaryUpdatedAt: updated.diaryUpdatedAt ?? null,
    }
  }

  async function handleChangeTripDiaryFont(font: "batang" | "maru" | "dodum") {
    if (!trip || isGuest || !currentUser) {
      throw new Error("unauthorized-diary-font")
    }
    const updated = await tripService.updateTripDiaryFont(trip.id, font)
    setTrip((prev) => (prev ? { ...prev, diaryFont: updated.diaryFont } : prev))
  }

  async function handleAddPlaceSubmit(data: {
    dayNumber?: number
    name: string
    category: string
    address: string
    time: string
    googlePlaceId?: string | null
    latitude?: number | null
    longitude?: number | null
  }) {
    if (isGuest || !currentUser) {
      requireLoginToast()
      return
    }

    const targetDayNumber = data.dayNumber ?? activeDay

    if (trip && itinerary) {
      try {
        const updated = await tripService.addPlace(trip.id, {
          dayNumber: targetDayNumber,
          googlePlaceId: data.googlePlaceId || undefined,
          name: data.name,
          category: data.category,
          address: data.address || trip.destination || "",
          latitude: data.latitude ?? undefined,
          longitude: data.longitude ?? undefined,
          expectedVisitTime: data.time || "10:00",
          durationMinutes: 60,
          userId: currentUser.id,
        })
        setItinerary(updated)
        if (targetDayNumber !== activeDay) {
          setActiveDay(targetDayNumber)
        }
        const updatedDay = updated.days.find((d) => d.dayNumber === targetDayNumber)
        const matchingNew = updatedDay?.places.find(
          (p) => p.name === data.name && p.expectedVisitTime === (data.time || "10:00")
        )
        const target = matchingNew || updatedDay?.places[updatedDay.places.length - 1]
        if (target) {
          setActiveId(String(target.id))
        }
        showToast(`Day ${targetDayNumber}에 '${data.name}' 장소가 추가되었습니다.`, "success")
        void refreshKnownRevision()
        return
      } catch (err: any) {
        showToast(err.response?.data?.message || "장소 추가에 실패했습니다.", "error")
      }
    }

    // 백엔드 미연결 시 로컬 상태에서도 시간순 오름차순 추가
    const newId = String(Date.now())
    setFallbackPlaces((prev) =>
      sortPlacesByTimeAscending([
        ...prev,
        {
          id: newId,
          order: prev.length + 1,
          name: data.name,
          category: data.category,
          address: data.address || trip?.destination || "",
          status: "voting",
          time: data.time || "14:00",
          votesUp: 1,
          votesDown: 0,
          x: 35,
          y: 45,
        },
      ])
    )
    setActiveId(newId)
    showToast(`'${data.name}' 장소가 시간순으로 추가되었습니다.`, "success")
  }

  async function handleUpdatePlaceDiary(placeId: string, payload: UpdatePlaceDiaryPayload) {
    if (isGuest || !currentUser) {
      requireLoginToast()
      return
    }
    if (trip && itinerary && /^\d+$/.test(placeId)) {
      try {
        const updated = await tripService.updatePlaceDiary(
          trip.id,
          Number(placeId),
          payload,
          currentUser.id
        )
        setItinerary(updated)
        void refreshKnownRevision()
        showToast(
          payload.expectedVisitTime
            ? "일정 시간이 변경되어 시간순으로 자동 정렬되었습니다."
            : "장소 기록이 저장되었습니다.",
          "success"
        )
        return
      } catch {
        showToast("저장에 실패했습니다.", "error")
        return
      }
    }

    setFallbackPlaces((prev) =>
      sortPlacesByTimeAscending(
        prev.map((p) =>
          p.id === placeId
            ? {
              ...p,
              name: payload.name ?? p.name,
              address: payload.address ?? p.address,
              time: payload.expectedVisitTime ?? p.time,
              memo: payload.memo ?? p.memo,
              rating: payload.rating !== undefined ? payload.rating : p.rating,
              review: payload.review ?? p.review,
              photos: payload.photos ?? p.photos,
            }
            : p
        )
      )
    )
    showToast("변경 사항이 시간순으로 반영되었습니다.", "success")
  }

  async function handleMovePlaceToDay(placeId: string, targetDayNumber: number) {
    if (isGuest || !currentUser || !trip || !/^\d+$/.test(placeId)) return
    try {
      const updated = await tripService.movePlaceToDay(
        trip.id,
        Number(placeId),
        targetDayNumber
      )
      setItinerary(updated)
      setActiveDay(targetDayNumber)
      // 연결된 지출의 day_number도 서버에서 함께 이동되므로 지출 요약 갱신
      tripService
        .getExpenses(trip.id)
        .then((exp) => setExpenseSummary(exp))
        .catch(() => { })
      showToast(`Day ${targetDayNumber}로 이동했습니다.`, "success")
      void refreshKnownRevision()
    } catch {
      showToast("일차 이동에 실패했습니다.", "error")
    }
  }

  async function handleDeletePlace(placeId: string) {
    if (isGuest || !currentUser) {
      requireLoginToast()
      return
    }
    if (!trip || !/^\d+$/.test(placeId)) return
    const numericPlaceId = Number(placeId)
    const targetPlace = places.find((p) => p.id === placeId)
    const linkedExpenseCount = (expenseSummary?.days || []).reduce(
      (sum, d) =>
        sum + d.items.filter((item) => item.itineraryPlaceId === numericPlaceId).length,
      0
    )

    const confirmMessage =
      linkedExpenseCount > 0
        ? `'${targetPlace?.name || "이 장소"}'를 일정에서 삭제할까요?\n이 장소에 연결된 지출 ${linkedExpenseCount}건은 기록에 남아요.`
        : `'${targetPlace?.name || "이 장소"}'를 일정에서 삭제할까요?`

    showConfirm(
      confirmMessage,
      async () => {
        try {
          const updated = await tripService.deletePlace(trip.id, numericPlaceId, currentUser.id)
          setItinerary(updated)
          if (linkedExpenseCount > 0) {
            tripService
              .getExpenses(trip.id)
              .then((refreshed) => setExpenseSummary(refreshed))
              .catch(() => { })
          }
          showToast("장소가 삭제되었습니다.", "success")
          void refreshKnownRevision()
        } catch {
          showToast("장소 삭제에 실패했습니다.", "error")
        }
      },
      {
        title: "장소 삭제",
        confirmText: "삭제",
        cancelText: "취소",
        type: "warning",
      }
    )
  }

  if (loading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F8F8F6] text-slate-500">
        <div className="text-center space-y-3">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-[#1A9E7A] border-t-transparent mx-auto"></div>
          <p className="text-base font-bold text-[#18181B]">여행 일정과 다이어리를 불러오는 중...</p>
        </div>
      </div>
    )
  }

  if (error || !trip) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#F8F8F6] text-[#18181B] p-4">
        <div className="text-center max-w-sm space-y-4 rounded-3xl border border-[#E2E2DA] bg-white p-6 shadow-xl">
          <div className="size-12 rounded-2xl bg-rose-50 text-rose-500 flex items-center justify-center mx-auto">
            <AlertCircle className="size-6" />
          </div>
          <h2 className="text-lg font-bold">오류 발생</h2>
          <p className="text-sm text-[#6B6B72]">{error || "여행 방을 찾을 수 없습니다."}</p>
          <button
            onClick={() => router.push("/")}
            className="w-full rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white hover:bg-slate-800 transition cursor-pointer"
          >
            홈으로 돌아가기
          </button>
        </div>
      </div>
    )
  }

  const isOwner = currentUser?.id === trip.createdById
  const currentUserRole = isGuest ? "GUEST" : isOwner ? "OWNER" : "MEMBER"
  const cleanTitle = formatCleanTripTitle(trip.title, trip.destination)
  const totalDaysCount = itinerary?.totalDays || 3
  const periodInfo = formatHeaderPeriod(trip.startDate, trip.endDate)
  const memberCountDisplay = sharedOwner?.memberCount || trip.members?.length || 1
  const mobileShortPeriod = (() => {
    if (!trip.startDate || !trip.endDate) return periodInfo.rangeText
    const s = trip.startDate.split("-")
    const e = trip.endDate.split("-")
    if (s.length === 3 && e.length === 3) {
      return `${Number(s[1])}.${s[2]} – ${Number(e[1])}.${e[2]}`
    }
    return periodInfo.rangeText
  })()

  const mobileHeaderNode = (
    <div
      className={
        activeMainTab === "schedule"
          ? "lg:hidden pointer-events-none absolute inset-x-4 top-3.5 z-30 flex flex-col gap-2"
          : "lg:hidden shrink-0 border-b border-[#E2E2DA] bg-white px-4 py-3 flex flex-col gap-2 z-30"
      }
    >
      {/* 1줄: ☰ 메뉴, 여행 제목 + 날짜·인원, ⋯ (또는 게스트 액션) */}
      <div className="pointer-events-auto flex items-center gap-2">
        {currentUser ? (
          <button
            type="button"
            onClick={openMobileSidebar}
            aria-label="메뉴 열기"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#E2E2DA] bg-white/95 text-[#18181B] shadow-[0_4px_14px_rgba(24,24,27,0.10)] active:scale-95 transition cursor-pointer"
          >
            <Menu className="size-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => router.push("/")}
            aria-label="홈으로 이동"
            className="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#E2E2DA] bg-white/95 text-[#1A9E7A] shadow-[0_4px_14px_rgba(24,24,27,0.10)] active:scale-95 transition cursor-pointer"
          >
            <Compass className="size-5" />
          </button>
        )}

        <div className="min-w-0 flex-1 h-11 rounded-[22px] border border-[#E2E2DA] bg-white/95 px-4 shadow-[0_4px_14px_rgba(24,24,27,0.10)] flex flex-col justify-center">
          <h1 className="truncate text-[15px] font-black tracking-tight text-[#18181B] leading-tight">
            {cleanTitle}
          </h1>
          <p className="truncate text-[11px] font-medium text-[#5F5F66] leading-snug">
            {mobileShortPeriod} · {memberCountDisplay}명
          </p>
        </div>

        {isMember && !readOnly ? (
          <TripManageMenu
            trip={trip}
            currentUserId={currentUser?.id}
            buttonClassName="flex size-11 shrink-0 items-center justify-center rounded-full border border-[#E2E2DA] bg-white/95 text-[#18181B] shadow-[0_4px_14px_rgba(24,24,27,0.10)] hover:bg-white cursor-pointer"
            onTripUpdated={async (updated) => {
              const datesChanged =
                updated.startDate !== trip.startDate ||
                updated.endDate !== trip.endDate
              const codeChanged = updated.inviteCode !== trip.inviteCode
              setTrip(updated)
              if (datesChanged) {
                try {
                  const refreshed = await tripService.getItinerary(updated.id)
                  setItinerary(refreshed)
                  setActiveDay((prev) =>
                    Math.min(prev, Math.max(1, refreshed.totalDays))
                  )
                } catch { }
              }
              if (codeChanged) {
                router.replace(`/trips/${updated.inviteCode}`)
              }
            }}
            onTripRemoved={() => {
              router.push("/dashboard")
            }}
          />
        ) : isUnauthenticatedGuest ? (
          <button
            type="button"
            onClick={() =>
              router.push(
                `/login?redirect=${encodeURIComponent(`/trips/${trip.inviteCode || tripId}`)}`
              )
            }
            className="h-11 shrink-0 whitespace-nowrap rounded-full bg-[#1A9E7A] px-3.5 text-xs font-extrabold text-white shadow-[0_4px_14px_rgba(24,24,27,0.14)] cursor-pointer"
          >
            로그인
          </button>
        ) : isNonMemberLoggedIn ? (
          <button
            type="button"
            disabled={isJoining}
            onClick={handleJoinTrip}
            className="h-11 shrink-0 whitespace-nowrap inline-flex items-center gap-1 rounded-full bg-[#1A9E7A] px-3.5 text-xs font-extrabold text-white shadow-[0_4px_14px_rgba(24,24,27,0.14)] disabled:opacity-50 cursor-pointer"
          >
            {isJoining ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
            <span>참여</span>
          </button>
        ) : null}
      </div>

      {/* 2줄: 일정/기록 전환 + 접속자 아바타·공유 */}
      {isMember && !readOnly && (
        <div className="pointer-events-auto flex items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="모바일 여행 보기 모드"
            className="inline-flex items-center gap-1 rounded-2xl border border-[#E2E2DA] bg-white/95 p-1 shadow-[0_4px_14px_rgba(24,24,27,0.08)]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeMainTab === "schedule"}
              onClick={() => handleSwitchMainTab("schedule")}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3 text-[13px] font-black whitespace-nowrap transition cursor-pointer ${activeMainTab === "schedule"
                  ? "bg-[#E9F6F0] text-[#0F7659]"
                  : "text-[#5F5F66]"
                }`}
            >
              <MapIcon className="size-3.5 shrink-0" />
              <span>일정</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeMainTab === "record"}
              onClick={() => handleSwitchMainTab("record")}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3 text-[13px] font-black whitespace-nowrap transition cursor-pointer ${activeMainTab === "record"
                  ? "bg-[#E9F6F0] text-[#0F7659]"
                  : "text-[#5F5F66]"
                }`}
            >
              <BookOpen className="size-3.5 shrink-0" />
              <span>기록</span>
            </button>
          </div>

          <div className="shrink-0">
            <MembersBox
              tripId={trip.id}
              inviteCode={trip.inviteCode}
              createdById={trip.createdById}
              createdByName={trip.createdByName}
              readOnly={isGuest}
              currentUser={currentUser}
              currentUserRole={currentUserRole}
              members={trip.members}
              onCopySuccess={(msg) => showToast(msg, "success")}
            />
          </div>
        </div>
      )}
    </div>
  )

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#F8F8F6]">
      {/* 우측 메인 작업 영역 (좌측 사이드바는 로그인 유저 대상 WorkspaceAppShell에서 풀높이로 고정 제공) */}
      <div className="relative flex-1 flex flex-col h-dvh min-w-0 overflow-hidden">
        {/* 모바일 기록 탭용 고정 2줄 헤더 */}
        {activeMainTab === "record" && mobileHeaderNode}

        {/* 데스크톱 상단 헤더 (lg 이상 전용) */}
        <header
          className={`hidden lg:flex relative h-20 shrink-0 items-center justify-between border-b border-[#E2E2DA] bg-white pr-5 sm:pr-7 shadow-2xs z-40 ${isGuest ? "pl-5 sm:pl-7" : "pl-7"
            }`}
        >
          <div className="flex items-center gap-3.5 min-w-0">
            {isGuest && (
              <button
                type="button"
                onClick={() => router.push("/")}
                className="flex items-center gap-2 pr-3 border-r border-[#E2E2DA] shrink-0 cursor-pointer"
              >
                <span className="flex size-9 items-center justify-center rounded-[50%_50%_50%_4px] bg-[#1A9E7A] text-white shadow-xs">
                  <Compass className="size-4.5" />
                </span>
                <span className="hidden sm:inline text-base font-black tracking-tight text-[#18181B]">
                  WanderMap
                </span>
              </button>
            )}

            {/* WanderMap 고유 목적지 배지 & 큼직한 일정 제목 */}
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <div className="shrink-0 flex items-center gap-1.5 rounded-2xl border border-[#1A9E7A]/30 bg-[#F7F7F2] px-3.5 py-1.5 shadow-2xs">
                <span className="flex size-5 items-center justify-center rounded-[50%_50%_50%_2px] bg-[#1A9E7A] text-white">
                  <MapPin className="size-3" />
                </span>
                <span className="text-sm sm:text-[15px] font-black tracking-tight text-[#18181B]">
                  {trip.destination}
                </span>
              </div>

              <h1 className="truncate text-xl sm:text-2xl font-black tracking-tight text-[#18181B]">
                {cleanTitle}
              </h1>
            </div>

            {/* 큼직하고 선명한 여행 기간 표시 */}
            <div className="hidden xl:flex items-center gap-2 rounded-2xl bg-[#F8F8F6] border border-[#E2E2DA] px-4 py-2 shrink-0">
              <Calendar className="size-4 text-[#1A9E7A] shrink-0" />
              <span className="text-sm sm:text-[15px] font-extrabold text-[#27272A]">
                {periodInfo.rangeText}
              </span>
              {periodInfo.nightsText && (
                <span className="px-2 py-0.5 rounded-lg bg-[#EDFAF4] text-[#1A9E7A] text-xs font-extrabold">
                  {periodInfo.nightsText}
                </span>
              )}
            </div>
          </div>

          {/* 우측 상단 컨트롤: [일정|기록] 전환과 [접속자·공유] 영역을 명확히 분리 */}
          <div className="flex items-center gap-4 shrink-0">
            {isMember && !readOnly && (
              <>
                {/* 선택 탭만 아이콘 + 큰 글씨로 펼쳐지고 비선택 탭은 아이콘만 접히는 전환 컨트롤 */}
                <div
                  role="tablist"
                  aria-label="여행 보기 모드"
                  className="inline-flex items-center gap-1 rounded-2xl border border-[#E2E2DA] bg-[#F4F4F0] p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeMainTab === "schedule"}
                    aria-label="일정 보기"
                    title="일정"
                    onClick={() => handleSwitchMainTab("schedule")}
                    className={`inline-flex items-center justify-center rounded-xl transition-all duration-300 ease-out cursor-pointer ${activeMainTab === "schedule"
                        ? "bg-white px-3.5 py-1.5 text-[#18181B] shadow-xs"
                        : "px-2.5 py-1.5 text-[#71717A] hover:text-[#18181B]"
                      }`}
                  >
                    <MapIcon
                      className={`shrink-0 transition-all duration-300 ${activeMainTab === "schedule"
                          ? "size-4 text-[#1A9E7A]"
                          : "size-4 text-[#71717A]"
                        }`}
                    />
                    <span
                      className={`overflow-hidden whitespace-nowrap font-black tracking-tight transition-all duration-300 ease-out ${activeMainTab === "schedule"
                          ? "ml-1.5 max-w-[48px] opacity-100 text-sm"
                          : "ml-0 max-w-0 opacity-0 text-sm"
                        }`}
                    >
                      일정
                    </span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeMainTab === "record"}
                    aria-label="기록 보기"
                    title="기록"
                    onClick={() => handleSwitchMainTab("record")}
                    className={`inline-flex items-center justify-center rounded-xl transition-all duration-300 ease-out cursor-pointer ${activeMainTab === "record"
                        ? "bg-white px-3.5 py-1.5 text-[#18181B] shadow-xs"
                        : "px-2.5 py-1.5 text-[#71717A] hover:text-[#18181B]"
                      }`}
                  >
                    <BookOpen
                      className={`shrink-0 transition-all duration-300 ${activeMainTab === "record"
                          ? "size-4 text-[#1A9E7A]"
                          : "size-4 text-[#71717A]"
                        }`}
                    />
                    <span
                      className={`overflow-hidden whitespace-nowrap font-black tracking-tight transition-all duration-300 ease-out ${activeMainTab === "record"
                          ? "ml-1.5 max-w-[48px] opacity-100 text-sm"
                          : "ml-0 max-w-0 opacity-0 text-sm"
                        }`}
                    >
                      기록
                    </span>
                  </button>
                </div>

                <div className="h-5 w-px bg-[#E2E2DA] hidden sm:block" aria-hidden />

                <MembersBox
                  tripId={trip.id}
                  inviteCode={trip.inviteCode}
                  createdById={trip.createdById}
                  createdByName={trip.createdByName}
                  readOnly={isGuest}
                  currentUser={currentUser}
                  currentUserRole={currentUserRole}
                  members={trip.members}
                  onCopySuccess={(msg) => showToast(msg, "success")}
                />

                <TripManageMenu
                  trip={trip}
                  currentUserId={currentUser?.id}
                  onTripUpdated={async (updated) => {
                    const datesChanged =
                      updated.startDate !== trip.startDate ||
                      updated.endDate !== trip.endDate
                    const codeChanged = updated.inviteCode !== trip.inviteCode
                    setTrip(updated)
                    if (datesChanged) {
                      try {
                        const refreshed = await tripService.getItinerary(updated.id)
                        setItinerary(refreshed)
                        setActiveDay((prev) =>
                          Math.min(prev, Math.max(1, refreshed.totalDays))
                        )
                      } catch {
                        // 무시
                      }
                    }
                    if (codeChanged) {
                      router.replace(`/trips/${updated.inviteCode}`)
                    }
                  }}
                  onTripRemoved={() => {
                    router.push("/dashboard")
                  }}
                />
              </>
            )}

            {isUnauthenticatedGuest ? (
              <button
                type="button"
                onClick={() =>
                  router.push(
                    `/login?redirect=${encodeURIComponent(
                      `/trips/${trip.inviteCode || tripId}`
                    )}`
                  )
                }
                className="rounded-xl bg-[#1A9E7A] px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-[#158063] transition shadow-xs cursor-pointer"
              >
                로그인하고 함께 편집
              </button>
            ) : isNonMemberLoggedIn ? (
              <button
                type="button"
                disabled={isJoining}
                onClick={handleJoinTrip}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A9E7A] px-4 py-2 text-xs sm:text-sm font-extrabold text-white hover:bg-[#158063] disabled:opacity-50 transition shadow-xs cursor-pointer"
              >
                {isJoining ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <UserPlus className="size-4" />
                )}
                <span>이 여행에 참여하기</span>
              </button>
            ) : null}
          </div>
        </header>

        {/* 메인 2단 레이아웃(데스크톱) + 전체화면 지도/바텀시트(모바일): CSS hidden으로 유지해 MapView 재마운트 0회 보장 */}
        <main
          className={
            activeMainTab === "schedule"
              ? "relative flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[1fr_440px] lg:gap-4 lg:p-4 overflow-hidden bg-[#F8F8F6]"
              : "hidden"
          }
        >
          {/* 모바일 일정 탭 전용 지도 위 2줄 플로팅 헤더 */}
          {activeMainTab === "schedule" && mobileHeaderNode}

          {/* 좌측(중앙) 영역: 모바일은 100dvh 전체화면 지도, 데스크톱은 2단 좌측 지도 */}
          <div className="relative flex-1 h-full min-h-0 lg:rounded-2xl lg:border lg:border-[#E2E2DA] bg-white lg:shadow-xs overflow-hidden">
            <MapView
              places={places}
              activeId={selectedPlace?.id || activeId}
              onSelect={handleSelectPlaceFromMap}
              destination={trip.destination}
              activeDay={activeDay}
              dayDate={currentDayObj?.date}
              readOnly={isGuest}
              fitBoundsPadding={mobileFitBoundsPadding}
              panToActiveOnChange={
                isMobileViewport &&
                typeof mobileSnapPoint === "number" &&
                mobileSnapPoint <= 0.36
              }
              onOpenAddModalWithPlace={(searched: PlaceSearchItem) => {
                setModalInitialPlace(searched)
                setIsAddPlaceModalOpen(true)
              }}
            />

            {/* 로그인한 비멤버에게만 표시되는 하단 플로팅 초대 바 (닫아도 상단 '이 여행에 참여하기' 버튼 유지) */}
            {isNonMemberLoggedIn && !isInviteBarDismissed && (
              <div className="pointer-events-auto absolute inset-x-4 bottom-5 z-20 mx-auto max-w-lg rounded-2xl border border-[#CBE7D9] bg-white/95 px-4 py-3 shadow-[0_16px_40px_rgba(24,24,27,0.14)] backdrop-blur-xs animate-in fade-in slide-in-from-bottom-2 duration-200">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar
                      profileImage={sharedOwner?.profileImage}
                      nickname={sharedOwner?.nickname || trip.createdByName}
                      size="sm"
                      className="!size-8 text-base shrink-0"
                    />
                    <p className="truncate text-xs sm:text-sm font-bold text-[#18181B]">
                      <span className="font-black text-[#148466]">
                        {sharedOwner?.nickname || trip.createdByName}
                      </span>
                      님이 &apos;{cleanTitle}&apos;에 초대했어요
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isJoining}
                      onClick={handleJoinTrip}
                      className="inline-flex items-center gap-1 rounded-xl bg-[#1A9E7A] px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-[#158063] disabled:opacity-50 transition cursor-pointer"
                    >
                      {isJoining ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <UserPlus className="size-3.5" />
                      )}
                      <span>참여하기</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsInviteBarDismissed(true)}
                      aria-label="초대 배너 닫기"
                      className="rounded-lg p-1.5 text-[#8A8A93] hover:bg-zinc-100 hover:text-[#18181B] transition cursor-pointer"
                    >
                      <X className="size-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 데스크톱 우측 컬럼: 장소 선택 시 같은 컨테이너 안에서 상세 [장소 정보 | 기록] 뷰로 부드럽게 슬라이드 전환 */}
          <div className="hidden lg:flex flex-col h-full min-h-0 overflow-hidden">
            <ItineraryTimeline
              places={places}
              activeId={selectedPlace?.id || activeId}
              activeDay={activeDay}
              onChangeDay={handleChangeDay}
              dayDate={currentDayObj?.date}
              isDetailViewOpen={isDetailViewOpen}
              detailTab={detailTab}
              onChangeDetailTab={setDetailTab}
              onSelectPlace={handleSelectPlaceFromList}
              onCloseDetailView={() => setIsDetailViewOpen(false)}
              onVote={handleVote}
              onOpenAddPlaceModal={() => {
                setModalInitialPlace(null)
                setIsAddPlaceModalOpen(true)
              }}
              onAddPlaceSubmit={handleAddPlaceSubmit}
              onUpdatePlaceDiary={handleUpdatePlaceDiary}
              onMovePlaceToDay={handleMovePlaceToDay}
              onDeletePlace={handleDeletePlace}
              expenseSummary={expenseSummary}
              tripMembers={trip.members}
              currentUserId={currentUser?.id}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              readOnly={isGuest}
              guestMode={isUnauthenticatedGuest ? "unauthenticated" : isNonMemberLoggedIn ? "non-member" : null}
              isJoining={isJoining}
              onGuestLogin={() =>
                router.push(
                  `/login?redirect=${encodeURIComponent(`/trips/${trip.inviteCode || tripId}`)}`
                )
              }
              onGuestJoin={handleJoinTrip}
              totalDays={totalDaysCount}
            />
          </div>

          {/* 모바일(< lg) 전용 3단계 일정 바텀 시트 (게스트 뷰도 읽기 전용으로 동일 시트 공유) */}
          {isMobileViewport && activeMainTab === "schedule" && (
            <MobileScheduleSheet
              open={true}
              snapPoint={mobileSnapPoint}
              onSnapPointChange={setMobileSnapPoint}
              itineraryDays={itinerary?.days || []}
              onHighlightPlace={(id) => setActiveId(id)}
              dayDistanceSummary={computeTotalDistanceLabel(places)}
              placeDistanceLabels={computeLegDistances(places)}
              places={places}
              activeId={selectedPlace?.id || activeId}
              activeDay={activeDay}
              onChangeDay={handleChangeDay}
              dayDate={currentDayObj?.date}
              isDetailViewOpen={isDetailViewOpen}
              detailTab={detailTab}
              onChangeDetailTab={setDetailTab}
              onSelectPlace={handleSelectPlaceFromList}
              onCloseDetailView={() => setIsDetailViewOpen(false)}
              onVote={handleVote}
              onOpenAddPlaceModal={() => {
                setModalInitialPlace(null)
                setIsAddPlaceModalOpen(true)
              }}
              onAddPlaceSubmit={handleAddPlaceSubmit}
              onUpdatePlaceDiary={handleUpdatePlaceDiary}
              onMovePlaceToDay={handleMovePlaceToDay}
              onDeletePlace={handleDeletePlace}
              expenseSummary={expenseSummary}
              tripMembers={trip.members}
              currentUserId={currentUser?.id}
              onAddExpense={handleAddExpense}
              onDeleteExpense={handleDeleteExpense}
              readOnly={isGuest}
              guestMode={isUnauthenticatedGuest ? "unauthenticated" : isNonMemberLoggedIn ? "non-member" : null}
              isJoining={isJoining}
              onGuestLogin={() =>
                router.push(
                  `/login?redirect=${encodeURIComponent(`/trips/${trip.inviteCode || tripId}`)}`
                )
              }
              onGuestJoin={handleJoinTrip}
              totalDays={totalDaysCount}
            />
          )}
        </main>

        {/* 기록 & 정산 뷰 (같은 페이지 내 즉시 전환, 게스트 직접 접근 시 잠금 안내) */}
        {activeMainTab === "record" &&
          (isMember && !readOnly ? (
            <TripRecordView
              tripId={trip.id}
              tripTitle={cleanTitle}
              destination={trip.destination}
              dateRangeLabel={periodInfo.rangeText}
              members={trip.members || []}
              currentUserId={currentUser?.id}
              itinerary={itinerary}
              expenseSummary={expenseSummary}
              settlement={settlement}
              diaryMemo={trip.diaryMemo || ""}
              diaryFont={trip.diaryFont}
              defaultUserFont={currentUser?.recordFont}
              diaryUpdatedAt={trip.diaryUpdatedAt}
              onUpdateExpense={handleUpdateExpense}
              onDeleteExpense={handleDeleteExpense}
              onSaveDiary={handleSaveTripDiary}
              onChangeDiaryFont={handleChangeTripDiaryFont}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center bg-[#F8F8F6] p-6">
              <div className="w-full max-w-md">
                <GuestLockNotice
                  mode={isNonMemberLoggedIn ? "non-member" : "unauthenticated"}
                  isJoining={isJoining}
                  onLogin={() =>
                    router.push(
                      `/login?redirect=${encodeURIComponent(`/trips/${trip.inviteCode || tripId}`)}`
                    )
                  }
                  onJoin={handleJoinTrip}
                  message="여행에 참여하면 기록과 정산 내역을 볼 수 있어요"
                  subMessage="지출 내역, 정산 결과, 장소별 메모와 사진은 참여한 멤버에게만 공개됩니다."
                />
              </div>
            </div>
          ))}
      </div>

      <AddPlaceModal
        open={isAddPlaceModalOpen}
        onClose={() => {
          setIsAddPlaceModalOpen(false)
          setModalInitialPlace(null)
        }}
        defaultDay={activeDay}
        totalDays={totalDaysCount}
        destination={trip.destination}
        itinerary={itinerary}
        initialPlace={modalInitialPlace}
        onSubmit={handleAddPlaceSubmit}
      />
    </div>
  )
}
