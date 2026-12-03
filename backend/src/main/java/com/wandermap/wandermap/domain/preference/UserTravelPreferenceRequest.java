package com.wandermap.wandermap.domain.preference;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
public class UserTravelPreferenceRequest {
    private String travelPace;
    private List<String> foodCategories;
    private List<String> activityTypes;
    private String excludedKeywords;
    private String summaryNote;
}
