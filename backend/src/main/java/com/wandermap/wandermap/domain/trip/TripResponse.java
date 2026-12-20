package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.domain.preference.UserTravelPreferenceResponse;
import lombok.Builder;
import lombok.Getter;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;
import java.util.Map;

@Getter
public class TripResponse {
    private final Long id;
    private final String inviteCode;
    private final String title;
    private final String destination;
    private final LocalDate startDate;
    private final LocalDate endDate;
    private final String status;
    private final String diaryMemo;
    private final String diaryFont;
    private final LocalDateTime diaryUpdatedAt;
    private final Long createdById;
    private final String createdByName;
    private final List<MemberDto> members;

    @Getter
    @Builder
    public static class MemberDto {
        private final Long id;
        private final String nickname;
        private final String profileImage;
        private final String role;
        private final UserTravelPreferenceResponse travelPreference;
    }

    @Builder
    public TripResponse(Long id, String inviteCode, String title, String destination,
                        LocalDate startDate, LocalDate endDate, String status,
                        String diaryMemo, String diaryFont, LocalDateTime diaryUpdatedAt,
                        Long createdById, String createdByName, List<MemberDto> members) {
        this.id = id;
        this.inviteCode = inviteCode;
        this.title = title;
        this.destination = destination;
        this.startDate = startDate;
        this.endDate = endDate;
        this.status = status;
        this.diaryMemo = diaryMemo;
        this.diaryFont = diaryFont;
        this.diaryUpdatedAt = diaryUpdatedAt;
        this.createdById = createdById;
        this.createdByName = createdByName;
        this.members = members != null ? members : Collections.emptyList();
    }

    public static TripResponse from(Trip trip) {
        return from(trip, Collections.emptyList());
    }

    public static TripResponse from(Trip trip, List<TripMember> tripMembers) {
        return from(trip, tripMembers, Collections.emptyMap());
    }

    public static TripResponse from(
            Trip trip,
            List<TripMember> tripMembers,
            Map<Long, UserTravelPreferenceResponse> preferencesByUserId
    ) {
        Map<Long, UserTravelPreferenceResponse> safePrefs =
                preferencesByUserId != null ? preferencesByUserId : Collections.emptyMap();

        List<MemberDto> memberDtos = tripMembers == null
                ? Collections.emptyList()
                : tripMembers.stream()
                        .filter(tm -> tm.getUser() != null)
                        .map(tm -> MemberDto.builder()
                                .id(tm.getUser().getId())
                                .nickname(tm.getUser().getNickname())
                                .profileImage(tm.getUser().getProfileImage())
                                .role(tm.getRole() != null ? tm.getRole().name() : "MEMBER")
                                .travelPreference(safePrefs.get(tm.getUser().getId()))
                                .build())
                        .toList();

        if (memberDtos.isEmpty() && trip.getCreatedBy() != null) {
            memberDtos = List.of(MemberDto.builder()
                    .id(trip.getCreatedBy().getId())
                    .nickname(trip.getCreatedBy().getNickname())
                    .profileImage(trip.getCreatedBy().getProfileImage())
                    .role("OWNER")
                    .travelPreference(safePrefs.get(trip.getCreatedBy().getId()))
                    .build());
        }

        return TripResponse.builder()
                .id(trip.getId())
                .inviteCode(trip.getInviteCode())
                .title(trip.getTitle())
                .destination(trip.getDestination())
                .startDate(trip.getStartDate())
                .endDate(trip.getEndDate())
                .status(trip.getStatus().name())
                .diaryMemo(trip.getDiaryMemo())
                .diaryFont(trip.getDiaryFont())
                .diaryUpdatedAt(trip.getDiaryUpdatedAt())
                .createdById(trip.getCreatedBy() != null ? trip.getCreatedBy().getId() : null)
                .createdByName(trip.getCreatedBy() != null ? trip.getCreatedBy().getNickname() : "여행가")
                .members(memberDtos)
                .build();
    }
}
