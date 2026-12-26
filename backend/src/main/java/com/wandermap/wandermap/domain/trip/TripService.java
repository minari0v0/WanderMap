package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.domain.auth.RecordFont;
import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.expense.TripExpenseRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryDay;
import com.wandermap.wandermap.domain.itinerary.ItineraryDayRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlace;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlaceRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryService;
import com.wandermap.wandermap.domain.itinerary.PlaceVoteRepository;
import com.wandermap.wandermap.domain.preference.UserTravelPreferenceResponse;
import com.wandermap.wandermap.domain.preference.UserTravelPreferenceService;
import com.wandermap.wandermap.global.exception.NotFoundException;
import com.wandermap.wandermap.global.exception.UnauthorizedException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class TripService {

    private final TripRepository tripRepository;
    private final TripMemberRepository tripMemberRepository;
    private final TripAccessGuard tripAccessGuard;
    private final UserRepository userRepository;
    private final TripInviteCacheStore tripInviteCacheStore;
    private final ItineraryService itineraryService;
    private final ItineraryDayRepository itineraryDayRepository;
    private final ItineraryPlaceRepository itineraryPlaceRepository;
    private final PlaceVoteRepository placeVoteRepository;
    private final TripExpenseRepository tripExpenseRepository;
    private final UserTravelPreferenceService userTravelPreferenceService;
    private final TripRevisionService tripRevisionService;

    @Transactional
    public TripResponse createTrip(TripCreateRequest request) {
        User user = requireAuthenticatedUser(request.getUserId());

        Trip trip = Trip.builder()
                .title(request.getTitle())
                .destination(request.getDestination())
                .startDate(request.getStartDate())
                .endDate(request.getEndDate())
                .createdBy(user)
                .build();

        Trip savedTrip = tripRepository.save(trip);

        // 방장을 OWNER 멤버로 등록
        TripMember ownerMember = TripMember.builder()
                .trip(savedTrip)
                .user(user)
                .role(TripRole.OWNER)
                .build();
        tripMemberRepository.save(ownerMember);

        tripInviteCacheStore.cache(savedTrip.getInviteCode(), savedTrip.getId());

        return toTripResponseWithPreferences(savedTrip, List.of(ownerMember));
    }

    @Transactional
    public TripResponse joinTrip(String inviteCode, Long userId) {
        User user = requireAuthenticatedUser(userId);

        Trip trip = tripRepository.findByInviteCode(inviteCode)
                .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 초대 코드입니다: " + inviteCode));

        // 이미 참여 중인 멤버면 그대로 반환 (불필요한 리비전 증가 방지)
        if (tripMemberRepository.existsByTripAndUser(trip, user)) {
            tripInviteCacheStore.cache(trip.getInviteCode(), trip.getId());
            return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
        }

        if (trip.getStatus() == TripStatus.COMPLETED) {
            throw new IllegalArgumentException("이미 완료된 여행에는 새로 참여할 수 없습니다.");
        }

        TripMember newMember = TripMember.builder()
                .trip(trip)
                .user(user)
                .role(TripRole.MEMBER)
                .build();
        tripMemberRepository.save(newMember);
        tripInviteCacheStore.cache(trip.getInviteCode(), trip.getId());
        tripRevisionService.bump(trip.getId());

        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
    }

    private static final int MAX_DIARY_LENGTH = 50_000;

    @Transactional
    public TripResponse updateTripDiary(Long tripId, Long userId, TripDiaryUpdateRequest request) {
        String diaryMemo = request != null ? request.getDiaryMemo() : null;
        if (diaryMemo != null && diaryMemo.length() > MAX_DIARY_LENGTH) {
            throw new IllegalArgumentException("여행 기록은 최대 50,000자까지 작성할 수 있습니다.");
        }

        Trip trip = tripAccessGuard.requireMember(tripId, userId);

        boolean force = request != null && request.isForce();
        if (!force && trip.getDiaryUpdatedAt() != null) {
            LocalDateTime serverUpdatedAt = trip.getDiaryUpdatedAt().truncatedTo(ChronoUnit.MILLIS);
            LocalDateTime clientBase = request != null && request.getBaseUpdatedAt() != null
                    ? request.getBaseUpdatedAt().truncatedTo(ChronoUnit.MILLIS)
                    : null;
            if (clientBase == null || !serverUpdatedAt.equals(clientBase)) {
                throw new DiaryConflictException(
                        "다른 멤버가 방금 여행 기록을 수정했습니다.",
                        trip.getDiaryMemo(),
                        trip.getDiaryUpdatedAt());
            }
        }

        trip.updateDiaryMemo(diaryMemo);
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
    }

    @Transactional
    public TripResponse updateTripDiaryFont(Long tripId, Long userId, String fontValue) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        String validatedFont = RecordFont.parseOrThrow(fontValue).getCode();
        trip.updateDiaryFont(validatedFont);
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
    }

    @Transactional
    public TripResponse updateTrip(Long tripId, Long userId, TripUpdateRequest request) {
        Trip trip = tripAccessGuard.requireOwner(tripId, userId);
        if (request == null) {
            throw new IllegalArgumentException("수정할 여행 정보를 입력해 주세요.");
        }

        String title = request.getTitle() != null ? request.getTitle().trim() : trip.getTitle();
        String destination = request.getDestination() != null ? request.getDestination().trim() : trip.getDestination();
        LocalDate startDate = request.getStartDate() != null ? request.getStartDate() : trip.getStartDate();
        LocalDate endDate = request.getEndDate() != null ? request.getEndDate() : trip.getEndDate();

        if (title.isEmpty() || title.length() > 100) {
            throw new IllegalArgumentException("여행 제목은 1~100자 사이로 입력해 주세요.");
        }
        if (destination.isEmpty() || destination.length() > 50) {
            throw new IllegalArgumentException("여행지는 1~50자 사이로 입력해 주세요.");
        }
        if (endDate.isBefore(startDate)) {
            throw new IllegalArgumentException("종료일은 시작일보다 빠를 수 없습니다.");
        }

        int newTotalDays = (int) ChronoUnit.DAYS.between(startDate, endDate) + 1;
        if (newTotalDays > 30) {
            throw new IllegalArgumentException("여행 기간은 최대 30일까지 설정할 수 있습니다.");
        }

        List<ItineraryDay> existingDays = itineraryDayRepository.findByTripIdOrderByDayNumberAsc(trip.getId());
        List<ItineraryDay> daysToRemove = new ArrayList<>();
        java.util.Set<Integer> blockedDayNumbers = new java.util.TreeSet<>();

        for (ItineraryDay day : existingDays) {
            if (day.getDayNumber() > newTotalDays) {
                List<ItineraryPlace> places = itineraryPlaceRepository.findByDayIdOrderByVisitOrderAsc(day.getId());
                if (!places.isEmpty()) {
                    blockedDayNumbers.add(day.getDayNumber());
                } else {
                    daysToRemove.add(day);
                }
            }
        }

        blockedDayNumbers.addAll(
                tripExpenseRepository.findDistinctDayNumbersByTripIdAndDayNumberGreaterThan(trip.getId(), newTotalDays)
        );

        if (!blockedDayNumbers.isEmpty()) {
            String dayList = blockedDayNumbers.stream()
                    .map(n -> "Day " + n)
                    .collect(Collectors.joining(", "));
            throw new IllegalArgumentException(dayList + "에 등록된 장소나 지출이 있어요. 먼저 옮기거나 삭제해 주세요.");
        }

        if (!daysToRemove.isEmpty()) {
            itineraryDayRepository.deleteAll(daysToRemove);
        }

        Map<Integer, ItineraryDay> keptByNumber = existingDays.stream()
                .filter(d -> d.getDayNumber() <= newTotalDays)
                .collect(Collectors.toMap(ItineraryDay::getDayNumber, d -> d, (a, b) -> a));

        for (int dayNum = 1; dayNum <= newTotalDays; dayNum++) {
            LocalDate targetDate = startDate.plusDays(dayNum - 1L);
            ItineraryDay existing = keptByNumber.get(dayNum);
            if (existing != null) {
                existing.updateDate(targetDate);
            } else if (!existingDays.isEmpty()) {
                itineraryDayRepository.save(ItineraryDay.builder()
                        .trip(trip)
                        .dayNumber(dayNum)
                        .date(targetDate)
                        .build());
            }
        }

        trip.updateDetails(title, destination, startDate, endDate);
        tripRevisionService.bump(trip.getId());
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTripOrderByJoinedAtAsc(trip));
    }

    @Transactional
    public TripResponse updateTripStatus(Long tripId, Long userId, String statusValue) {
        Trip trip = tripAccessGuard.requireOwner(tripId, userId);
        if (statusValue == null || statusValue.isBlank()) {
            throw new IllegalArgumentException("변경할 여행 상태를 입력해 주세요.");
        }
        TripStatus nextStatus;
        try {
            nextStatus = TripStatus.valueOf(statusValue.trim().toUpperCase());
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("지원하지 않는 여행 상태입니다: " + statusValue);
        }
        trip.updateStatus(nextStatus);
        tripRevisionService.bump(trip.getId());
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTripOrderByJoinedAtAsc(trip));
    }

    @Transactional
    public TripResponse regenerateInviteCode(Long tripId, Long userId) {
        Trip trip = tripAccessGuard.requireOwner(tripId, userId);
        String oldCode = trip.regenerateInviteCode();
        tripInviteCacheStore.evict(oldCode);
        tripInviteCacheStore.cache(trip.getInviteCode(), trip.getId());
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTripOrderByJoinedAtAsc(trip));
    }

    @Transactional
    public Map<String, Object> leaveTrip(Long tripId, Long userId) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        List<TripMember> orderedMembers = tripMemberRepository.findByTripOrderByJoinedAtAsc(trip);

        TripMember me = orderedMembers.stream()
                .filter(m -> m.getUser() != null && Objects.equals(m.getUser().getId(), userId))
                .findFirst()
                .orElseThrow(() -> new NotFoundException("여행 멤버 정보를 찾을 수 없습니다."));

        List<TripMember> others = orderedMembers.stream()
                .filter(m -> m.getUser() != null && !Objects.equals(m.getUser().getId(), userId))
                .toList();

        String newOwnerNickname = null;
        if (me.getRole() == TripRole.OWNER) {
            if (others.isEmpty()) {
                throw new IllegalArgumentException("혼자 남은 방장은 여행을 나갈 수 없습니다. 여행 삭제를 이용해 주세요.");
            }
            TripMember nextOwner = others.get(0);
            nextOwner.updateRole(TripRole.OWNER);
            trip.transferOwner(nextOwner.getUser());
            newOwnerNickname = nextOwner.getUser().getNickname();
        }

        deleteMemberVotesInTrip(trip.getId(), userId);
        tripMemberRepository.delete(me);
        tripRevisionService.bump(trip.getId());

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("left", true);
        result.put("newOwnerNickname", newOwnerNickname);
        return result;
    }

    @Transactional
    public TripResponse removeMember(Long tripId, Long ownerUserId, Long targetUserId) {
        Trip trip = tripAccessGuard.requireOwner(tripId, ownerUserId);
        if (Objects.equals(ownerUserId, targetUserId)) {
            throw new IllegalArgumentException("본인은 내보낼 수 없습니다. 여행 나가기를 이용해 주세요.");
        }
        TripMember target = tripMemberRepository.findByTripIdAndUserId(tripId, targetUserId)
                .orElseThrow(() -> new NotFoundException("해당 멤버를 여행에서 찾을 수 없습니다."));

        deleteMemberVotesInTrip(trip.getId(), targetUserId);
        tripMemberRepository.delete(target);
        tripRevisionService.bump(trip.getId());

        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTripOrderByJoinedAtAsc(trip));
    }

    @Transactional
    public void deleteTrip(Long tripId, Long userId) {
        Trip trip = tripAccessGuard.requireOwner(tripId, userId);
        tripInviteCacheStore.evict(trip.getInviteCode());

        List<ItineraryDay> days = itineraryDayRepository.findByTripIdOrderByDayNumberAsc(trip.getId());
        List<Long> dayIds = days.stream().map(ItineraryDay::getId).toList();
        if (!dayIds.isEmpty()) {
            List<ItineraryPlace> places = itineraryPlaceRepository.findByDayIdInOrderByVisitOrderAsc(dayIds);
            List<Long> placeIds = places.stream().map(ItineraryPlace::getId).toList();
            if (!placeIds.isEmpty()) {
                placeVoteRepository.deleteByItineraryPlaceIdIn(placeIds);
                tripExpenseRepository.clearItineraryPlaceByItineraryPlaceIdIn(placeIds);
            }
            itineraryPlaceRepository.deleteByDayIdIn(dayIds);
            itineraryDayRepository.deleteByTripId(trip.getId());
        }

        tripExpenseRepository.deleteByTripId(trip.getId());
        tripMemberRepository.deleteByTrip(trip);
        tripRepository.delete(trip);
    }

    private void deleteMemberVotesInTrip(Long tripId, Long userId) {
        List<ItineraryDay> days = itineraryDayRepository.findByTripIdOrderByDayNumberAsc(tripId);
        List<Long> dayIds = days.stream().map(ItineraryDay::getId).toList();
        if (dayIds.isEmpty()) {
            return;
        }
        List<Long> placeIds = itineraryPlaceRepository.findByDayIdInOrderByVisitOrderAsc(dayIds)
                .stream()
                .map(ItineraryPlace::getId)
                .toList();
        if (!placeIds.isEmpty()) {
            placeVoteRepository.deleteByItineraryPlaceIdInAndUserId(placeIds, userId);
        }
    }

    public TripResponse getTrip(Long id, Long userId) {
        Trip trip = tripAccessGuard.requireMember(id, userId);
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
    }

    public TripResponse getTripByInviteCodeForMember(String inviteCode, Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        Trip trip = resolveTripByInviteCode(inviteCode);
        tripAccessGuard.requireMember(trip.getId(), userId);
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
    }

    public TripInvitePreviewResponse getTripInvitePreview(String inviteCode) {
        Trip trip = resolveTripByInviteCode(inviteCode);
        int memberCount = (int) tripMemberRepository.countByTripId(trip.getId());
        return TripInvitePreviewResponse.from(trip, memberCount);
    }

    @Transactional(readOnly = true)
    public SharedTripResponse getSharedTrip(String inviteCode) {
        Trip trip = resolveTripByInviteCode(inviteCode);
        int memberCount = (int) Math.max(1L, tripMemberRepository.countByTripId(trip.getId()));
        SharedTripResponse.SharedItinerary sharedItinerary = itineraryService.getSharedItinerary(trip);

        SharedTripResponse.TripSummary summary = SharedTripResponse.TripSummary.builder()
                .id(trip.getId())
                .inviteCode(trip.getInviteCode())
                .title(trip.getTitle())
                .destination(trip.getDestination())
                .startDate(trip.getStartDate())
                .endDate(trip.getEndDate())
                .status(trip.getStatus().name())
                .diaryFont(trip.getDiaryFont())
                .ownerNickname(trip.getCreatedBy() != null ? trip.getCreatedBy().getNickname() : "여행가")
                .ownerProfileImage(trip.getCreatedBy() != null ? trip.getCreatedBy().getProfileImage() : null)
                .memberCount(memberCount)
                .build();

        return SharedTripResponse.builder()
                .trip(summary)
                .itinerary(sharedItinerary)
                .build();
    }

    private Trip resolveTripByInviteCode(String inviteCode) {
        Optional<Long> cachedTripId = tripInviteCacheStore.getTripId(inviteCode);
        if (cachedTripId.isPresent()) {
            Optional<Trip> cachedTrip = tripRepository.findById(cachedTripId.get());
            if (cachedTrip.isPresent()) {
                return cachedTrip.get();
            }
            tripInviteCacheStore.evict(inviteCode);
        }

        Trip trip = tripRepository.findByInviteCode(inviteCode)
                .orElseThrow(() -> new NotFoundException("존재하지 않는 초대 코드입니다: " + inviteCode));
        tripInviteCacheStore.cache(inviteCode, trip.getId());
        return trip;
    }

    public List<TripResponse> getMyTrips(Long userId) {
        User user = requireAuthenticatedUser(userId);
        return tripMemberRepository.findByUserOrderByJoinedAtDesc(user)
                .stream()
                .map(tm -> TripResponse.from(tm.getTrip(), tripMemberRepository.findByTrip(tm.getTrip())))
                .toList();
    }

    private TripResponse toTripResponseWithPreferences(Trip trip, List<TripMember> members) {
        List<Long> memberUserIds = members.stream()
                .map(TripMember::getUser)
                .filter(Objects::nonNull)
                .map(User::getId)
                .filter(Objects::nonNull)
                .distinct()
                .toList();
        Map<Long, UserTravelPreferenceResponse> prefMap = userTravelPreferenceService
                .getPreferenceMapByUserIds(memberUserIds);
        return TripResponse.from(trip, members, prefMap);
    }

    private User requireAuthenticatedUser(Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요한 기능입니다.");
        }
        return userRepository.findById(userId)
                .orElseThrow(() -> new UnauthorizedException("로그인이 필요한 기능입니다."));
    }
}
