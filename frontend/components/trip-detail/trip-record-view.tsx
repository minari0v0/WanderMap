"use client"

import React, { useMemo, useRef, useState } from "react"
import {
  AlertTriangle,
  BookOpenText,
  Calendar,
  Check,
  ReceiptText,
  Trash2,
  Users,
  X,
} from "lucide-react"
import type {
  ExpenseItem,
  TripExpenseSummaryResponse,
  TripItineraryResponse,
  TripMemberItem,
  TripSettlementResponse,
  UpdateExpensePayload,
} from "@/lib/trip-service"
import { formatMoney } from "@/components/trip-detail/day-expense-bar"
import {
  TripDiaryEditor,
  extractDiaryHeadings,
  type DiaryHeading,
} from "@/components/trip-detail/trip-diary-editor"
import { UserAvatar } from "@/components/ui/user-avatar"
import { showConfirm, showToast } from "@/components/ui/system-alert"

export interface TripRecordViewProps {
  tripId: number
  tripTitle: string
  destination: string
  dateRangeLabel: string
  members: TripMemberItem[]
  currentUserId?: number
  itinerary: TripItineraryResponse | null
  expenseSummary: TripExpenseSummaryResponse | null
  settlement: TripSettlementResponse | null
  diaryMemo: string
  diaryUpdatedAt?: string | null
  onUpdateExpense: (expenseId: number, payload: UpdateExpensePayload) => Promise<void>
  onDeleteExpense: (expenseId: number) => Promise<void>
  onSaveDiary: (payload: {
    diaryMemo: string
    baseUpdatedAt?: string | null
    force?: boolean
  }) => Promise<{ diaryMemo?: string | null; diaryUpdatedAt?: string | null }>
}

interface PlaceExpenseGroup {
  key: string
  itineraryPlaceId: number | null
  visitOrder: number | null
  placeName: string
  items: ExpenseItem[]
  totalsByCurrency: Record<string, number>
}

interface PersonDayBucket {
  dayNumber: number
  date: string
  totalsByCurrency: Record<string, number>
  items: ExpenseItem[]
}

interface PersonExpenseBoard {
  key: string
  kind: "MEMBER" | "SHARED" | "UNSPECIFIED"
  userId?: number | null
  name: string
  profileImage?: string | null
  isSelf: boolean
  totalsByCurrency: Record<string, number>
  days: PersonDayBucket[]
  itemCount: number
}

function formatTotalsMap(totals?: Record<string, number>, fallback = 0): string {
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
  return formatMoney(fallback, "KRW")
}

export function TripRecordView({
  tripId,
  tripTitle,
  destination,
  dateRangeLabel,
  members,
  currentUserId,
  itinerary,
  expenseSummary,
  settlement,
  diaryMemo,
  diaryUpdatedAt,
  onUpdateExpense,
  onDeleteExpense,
  onSaveDiary,
}: TripRecordViewProps) {
  const [activeSection, setActiveSection] = useState<"expense" | "diary">("expense")
  const [diaryHeadings, setDiaryHeadings] = useState<DiaryHeading[]>(() =>
    extractDiaryHeadings(diaryMemo)
  )
  const [listViewMode, setListViewMode] = useState<"person" | "day">("person")
  const [focusedPersonKey, setFocusedPersonKey] = useState<string | null>(null)
  const [expandedExpenseId, setExpandedExpenseId] = useState<number | null>(null)
  const [updatingExpenseId, setUpdatingExpenseId] = useState<number | null>(null)
  const [deletingExpenseId, setDeletingExpenseId] = useState<number | null>(null)

  const rowRefs = useRef<Record<number, HTMLLIElement | null>>({})

  const memberById = useMemo(() => {
    const map = new Map<number, TripMemberItem>()
    for (const m of members) {
      map.set(m.id, m)
    }
    return map
  }, [members])

  const placeMetaById = useMemo(() => {
    const map = new Map<number, { name: string; order: number; dayNumber: number }>()
    for (const day of itinerary?.days || []) {
      for (let i = 0; i < day.places.length; i++) {
        const p = day.places[i]
        map.set(p.id, {
          name: p.name,
          order: p.visitOrder || i + 1,
          dayNumber: day.dayNumber,
        })
      }
    }
    return map
  }, [itinerary])

  const dayDateMap = useMemo(() => {
    const map = new Map<number, string>()
    for (const day of itinerary?.days || []) {
      if (day.date) map.set(day.dayNumber, day.date)
    }
    return map
  }, [itinerary])

  const allExpenses = useMemo(
    () => (expenseSummary?.days || []).flatMap((d) => d.items),
    [expenseSummary]
  )

  const unspecifiedCount = useMemo(
    () =>
      allExpenses.filter(
        (e) => (e.payerType || "UNSPECIFIED").toUpperCase() === "UNSPECIFIED"
      ).length,
    [allExpenses]
  )

  const overallTotalText = useMemo(
    () => formatTotalsMap(expenseSummary?.tripTotalsByCurrency, expenseSummary?.tripTotalAmount ?? 0),
    [expenseSummary]
  )

  // 사람별 × 일자별 보드 데이터
  const personBoards = useMemo<PersonExpenseBoard[]>(() => {
    const boardMap = new Map<
      string,
      {
        kind: "MEMBER" | "SHARED" | "UNSPECIFIED"
        userId?: number | null
        name: string
        profileImage?: string | null
        isSelf: boolean
        totalsByCurrency: Record<string, number>
        dayItems: Map<number, ExpenseItem[]>
        itemCount: number
      }
    >()

    for (const m of members) {
      const key = `U:${m.id}`
      boardMap.set(key, {
        kind: "MEMBER",
        userId: m.id,
        name: m.nickname,
        profileImage: m.profileImage,
        isSelf: Boolean(currentUserId && m.id === currentUserId),
        totalsByCurrency: {},
        dayItems: new Map(),
        itemCount: 0,
      })
    }

    for (const item of allExpenses) {
      const pType = (item.payerType || "UNSPECIFIED").toUpperCase()
      let key: string
      if (pType === "SHARED") {
        key = "SHARED"
        if (!boardMap.has(key)) {
          boardMap.set(key, {
            kind: "SHARED",
            name: "우리(공통)",
            isSelf: false,
            totalsByCurrency: {},
            dayItems: new Map(),
            itemCount: 0,
          })
        }
      } else if (pType === "MEMBER") {
        key = item.payerUserId != null ? `U:${item.payerUserId}` : `N:${item.payerLabel || "멤버"}`
        if (!boardMap.has(key)) {
          const mem = item.payerUserId != null ? memberById.get(item.payerUserId) : undefined
          boardMap.set(key, {
            kind: "MEMBER",
            userId: item.payerUserId,
            name: mem?.nickname || item.payerLabel || "멤버",
            profileImage: mem?.profileImage || null,
            isSelf: Boolean(currentUserId && item.payerUserId === currentUserId),
            totalsByCurrency: {},
            dayItems: new Map(),
            itemCount: 0,
          })
        }
      } else {
        key = "UNSPECIFIED"
        if (!boardMap.has(key)) {
          boardMap.set(key, {
            kind: "UNSPECIFIED",
            name: "결제자 미지정",
            isSelf: false,
            totalsByCurrency: {},
            dayItems: new Map(),
            itemCount: 0,
          })
        }
      }

      const board = boardMap.get(key)!
      const cur = (item.currency || "KRW").toUpperCase()
      board.totalsByCurrency[cur] = (board.totalsByCurrency[cur] || 0) + item.amount
      board.itemCount += 1
      const list = board.dayItems.get(item.dayNumber) || []
      list.push(item)
      board.dayItems.set(item.dayNumber, list)
    }

    return Array.from(boardMap.entries()).map(([key, b]) => {
      const days: PersonDayBucket[] = Array.from(b.dayItems.entries())
        .sort(([a], [c]) => a - c)
        .map(([dayNumber, items]) => {
          const totals: Record<string, number> = {}
          for (const it of items) {
            const cur = (it.currency || "KRW").toUpperCase()
            totals[cur] = (totals[cur] || 0) + it.amount
          }
          return {
            dayNumber,
            date: dayDateMap.get(dayNumber) || "",
            totalsByCurrency: totals,
            items,
          }
        })

      return {
        key,
        kind: b.kind,
        userId: b.userId,
        name: b.name,
        profileImage: b.profileImage,
        isSelf: b.isSelf,
        totalsByCurrency: b.totalsByCurrency,
        days,
        itemCount: b.itemCount,
      }
    })
  }, [allExpenses, members, memberById, currentUserId, dayDateMap])

  const visiblePersonBoards = useMemo(() => {
    if (!focusedPersonKey) return personBoards
    return personBoards.filter((b) => b.key === focusedPersonKey)
  }, [personBoards, focusedPersonKey])

  // 날짜별 세로 컬럼 보드 데이터
  const dayColumns = useMemo(() => {
    const days = expenseSummary?.days || []
    return days.map((day) => {
      const placeGroupsMap = new Map<string, PlaceExpenseGroup>()

      for (const item of day.items) {
        const pid = item.itineraryPlaceId ?? null
        const key = pid != null ? `P:${pid}` : "DIRECT"
        const meta = pid != null ? placeMetaById.get(pid) : null
        const group = placeGroupsMap.get(key) ?? {
          key,
          itineraryPlaceId: pid,
          visitOrder: item.placeVisitOrder ?? meta?.order ?? null,
          placeName: meta?.name ?? (pid != null ? item.title.split(" · ")[0] : "직접 입력"),
          items: [],
          totalsByCurrency: {},
        }
        group.items.push(item)
        const cur = (item.currency || "KRW").toUpperCase()
        group.totalsByCurrency[cur] = (group.totalsByCurrency[cur] || 0) + item.amount
        placeGroupsMap.set(key, group)
      }

      const groups = Array.from(placeGroupsMap.values()).sort((a, b) => {
        if (a.itineraryPlaceId != null && b.itineraryPlaceId == null) return -1
        if (a.itineraryPlaceId == null && b.itineraryPlaceId != null) return 1
        return (a.visitOrder ?? 999) - (b.visitOrder ?? 999)
      })

      return {
        dayNumber: day.dayNumber,
        date: dayDateMap.get(day.dayNumber) || "",
        totalsByCurrency: day.totalsByCurrency,
        totalAmount: day.totalAmount,
        itemCount: day.items.length,
        groups,
      }
    })
  }, [expenseSummary, placeMetaById, dayDateMap])

  function handleJumpToFirstUnspecified() {
    const first = allExpenses.find(
      (e) => (e.payerType || "UNSPECIFIED").toUpperCase() === "UNSPECIFIED"
    )
    if (!first) return
    setFocusedPersonKey(null)
    setExpandedExpenseId(first.id)
    setTimeout(() => {
      const el = rowRefs.current[first.id]
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" })
      }
    }, 40)
  }

  async function handleAssignPayer(
    item: ExpenseItem,
    payerType: "MEMBER" | "SHARED",
    member?: TripMemberItem
  ) {
    // 이미 선택된 결제자(멤버 또는 우리)를 다시 누르면 미지정(UNSPECIFIED)으로 되돌림
    const isAlreadySelected =
      (payerType === "SHARED" && item.payerType === "SHARED") ||
      (payerType === "MEMBER" &&
        item.payerType === "MEMBER" &&
        member != null &&
        item.payerUserId === member.id)

    setUpdatingExpenseId(item.id)
    try {
      const payload: UpdateExpensePayload = isAlreadySelected
        ? { payerType: "UNSPECIFIED", payerUserId: null, payerName: null }
        : payerType === "SHARED"
          ? { payerType: "SHARED", payerUserId: null, payerName: "우리" }
          : {
              payerType: "MEMBER",
              payerUserId: member?.id ?? null,
              payerName: member?.nickname ?? null,
            }
      await onUpdateExpense(item.id, payload)
    } catch {
      showToast("결제자 변경에 실패했습니다.", "error")
    } finally {
      setUpdatingExpenseId(null)
    }
  }

  async function handleToggleParticipant(item: ExpenseItem, targetUserId: number) {
    const currentParticipants =
      item.participantUserIds && item.participantUserIds.length > 0
        ? item.participantUserIds
        : members.map((m) => m.id)

    const exists = currentParticipants.includes(targetUserId)
    if (exists && currentParticipants.length <= 1) {
      showToast("분담 멤버는 최소 1명 이상이어야 합니다.", "warning")
      return
    }

    const nextParticipants = exists
      ? currentParticipants.filter((id) => id !== targetUserId)
      : [...currentParticipants, targetUserId]

    setUpdatingExpenseId(item.id)
    try {
      await onUpdateExpense(item.id, { participantUserIds: nextParticipants })
    } catch {
      showToast("분담 멤버 변경에 실패했습니다.", "error")
    } finally {
      setUpdatingExpenseId(null)
    }
  }

  function handleDelete(item: ExpenseItem) {
    const trimmed = (item.title || "이 지출").trim()
    const shortTitle = trimmed.length > 18 ? `${trimmed.slice(0, 18)}...` : trimmed

    showConfirm(
      `'${shortTitle}'을(를) 지울까요?`,
      async () => {
        setDeletingExpenseId(item.id)
        try {
          await onDeleteExpense(item.id)
          if (expandedExpenseId === item.id) {
            setExpandedExpenseId(null)
          }
        } catch {
          showToast("지출 삭제에 실패했습니다.", "error")
        } finally {
          setDeletingExpenseId(null)
        }
      },
      {
        title: "지출 삭제",
        confirmText: "삭제",
        cancelText: "취소",
        type: "warning",
      }
    )
  }

  function renderInlineExpenseEditor(item: ExpenseItem) {
    const participantIds =
      item.participantUserIds && item.participantUserIds.length > 0
        ? item.participantUserIds
        : members.map((m) => m.id)

    return (
      <div className="mt-1.5 rounded-2xl border border-[#E2E2DA] bg-[#FBFBF9] p-3 space-y-2.5 animate-in fade-in slide-in-from-top-1 duration-150">
        <div className="space-y-1.5">
          <p className="text-xs font-bold text-[#71717A]">
            결제자 <span className="font-medium text-[#A1A1AA]">(다시 누르면 미지정)</span>
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {members.map((m) => {
              const selected = item.payerType === "MEMBER" && item.payerUserId === m.id
              return (
                <button
                  key={`payer-${m.id}`}
                  type="button"
                  onClick={() => handleAssignPayer(item, "MEMBER", m)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    selected
                      ? "border-[#1A9E7A] bg-[#EDFAF4] text-[#148466]"
                      : "border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#1A9E7A]/60"
                  }`}
                >
                  <UserAvatar
                    profileImage={m.profileImage}
                    nickname={m.nickname}
                    size="sm"
                    className="!size-4.5 [&>span]:!text-[9px]"
                  />
                  <span>{m.nickname}</span>
                  {selected && <Check className="size-3" />}
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => handleAssignPayer(item, "SHARED")}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                item.payerType === "SHARED"
                  ? "border-[#1A9E7A] bg-[#EDFAF4] text-[#148466]"
                  : "border-[#E2E2DA] bg-white text-[#52525B] hover:border-[#1A9E7A]/60"
              }`}
            >
              <Users className="size-3 text-[#1A9E7A]" />
              <span>우리(공통)</span>
              {item.payerType === "SHARED" && <Check className="size-3" />}
            </button>
          </div>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[#E2E2DA]/70">
          <p className="text-xs font-bold text-[#71717A]">분담 멤버</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {members.map((m) => {
              const included = participantIds.includes(m.id)
              return (
                <button
                  key={`part-${m.id}`}
                  type="button"
                  onClick={() => handleToggleParticipant(item, m.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                    included
                      ? "border-[#1A9E7A]/50 bg-white text-[#18181B]"
                      : "border-dashed border-[#D4D4CE] bg-[#F4F4F0] text-[#A1A1AA] opacity-55 line-through"
                  }`}
                >
                  <UserAvatar
                    profileImage={m.profileImage}
                    nickname={m.nickname}
                    size="sm"
                    className={`!size-4.5 [&>span]:!text-[9px] ${included ? "" : "grayscale"}`}
                  />
                  <span>{m.nickname}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* 지출 삭제 독립 하단 영역 (분담 멤버와 명확히 분리) */}
        <div className="pt-2 border-t border-[#E2E2DA]/70 flex justify-end">
          <button
            type="button"
            disabled={deletingExpenseId === item.id}
            onClick={() => handleDelete(item)}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-40"
          >
            <Trash2 className="size-3.5" />
            <span>이 지출 삭제</span>
          </button>
        </div>
      </div>
    )
  }

  const sharedEntries = Object.entries(settlement?.sharedTotals || {}).filter(
    ([, v]) => Number(v) > 0
  )

  const tocHeadings = useMemo(
    () => diaryHeadings.filter((h) => h.level === 2 || h.level === 3),
    [diaryHeadings]
  )

  function handleScrollToHeading(headingId: string) {
    const el = document.getElementById(headingId)
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" })
    }
  }

  return (
    <div className="flex-1 overflow-y-auto bg-[#F8F8F6] px-4 py-6 sm:px-6">
      <div className="mx-auto w-full xl:grid xl:grid-cols-[1fr_minmax(0,1024px)_1fr] items-start">
        {/* 모바일·태블릿 가로 섹션 전환 바 */}
        <div className="mx-auto mb-5 flex xl:hidden w-full max-w-5xl items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveSection("expense")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-sm font-extrabold transition cursor-pointer ${
              activeSection === "expense"
                ? "border-[#8CC9C0] bg-[#EBF5F3] text-[#1D4B45]"
                : "border-[#E2E2DA] bg-white text-[#7A8583]"
            }`}
          >
            <ReceiptText className={`size-4 ${activeSection === "expense" ? "text-[#3B8E83]" : "text-[#9AA6A4]"}`} />
            <span>지출 내역</span>
            {unspecifiedCount > 0 && (
              <span className="size-1.5 rounded-full bg-amber-500" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveSection("diary")}
            className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl border px-3.5 py-2.5 text-sm font-extrabold transition cursor-pointer ${
              activeSection === "diary"
                ? "border-[#8CC9C0] bg-[#EBF5F3] text-[#1D4B45]"
                : "border-[#E2E2DA] bg-white text-[#7A8583]"
            }`}
          >
            <BookOpenText className={`size-4 ${activeSection === "diary" ? "text-[#3B8E83]" : "text-[#9AA6A4]"}`} />
            <span>여행 기록</span>
          </button>
        </div>

        {/* 데스크톱 좌측 보더리스 세로 레일 (파스텔 세이지-틸 톤) */}
        <div className="hidden xl:flex justify-end pr-8 sticky top-2">
          <aside className="w-[168px] flex flex-col">
            <div className="border-l-2 border-[#E3ECEA] space-y-1">
              <button
                type="button"
                onClick={() => setActiveSection("expense")}
                className={`group relative -ml-[2px] flex w-full items-center justify-between border-l-2 py-2.5 pl-4 pr-3 rounded-r-xl text-left text-[14px] transition cursor-pointer ${
                  activeSection === "expense"
                    ? "border-[#4CA69A] bg-[#EBF5F3]/90 font-extrabold text-[#1D4B45]"
                    : "border-transparent font-semibold text-[#7A8583] hover:border-[#B6D8D2] hover:bg-[#EBF5F3]/50 hover:text-[#2E5751]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <ReceiptText
                    className={`size-4 shrink-0 ${
                      activeSection === "expense"
                        ? "text-[#3B8E83]"
                        : "text-[#9AA6A4] group-hover:text-[#4CA69A]"
                    }`}
                  />
                  <span className="truncate">지출 내역</span>
                </span>
                {unspecifiedCount > 0 && (
                  <span
                    className="size-1.5 shrink-0 rounded-full bg-amber-500"
                    title={`결제자 미지정 ${unspecifiedCount}건`}
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveSection("diary")}
                className={`group relative -ml-[2px] flex w-full items-center justify-between border-l-2 py-2.5 pl-4 pr-3 rounded-r-xl text-left text-[14px] transition cursor-pointer ${
                  activeSection === "diary"
                    ? "border-[#4CA69A] bg-[#EBF5F3]/90 font-extrabold text-[#1D4B45]"
                    : "border-transparent font-semibold text-[#7A8583] hover:border-[#B6D8D2] hover:bg-[#EBF5F3]/50 hover:text-[#2E5751]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  <BookOpenText
                    className={`size-4 shrink-0 ${
                      activeSection === "diary"
                        ? "text-[#3B8E83]"
                        : "text-[#9AA6A4] group-hover:text-[#4CA69A]"
                    }`}
                  />
                  <span className="truncate">여행 기록</span>
                </span>
              </button>
            </div>

            {/* 여행 기록 본문 헤딩 바로가기 */}
            {activeSection === "diary" && tocHeadings.length > 0 && (
              <nav
                aria-label="여행 기록 바로가기"
                className="mt-3 ml-3 border-l border-[#DCE8E5] pl-3 space-y-0.5 max-h-[55vh] overflow-y-auto"
              >
                {tocHeadings.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => handleScrollToHeading(h.id)}
                    title={h.text}
                    className={`block w-full truncate rounded-lg py-1 text-left transition cursor-pointer hover:bg-[#EBF5F3]/70 hover:text-[#2B7A70] ${
                      h.level === 3
                        ? "pl-2.5 pr-1.5 text-[11.5px] font-medium text-[#8C9896]"
                        : "px-1.5 text-[12px] font-semibold text-[#556B67]"
                    }`}
                  >
                    {h.text}
                  </button>
                ))}
              </nav>
            )}
          </aside>
        </div>

        {/* 정중앙 실제 서비스 영역 */}
        <div className="mx-auto w-full max-w-5xl min-w-0 space-y-6">
        {activeSection === "diary" ? (
          <TripDiaryEditor
            tripId={tripId}
            tripTitle={tripTitle}
            destination={destination}
            dateRangeLabel={dateRangeLabel}
            diaryMemo={diaryMemo}
            diaryUpdatedAt={diaryUpdatedAt}
            itinerary={itinerary}
            expenseSummary={expenseSummary}
            onSave={onSaveDiary}
            onHeadingsChange={setDiaryHeadings}
          />
        ) : (
        <>
        {/* 1. 상단 전체 지출 요약 카드 */}
        <section className="rounded-3xl border border-[#E2E2DA] bg-white p-6 shadow-xs space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-[#8A8A93]">
                {dateRangeLabel} · {members.length}명
              </p>
              <h2 className="mt-1 flex flex-wrap items-baseline gap-2.5 text-2xl sm:text-[28px] font-black tracking-tight text-[#18181B] tabular-nums">
                <span className="text-base sm:text-lg font-extrabold text-[#71717A]">전체</span>
                <span>{overallTotalText}</span>
              </h2>
            </div>

            {unspecifiedCount > 0 && (
              <button
                type="button"
                onClick={handleJumpToFirstUnspecified}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-xl border border-amber-300/80 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-800 hover:bg-amber-100 transition cursor-pointer"
              >
                <AlertTriangle className="size-3.5 text-amber-600" />
                <span>결제자 미지정 {unspecifiedCount}건</span>
              </button>
            )}
          </div>

          {/* 멤버별 지출 총액 아바타 줄 (클릭 시 아래 내역 필터) */}
          <div className="flex flex-wrap items-start gap-4 pt-1">
            {personBoards
              .filter((b) => b.kind !== "UNSPECIFIED")
              .map((board) => {
                const isFocused = focusedPersonKey === board.key
                return (
                  <button
                    key={`top-${board.key}`}
                    type="button"
                    onClick={() => {
                      setListViewMode("person")
                      setFocusedPersonKey((prev) => (prev === board.key ? null : board.key))
                    }}
                    className={`flex flex-col items-center text-center min-w-[92px] rounded-2xl px-3 py-2.5 gap-1.5 transition cursor-pointer ${
                      isFocused
                        ? "bg-[#EDFAF4] ring-1 ring-[#1A9E7A]"
                        : "hover:bg-[#F8F8F6]"
                    } ${board.kind === "SHARED" ? "pl-5 border-l border-[#E2E2DA] rounded-l-none" : ""}`}
                  >
                    {board.kind === "SHARED" ? (
                      <span className="flex size-12 items-center justify-center rounded-full bg-[#EDFAF4] border-2 border-white text-[#1A9E7A] shadow-sm ring-1 ring-[#1A9E7A]/30">
                        <Users className="size-5" />
                      </span>
                    ) : (
                      <UserAvatar
                        profileImage={board.profileImage}
                        nickname={board.name}
                        size="md"
                        className="border-2 border-white shadow-sm ring-1 ring-[#E2E2DA]"
                      />
                    )}
                    <span className="text-xs font-bold text-[#3F3F46] truncate max-w-[104px]">
                      {board.name}
                      {board.isSelf ? "(나)" : ""}
                    </span>
                    <span className="text-sm font-black text-[#18181B] tabular-nums">
                      {formatTotalsMap(board.totalsByCurrency, 0)}
                    </span>
                    {board.kind === "SHARED" && sharedEntries.length > 0 && (
                      <span className="rounded-full bg-[#EDFAF4] px-2.5 py-0.5 text-[11px] font-extrabold text-[#148466] tabular-nums">
                        1/N · {formatTotalsMap(settlement?.sharedPerPerson)}
                      </span>
                    )}
                  </button>
                )
              })}
          </div>
        </section>

        {/* 2. 하단 지출 내역 보드 헤더 ([ 사람별 | 날짜별 ]) */}
        <div className="flex items-center justify-between gap-3 px-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-extrabold text-[#52525B]">
              {listViewMode === "person" ? "사람별 지출 내역" : "날짜별 지출 내역"}
            </h3>
            {focusedPersonKey && listViewMode === "person" && (
              <button
                type="button"
                onClick={() => setFocusedPersonKey(null)}
                className="inline-flex items-center gap-1 rounded-full bg-[#EDFAF4] px-2.5 py-0.5 text-xs font-bold text-[#148466] hover:bg-[#DCF4E8] transition cursor-pointer"
              >
                <span>전체 보기</span>
                <X className="size-3" />
              </button>
            )}
          </div>

          <div className="inline-flex rounded-xl border border-[#E2E2DA] bg-white p-1 shadow-2xs">
            <button
              type="button"
              onClick={() => setListViewMode("person")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                listViewMode === "person"
                  ? "bg-[#EBF5F3] text-[#1D4B45] ring-1 ring-[#8CC9C0]/55"
                  : "text-[#7A8583] hover:text-[#1D4B45]"
              }`}
            >
              <Users className={`size-3.5 ${listViewMode === "person" ? "text-[#3B8E83]" : ""}`} />
              <span>사람별</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setListViewMode("day")
                setFocusedPersonKey(null)
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-extrabold transition cursor-pointer ${
                listViewMode === "day"
                  ? "bg-[#EBF5F3] text-[#1D4B45] ring-1 ring-[#8CC9C0]/55"
                  : "text-[#7A8583] hover:text-[#1D4B45]"
              }`}
            >
              <Calendar className={`size-3.5 ${listViewMode === "day" ? "text-[#3B8E83]" : ""}`} />
              <span>날짜별</span>
            </button>
          </div>
        </div>

        {/* 3-A. 사람별 × 날짜별 깔끔한 카드 보드 */}
        {listViewMode === "person" ? (
          allExpenses.length === 0 ? (
            <div className="rounded-3xl border border-[#E2E2DA] bg-white p-10 text-center text-sm font-medium text-[#8A8A93]">
              아직 기록된 지출 내역이 없습니다.
            </div>
          ) : (
            <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
              {visiblePersonBoards.map((board) => (
                <div
                  key={board.key}
                  className={`rounded-3xl border bg-white overflow-hidden shadow-xs ${
                    board.kind === "UNSPECIFIED"
                      ? "border-amber-300/90"
                      : "border-[#E2E2DA]"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between gap-3 px-4 py-3.5 border-b ${
                      board.kind === "UNSPECIFIED"
                        ? "border-amber-200/80 bg-amber-50/40"
                        : "border-[#F0F0EA]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {board.kind === "SHARED" ? (
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#EDFAF4] text-[#1A9E7A]">
                          <Users className="size-4" />
                        </span>
                      ) : board.kind === "UNSPECIFIED" ? (
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                          <AlertTriangle className="size-4" />
                        </span>
                      ) : (
                        <UserAvatar
                          profileImage={board.profileImage}
                          nickname={board.name}
                          size="sm"
                          className="!size-8 [&>span]:!text-[15px] ring-1 ring-[#E2E2DA]"
                        />
                      )}
                      <span className="text-[15px] font-extrabold text-[#18181B] truncate">
                        {board.name}
                        {board.isSelf ? "(나)" : ""}
                      </span>
                    </div>

                    <span className="text-[15px] font-black text-[#18181B] tabular-nums shrink-0">
                      {formatTotalsMap(board.totalsByCurrency, 0)}
                    </span>
                  </div>

                  <div className="divide-y divide-[#F4F4F0]">
                    {board.days.length === 0 ? (
                      <p className="py-6 text-center text-xs font-medium text-[#A1A1AA]">
                        지출 내역 없음
                      </p>
                    ) : (
                      board.days.map((dayBucket) => (
                        <div key={dayBucket.dayNumber} className="px-4 py-3 space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold text-[#148466]">
                              Day {dayBucket.dayNumber}
                            </span>
                            {dayBucket.items.length > 1 && (
                              <span className="font-semibold text-[#8A8A93] tabular-nums">
                                {formatTotalsMap(dayBucket.totalsByCurrency)}
                              </span>
                            )}
                          </div>

                          <ul className="space-y-0.5">
                            {dayBucket.items.map((item) => {
                              const isExpanded = expandedExpenseId === item.id
                              const linkedOrder =
                                item.itineraryPlaceId != null
                                  ? (item.placeVisitOrder ??
                                    placeMetaById.get(item.itineraryPlaceId)?.order ??
                                    null)
                                  : null

                              return (
                                <li
                                  key={item.id}
                                  ref={(el) => {
                                    rowRefs.current[item.id] = el
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedExpenseId(isExpanded ? null : item.id)
                                    }
                                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition cursor-pointer ${
                                      isExpanded ? "bg-[#F4F9F6]" : "hover:bg-[#F8F8F6]"
                                    }`}
                                  >
                                    <div className="min-w-0 flex items-center gap-2">
                                      {linkedOrder != null && (
                                        <span className="inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border-[1.6px] border-[#1A9E7A] bg-white text-[9px] font-black text-[#148466]">
                                          {linkedOrder}
                                        </span>
                                      )}
                                      <span
                                        className="text-sm font-semibold text-[#27272A] truncate"
                                        title={item.title}
                                      >
                                        {item.title}
                                      </span>
                                    </div>
                                    <span className="text-sm font-bold text-[#18181B] tabular-nums shrink-0">
                                      {formatMoney(item.amount, item.currency)}
                                    </span>
                                  </button>

                                  {isExpanded && renderInlineExpenseEditor(item)}
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </section>
          )
        ) : (
          /* 3-B. 날짜별 세로 컬럼 보드 (Day 1 | Day 2 | Day 3 | Day 4 한 화면에 나란히) */
          dayColumns.length === 0 ? (
            <div className="rounded-3xl border border-[#E2E2DA] bg-white p-10 text-center text-sm font-medium text-[#8A8A93]">
              아직 기록된 지출 내역이 없습니다.
            </div>
          ) : (
            <section
              className={`grid grid-cols-1 sm:grid-cols-2 gap-4 items-start ${
                dayColumns.length === 1
                  ? "lg:grid-cols-1 max-w-xl"
                  : dayColumns.length === 2
                    ? "lg:grid-cols-2"
                    : dayColumns.length === 3
                      ? "lg:grid-cols-3"
                      : "lg:grid-cols-3 xl:grid-cols-4"
              }`}
            >
              {dayColumns.map((dayCol) => (
                <div
                  key={dayCol.dayNumber}
                  className="rounded-3xl border border-[#E2E2DA] bg-white overflow-hidden shadow-xs flex flex-col"
                >
                  <div className="border-b border-[#F0F0EA] px-4 py-3.5 flex items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="text-[15px] font-black text-[#18181B]">
                        Day {dayCol.dayNumber}
                      </span>
                      {dayCol.date && (
                        <span className="text-xs font-medium text-[#A1A1AA]">
                          {dayCol.date.slice(5)}
                        </span>
                      )}
                    </div>
                    <span className="text-sm font-black text-[#148466] tabular-nums truncate">
                      {dayCol.itemCount > 0
                        ? formatTotalsMap(dayCol.totalsByCurrency, dayCol.totalAmount)
                        : "0원"}
                    </span>
                  </div>

                  <div className="divide-y divide-[#F4F4F0]">
                    {dayCol.groups.length === 0 ? (
                      <p className="py-7 text-center text-xs font-medium text-[#A1A1AA]">
                        지출 없음
                      </p>
                    ) : (
                      dayCol.groups.map((placeGroup) => (
                        <div key={placeGroup.key} className="px-3.5 py-2.5 space-y-1">
                          {placeGroup.visitOrder != null && (
                            <div className="flex items-center gap-1.5 px-1.5 pt-0.5">
                              <span className="inline-flex size-4.5 shrink-0 items-center justify-center rounded-full border-[1.6px] border-[#1A9E7A] bg-white text-[9px] font-black text-[#148466]">
                                {placeGroup.visitOrder}
                              </span>
                              <span
                                className="text-xs font-bold text-[#71717A] truncate"
                                title={placeGroup.placeName}
                              >
                                {placeGroup.placeName}
                              </span>
                            </div>
                          )}

                          <ul className="space-y-0.5">
                            {placeGroup.items.map((item) => {
                              const isExpanded = expandedExpenseId === item.id
                              const isUnspecified =
                                (item.payerType || "UNSPECIFIED").toUpperCase() === "UNSPECIFIED"
                              const payerMember =
                                item.payerType === "MEMBER" && item.payerUserId != null
                                  ? memberById.get(item.payerUserId)
                                  : null

                              return (
                                <li
                                  key={item.id}
                                  ref={(el) => {
                                    rowRefs.current[item.id] = el
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedExpenseId(isExpanded ? null : item.id)
                                    }
                                    className={`w-full flex items-center justify-between gap-2 rounded-xl px-1.5 py-1.5 text-left transition cursor-pointer ${
                                      isExpanded ? "bg-[#F4F9F6]" : "hover:bg-[#F8F8F6]"
                                    }`}
                                  >
                                    <div className="min-w-0 flex items-center gap-2">
                                      {isUnspecified ? (
                                        <span
                                          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700"
                                          title="결제자 미지정"
                                        >
                                          <AlertTriangle className="size-3" />
                                        </span>
                                      ) : item.payerType === "SHARED" ? (
                                        <span
                                          className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#EDFAF4] text-[#1A9E7A]"
                                          title="우리(공통)"
                                        >
                                          <Users className="size-3" />
                                        </span>
                                      ) : (
                                        <UserAvatar
                                          profileImage={payerMember?.profileImage}
                                          nickname={item.payerLabel}
                                          size="sm"
                                          className="!size-5 [&>span]:!text-[10px] shrink-0"
                                          title={item.payerLabel}
                                        />
                                      )}
                                      <span
                                        className="text-sm font-semibold text-[#27272A] truncate"
                                        title={item.title}
                                      >
                                        {item.title}
                                      </span>
                                    </div>
                                    <span className="text-sm font-bold text-[#18181B] tabular-nums shrink-0">
                                      {formatMoney(item.amount, item.currency)}
                                    </span>
                                  </button>

                                  {isExpanded && renderInlineExpenseEditor(item)}
                                </li>
                              )
                            })}
                          </ul>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </section>
          )
        )}
        </>
        )}
        </div>
      </div>
    </div>
  )
}
