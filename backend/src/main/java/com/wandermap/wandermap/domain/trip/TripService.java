package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryService;
import com.wandermap.wandermap.domain.preference.UserTravelPreferenceResponse;
import com.wandermap.wandermap.domain.preference.UserTravelPreferenceService;
import com.wandermap.wandermap.global.exception.NotFoundException;
import com.wandermap.wandermap.global.exception.UnauthorizedException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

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
    private final UserTravelPreferenceService userTravelPreferenceService;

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

        // 중복 참여 체크
        if (!tripMemberRepository.existsByTripAndUser(trip, user)) {
            TripMember newMember = TripMember.builder()
                    .trip(trip)
                    .user(user)
                    .role(TripRole.MEMBER)
                    .build();
            tripMemberRepository.save(newMember);
        }
        tripInviteCacheStore.cache(trip.getInviteCode(), trip.getId());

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
                        trip.getDiaryUpdatedAt()
                );
            }
        }

        trip.updateDiaryMemo(diaryMemo);
        return toTripResponseWithPreferences(trip, tripMemberRepository.findByTrip(trip));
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
        Map<Long, UserTravelPreferenceResponse> prefMap =
                userTravelPreferenceService.getPreferenceMapByUserIds(memberUserIds);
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
