import { apiClient } from "./api-client"
import type { UserTravelPreference } from "./auth-service"

export interface TripMemberItem {
  id: number
  nickname: string
  profileImage?: string | null
  role: "OWNER" | "MEMBER" | "GUEST"
  travelPreference?: UserTravelPreference | null
}

export interface TripInvitePreviewResponse {
  title: string
  destination: string
  startDate: string
  endDate: string
  memberCount: number
  ownerNickname: string
}

export interface SharedTripResponse {
  trip: {
    id: number
    inviteCode: string
    title: string
    destination: string
    startDate: string
    endDate: string
    status: string
    ownerNickname: string
    ownerProfileImage?: string | null
    memberCount: number
  }
  itinerary: {
    tripId: number
    totalDays: number
    memberCount: number
    days: {
      id: number
      dayNumber: number
      date: string
      places: {
        id: number
        dayNumber: number
        visitOrder: number
        name: string
        category: string
        address: string
        latitude?: number | null
        longitude?: number | null
        expectedVisitTime: string
        status: string
        votesUp: number
        votesDown: number
      }[]
    }[]
  }
}

export interface TripResponse {
  id: number
  inviteCode: string
  title: string
  destination: string
  startDate: string
  endDate: string
  status: string
  diaryMemo?: string | null
  diaryUpdatedAt?: string | null
  createdById: number | null
  createdByName: string
  members?: TripMemberItem[]
}

export interface TripCreateRequest {
  title: string
  destination: string
  startDate: string
  endDate: string
  userId?: number
}

export interface PreferenceSubmitRequest {
  foodCategories: string[]
  activityTypes: string[]
  excludedKeywords?: string
  freeMemo?: string
  userId?: number
}

export interface PreferenceResponse {
  id: number
  tripId: number
  userId: number
  userNickname: string
  foodCategories: string[]
  activityTypes: string[]
  excludedKeywords: string
  freeMemo: string
  submittedAt: string
}

export interface PlaceVoterItem {
  userId: number
  nickname: string
  profileImage?: string | null
  voteType: "UP" | "DOWN"
}

export interface ItineraryPlaceItem {
  id: number
  placeId: number | null
  dayNumber: number
  visitOrder: number
  name: string
  category: string
  address: string
  latitude?: number | null
  longitude?: number | null
  expectedVisitTime: string
  durationMinutes: number
  travelMinutesFromPrev: number
  memo: string
  rating: number | null
  review: string
  photos: string[]
  status: "VOTING" | "CONFIRMED" | string
  votesUp: number
  votesDown: number
  myVote: "UP" | "DOWN" | null
  voters?: PlaceVoterItem[]
}

export interface ItineraryDayItem {
  id: number
  dayNumber: number
  date: string
  memo: string
  places: ItineraryPlaceItem[]
}

export interface TripItineraryResponse {
  tripId: number
  totalDays: number
  memberCount: number
  days: ItineraryDayItem[]
}

export interface AddPlacePayload {
  dayNumber: number
  googlePlaceId?: string
  name: string
  category: string
  address: string
  latitude?: number
  longitude?: number
  expectedVisitTime?: string
  durationMinutes?: number
  memo?: string
  rating?: number | null
  review?: string
  photos?: string[]
  userId?: number
}

export interface UpdatePlaceDiaryPayload {
  name?: string
  category?: string
  address?: string
  expectedVisitTime?: string
  durationMinutes?: number
  memo?: string
  rating?: number | null
  review?: string
  photos?: string[]
}

export interface ExpenseItem {
  id: number
  dayNumber: number
  itineraryPlaceId?: number | null
  placeVisitOrder?: number | null
  title: string
  amount: number
  currency?: string
  payerType: "UNSPECIFIED" | "SHARED" | "MEMBER" | string
  payerUserId: number | null
  payerLabel: string
  participantUserIds?: number[]
  createdById: number | null
  createdAt: string
}

export interface MemberExpenseTotal {
  userId: number | null
  label: string
  amount: number
  totalsByCurrency?: Record<string, number>
}

export interface DayExpenseSummary {
  dayNumber: number
  totalAmount: number
  sharedAmount: number
  unspecifiedAmount: number
  totalsByCurrency?: Record<string, number>
  sharedTotalsByCurrency?: Record<string, number>
  memberTotals: MemberExpenseTotal[]
  items: ExpenseItem[]
}

export interface TripExpenseSummaryResponse {
  tripId: number
  tripTotalAmount: number
  tripTotalsByCurrency?: Record<string, number>
  days: DayExpenseSummary[]
}

export interface CreateExpensePayload {
  dayNumber: number
  itineraryPlaceId?: number | null
  title: string
  amount: number
  currency?: string
  payerType?: "UNSPECIFIED" | "SHARED" | "MEMBER"
  payerUserId?: number
  payerName?: string
  participantUserIds?: number[]
}

export interface UpdateExpensePayload {
  title?: string
  amount?: number
  currency?: string
  payerType?: "UNSPECIFIED" | "SHARED" | "MEMBER"
  payerUserId?: number | null
  payerName?: string | null
  itineraryPlaceId?: number | null
  clearItineraryPlace?: boolean
  participantUserIds?: number[]
}

export interface SettlementMemberBalance {
  userId: number | null
  name: string
  profileImage?: string | null
  paid: number
  owed: number
  net: number
}

export interface SettlementTransferItem {
  fromUserId: number | null
  fromName: string
  toUserId: number | null
  toName: string
  amount: number
  currency: string
}

export interface CurrencySettlement {
  currency: string
  totalAmount: number
  members: SettlementMemberBalance[]
  transfers: SettlementTransferItem[]
}

export interface TripSettlementResponse {
  byCurrency: CurrencySettlement[]
  sharedTotals: Record<string, number>
  sharedPerPerson: Record<string, number>
  unspecifiedCount: number
}

export interface PresenceViewer {
  viewerKey: string
  guest: boolean
  userId: number | null
  nickname: string
  profileImage?: string | null
  role: "OWNER" | "MEMBER" | "GUEST" | string
}

export interface TripPresenceResponse {
  tripId: number
  totalOnlineCount: number
  guestCount: number
  viewers: PresenceViewer[]
}

export interface PlaceVoteResponse {
  itineraryPlaceId: number
  votesUp: number
  votesDown: number
  myVote: "UP" | "DOWN" | null
  status: "VOTING" | "CONFIRMED" | string
}

export interface PlaceSearchItem {
  googlePlaceId: string | null
  name: string
  category: string
  address: string
  latitude: number | null
  longitude: number | null
  primaryType: string | null
}

export interface PlaceSearchApiResponse {
  results: PlaceSearchItem[]
  cached: boolean
  configured: boolean
}

export interface MapLoadAuthorizeResponse {
  allowed: boolean
  globalRemaining: number
  userRemaining: number
}

export const tripService = {
  createTrip: async (data: TripCreateRequest): Promise<TripResponse> => {
    const response = await apiClient.post<TripResponse>("/api/trips", data)
    return response.data
  },

  joinTrip: async (inviteCode: string, userId?: number): Promise<TripResponse> => {
    const response = await apiClient.post<TripResponse>(`/api/trips/join/${inviteCode}`, null, {
      params: { userId },
    })
    return response.data
  },

  getTrip: async (idOrCode: number | string): Promise<TripResponse> => {
    const response = await apiClient.get<TripResponse>(`/api/trips/${encodeURIComponent(String(idOrCode))}`)
    return response.data
  },

  getTripInvitePreview: async (inviteCode: string): Promise<TripInvitePreviewResponse> => {
    const response = await apiClient.get<TripInvitePreviewResponse>(`/api/trips/invite/${encodeURIComponent(inviteCode)}`)
    return response.data
  },

  getSharedTrip: async (inviteCode: string): Promise<SharedTripResponse> => {
    const response = await apiClient.get<SharedTripResponse>(`/api/trips/shared/${encodeURIComponent(inviteCode)}`)
    return response.data
  },

  submitPreference: async (tripId: number, data: PreferenceSubmitRequest): Promise<PreferenceResponse> => {
    const response = await apiClient.post<PreferenceResponse>(`/api/trips/${tripId}/preferences`, data)
    return response.data
  },

  getMyPreference: async (tripId: number, userId?: number): Promise<PreferenceResponse | null> => {
    const response = await apiClient.get<PreferenceResponse | null>(`/api/trips/${tripId}/preferences/me`, {
      params: { userId },
    })
    return response.data
  },

  getTripPreferences: async (tripId: number): Promise<PreferenceResponse[]> => {
    const response = await apiClient.get<PreferenceResponse[]>(`/api/trips/${tripId}/preferences`)
    return response.data
  },

  getMyTrips: async (userId: number): Promise<TripResponse[]> => {
    const response = await apiClient.get<TripResponse[]>("/api/trips/my", {
      params: { userId },
    })
    return response.data
  },

  // =========================================================================
  // 일정 (Itinerary) & 여행 다이어리 (Travel Diary) API
  // =========================================================================
  getItinerary: async (tripId: number, userId?: number): Promise<TripItineraryResponse> => {
    const response = await apiClient.get<TripItineraryResponse>(`/api/trips/${tripId}/itinerary`, {
      params: userId ? { userId } : undefined,
    })
    return response.data
  },

  updateDayMemo: async (
    tripId: number,
    dayNumber: number,
    memo: string,
    userId?: number
  ): Promise<TripItineraryResponse> => {
    const response = await apiClient.put<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/days/${dayNumber}/memo`,
      { memo, userId }
    )
    return response.data
  },

  addPlace: async (tripId: number, payload: AddPlacePayload): Promise<TripItineraryResponse> => {
    const response = await apiClient.post<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/places`,
      payload
    )
    return response.data
  },

  addPlacesBatch: async (
    tripId: number,
    places: AddPlacePayload[],
    replaceAll = false,
    userId?: number
  ): Promise<TripItineraryResponse> => {
    const response = await apiClient.post<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/places/batch`,
      { places, replaceAll, userId }
    )
    return response.data
  },

  updatePlaceDiary: async (
    tripId: number,
    itineraryPlaceId: number,
    payload: UpdatePlaceDiaryPayload,
    userId?: number
  ): Promise<TripItineraryResponse> => {
    const response = await apiClient.put<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/places/${itineraryPlaceId}`,
      payload,
      { params: userId ? { userId } : undefined }
    )
    return response.data
  },

  deletePlace: async (
    tripId: number,
    itineraryPlaceId: number,
    userId?: number
  ): Promise<TripItineraryResponse> => {
    const response = await apiClient.delete<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/places/${itineraryPlaceId}`,
      { params: userId ? { userId } : undefined }
    )
    return response.data
  },

  reorderDayPlaces: async (
    tripId: number,
    dayNumber: number,
    placeIds: number[],
    userId?: number
  ): Promise<TripItineraryResponse> => {
    const response = await apiClient.put<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/days/${dayNumber}/reorder`,
      { placeIds, userId }
    )
    return response.data
  },

  votePlace: async (
    tripId: number,
    itineraryPlaceId: number,
    userId: number,
    voteType: "UP" | "DOWN"
  ): Promise<PlaceVoteResponse> => {
    const response = await apiClient.post<PlaceVoteResponse>(
      `/api/trips/${tripId}/itinerary/places/${itineraryPlaceId}/vote`,
      { userId, voteType }
    )
    return response.data
  },

  // =========================================================================
  // 일자별 지출 요약 (Day Expenses) API
  // =========================================================================
  getExpenses: async (tripId: number): Promise<TripExpenseSummaryResponse> => {
    const response = await apiClient.get<TripExpenseSummaryResponse>(
      `/api/trips/${tripId}/expenses`
    )
    return response.data
  },

  addExpense: async (
    tripId: number,
    payload: CreateExpensePayload
  ): Promise<TripExpenseSummaryResponse> => {
    const response = await apiClient.post<TripExpenseSummaryResponse>(
      `/api/trips/${tripId}/expenses`,
      payload
    )
    return response.data
  },

  updateExpense: async (
    tripId: number,
    expenseId: number,
    payload: UpdateExpensePayload
  ): Promise<TripExpenseSummaryResponse> => {
    const response = await apiClient.patch<TripExpenseSummaryResponse>(
      `/api/trips/${tripId}/expenses/${expenseId}`,
      payload
    )
    return response.data
  },

  deleteExpense: async (
    tripId: number,
    expenseId: number
  ): Promise<TripExpenseSummaryResponse> => {
    const response = await apiClient.delete<TripExpenseSummaryResponse>(
      `/api/trips/${tripId}/expenses/${expenseId}`
    )
    return response.data
  },

  getSettlement: async (tripId: number): Promise<TripSettlementResponse> => {
    const response = await apiClient.get<TripSettlementResponse>(
      `/api/trips/${tripId}/expenses/settlement`
    )
    return response.data
  },

  // =========================================================================
  // 실시간 접속자 (Trip Presence) API
  // =========================================================================
  getPresence: async (tripId: number): Promise<TripPresenceResponse> => {
    const response = await apiClient.get<TripPresenceResponse>(
      `/api/trips/${tripId}/presence`
    )
    return response.data
  },

  sendPresenceHeartbeat: async (
    tripId: number,
    sessionId?: string
  ): Promise<TripPresenceResponse> => {
    const response = await apiClient.post<TripPresenceResponse>(
      `/api/trips/${tripId}/presence/heartbeat`,
      { sessionId }
    )
    return response.data
  },

  leavePresence: (
    tripId: number,
    sessionId?: string,
    overrideAccessToken?: string | null
  ): void => {
    if (typeof window === "undefined") return
    const apiBase =
      process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"
    const token = overrideAccessToken ?? localStorage.getItem("accessToken")
    fetch(`${apiBase}/api/trips/${tripId}/presence/leave`, {
      method: "POST",
      keepalive: true,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ sessionId }),
    }).catch(() => {})
  },

  // =========================================================================
  // 장소 검색 (Google Places API + Redis 캐시·일일 쿼터 보호)
  // =========================================================================
  searchPlaces: async (
    query: string,
    destination?: string
  ): Promise<PlaceSearchApiResponse> => {
    const response = await apiClient.get<PlaceSearchApiResponse>("/api/places/search", {
      params: {
        query,
        ...(destination ? { destination } : {}),
      },
    })
    return response.data
  },

  authorizeMapLoad: async (): Promise<MapLoadAuthorizeResponse> => {
    const response = await apiClient.post<MapLoadAuthorizeResponse>("/api/places/map-load-authorize")
    return response.data
  },

  updateTripDiary: async (
    tripId: number,
    payload: { diaryMemo: string; baseUpdatedAt?: string | null; force?: boolean }
  ): Promise<TripResponse> => {
    const response = await apiClient.patch<TripResponse>(`/api/trips/${tripId}/diary`, payload)
    return response.data
  },

  updateTrip: async (
    tripId: number,
    payload: {
      title: string
      destination: string
      startDate: string
      endDate: string
    }
  ): Promise<TripResponse> => {
    const response = await apiClient.patch<TripResponse>(`/api/trips/${tripId}`, payload)
    return response.data
  },

  regenerateInviteCode: async (tripId: number): Promise<TripResponse> => {
    const response = await apiClient.post<TripResponse>(
      `/api/trips/${tripId}/invite-code/regenerate`
    )
    return response.data
  },

  leaveTrip: async (
    tripId: number
  ): Promise<{ left: boolean; newOwnerNickname?: string | null }> => {
    const response = await apiClient.post<{
      left: boolean
      newOwnerNickname?: string | null
    }>(`/api/trips/${tripId}/leave`)
    return response.data
  },

  removeMember: async (
    tripId: number,
    memberUserId: number
  ): Promise<TripResponse> => {
    const response = await apiClient.delete<TripResponse>(
      `/api/trips/${tripId}/members/${memberUserId}`
    )
    return response.data
  },

  deleteTrip: async (tripId: number): Promise<{ deleted: boolean }> => {
    const response = await apiClient.delete<{ deleted: boolean }>(
      `/api/trips/${tripId}`
    )
    return response.data
  },

  updateTripStatus: async (
    tripId: number,
    status: "PLANNING" | "COMPLETED"
  ): Promise<TripResponse> => {
    const response = await apiClient.patch<TripResponse>(
      `/api/trips/${tripId}/status`,
      { status }
    )
    return response.data
  },

  movePlaceToDay: async (
    tripId: number,
    itineraryPlaceId: number,
    dayNumber: number
  ): Promise<TripItineraryResponse> => {
    const response = await apiClient.patch<TripItineraryResponse>(
      `/api/trips/${tripId}/itinerary/places/${itineraryPlaceId}/day`,
      { dayNumber }
    )
    return response.data
  },
}
