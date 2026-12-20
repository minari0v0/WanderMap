package com.wandermap.wandermap.domain.trip;

import lombok.Builder;
import lombok.Getter;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

@Getter
@Builder
public class SharedTripResponse {

    private final TripSummary trip;
    private final SharedItinerary itinerary;

    @Getter
    @Builder
    public static class TripSummary {
        private final Long id;
        private final String inviteCode;
        private final String title;
        private final String destination;
        private final LocalDate startDate;
        private final LocalDate endDate;
        private final String status;
        private final String diaryFont;
        private final String ownerNickname;
        private final String ownerProfileImage;
        private final int memberCount;
    }

    @Getter
    @Builder
    public static class SharedItinerary {
        private final Long tripId;
        private final int totalDays;
        private final int memberCount;
        private final List<SharedDay> days;
    }

    @Getter
    @Builder
    public static class SharedDay {
        private final Long id;
        private final int dayNumber;
        private final LocalDate date;
        private final List<SharedPlace> places;
    }

    @Getter
    @Builder
    public static class SharedPlace {
        private final Long id;
        private final int dayNumber;
        private final int visitOrder;
        private final String name;
        private final String category;
        private final String address;
        private final BigDecimal latitude;
        private final BigDecimal longitude;
        private final String expectedVisitTime;
        private final String status;
        private final int votesUp;
        private final int votesDown;
    }
}
