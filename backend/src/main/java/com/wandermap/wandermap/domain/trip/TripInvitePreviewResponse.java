package com.wandermap.wandermap.domain.trip;

import lombok.Builder;
import lombok.Getter;

import java.time.LocalDate;

@Getter
@Builder
public class TripInvitePreviewResponse {
    private final String title;
    private final String destination;
    private final LocalDate startDate;
    private final LocalDate endDate;
    private final int memberCount;
    private final String ownerNickname;

    public static TripInvitePreviewResponse from(Trip trip, int memberCount) {
        return TripInvitePreviewResponse.builder()
                .title(trip.getTitle())
                .destination(trip.getDestination())
                .startDate(trip.getStartDate())
                .endDate(trip.getEndDate())
                .memberCount(Math.max(1, memberCount))
                .ownerNickname(trip.getCreatedBy() != null ? trip.getCreatedBy().getNickname() : "여행가")
                .build();
    }
}
