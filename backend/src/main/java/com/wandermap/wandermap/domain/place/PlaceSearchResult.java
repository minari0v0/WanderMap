package com.wandermap.wandermap.domain.place;

import java.math.BigDecimal;

public record PlaceSearchResult(
        String googlePlaceId,
        String name,
        String category,
        String address,
        BigDecimal latitude,
        BigDecimal longitude,
        String primaryType
) {}
