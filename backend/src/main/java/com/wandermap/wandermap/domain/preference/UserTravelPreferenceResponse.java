package com.wandermap.wandermap.domain.preference;

import lombok.Builder;
import lombok.Getter;

import java.time.LocalDateTime;
import java.util.Collections;
import java.util.List;

@Getter
@Builder
public class UserTravelPreferenceResponse {
    private final String travelPace;
    private final List<String> foodCategories;
    private final List<String> activityTypes;
    private final String excludedKeywords;
    private final String summaryNote;
    private final LocalDateTime updatedAt;

    public static UserTravelPreferenceResponse from(UserTravelPreference entity) {
        if (entity == null) {
            return null;
        }
        return UserTravelPreferenceResponse.builder()
                .travelPace(entity.getTravelPace())
                .foodCategories(entity.getFoodCategories() != null ? entity.getFoodCategories() : Collections.emptyList())
                .activityTypes(entity.getActivityTypes() != null ? entity.getActivityTypes() : Collections.emptyList())
                .excludedKeywords(entity.getExcludedKeywords())
                .summaryNote(entity.getSummaryNote())
                .updatedAt(entity.getUpdatedAt())
                .build();
    }
}
