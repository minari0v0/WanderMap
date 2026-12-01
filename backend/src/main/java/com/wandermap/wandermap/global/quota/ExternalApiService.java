package com.wandermap.wandermap.global.quota;

public enum ExternalApiService {
    GOOGLE_PLACES_SEARCH("google_places_search", "장소 검색"),
    GOOGLE_MAPS_LOAD("google_maps_load", "지도 로드"),
    GEMINI_AI("gemini_ai", "AI 추천");

    private final String key;
    private final String displayName;

    ExternalApiService(String key, String displayName) {
        this.key = key;
        this.displayName = displayName;
    }

    public String getKey() {
        return key;
    }

    public String getDisplayName() {
        return displayName;
    }
}
