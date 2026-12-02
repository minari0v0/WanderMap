package com.wandermap.wandermap.domain.place;

import com.wandermap.wandermap.global.exception.UnauthorizedException;
import com.wandermap.wandermap.global.quota.ExternalApiQuotaGuard;
import com.wandermap.wandermap.global.quota.ExternalApiService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Locale;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class PlaceSearchService {

    private final GooglePlacesClient googlePlacesClient;
    private final PlaceSearchCacheStore cacheStore;
    private final ExternalApiQuotaGuard quotaGuard;

    public record PlaceSearchResponse(
            List<PlaceSearchResult> results,
            boolean cached,
            boolean configured
    ) {}

    public PlaceSearchResponse search(String query, String destination, Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        String trimmedQuery = query != null ? query.trim() : "";
        if (trimmedQuery.length() < 2) {
            throw new IllegalArgumentException("검색어를 2글자 이상 입력해 주세요.");
        }
        if (trimmedQuery.length() > 80) {
            trimmedQuery = trimmedQuery.substring(0, 80);
        }

        String cleanDestination = destination != null ? destination.trim() : "";
        String combinedQuery = (!cleanDestination.isEmpty() && !trimmedQuery.toLowerCase(Locale.ROOT).contains(cleanDestination.toLowerCase(Locale.ROOT)))
                ? cleanDestination + " " + trimmedQuery
                : trimmedQuery;
        String cacheKey = combinedQuery.toLowerCase(Locale.ROOT).replaceAll("\\s+", " ");

        // 1. 캐시 히트 시 외부 API 호출 및 일일 쿼터 차감 없이 즉시 반환
        Optional<List<PlaceSearchResult>> cached = cacheStore.get(cacheKey);
        if (cached.isPresent()) {
            return new PlaceSearchResponse(cached.get(), true, googlePlacesClient.isConfigured());
        }

        if (!googlePlacesClient.isConfigured()) {
            return new PlaceSearchResponse(List.of(), false, false);
        }

        // 2. 캐시 미스일 때만 Redis 일일 전역/유저 쿼터 확인 및 차감
        quotaGuard.checkAndConsume(ExternalApiService.GOOGLE_PLACES_SEARCH, userId);

        List<PlaceSearchResult> results;
        try {
            results = googlePlacesClient.searchText(combinedQuery, 6);
        } catch (RuntimeException e) {
            quotaGuard.refund(ExternalApiService.GOOGLE_PLACES_SEARCH, userId);
            throw e;
        }
        cacheStore.put(cacheKey, results);
        return new PlaceSearchResponse(results, false, true);
    }

    public ExternalApiQuotaGuard.QuotaResult authorizeMapLoad(Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        return quotaGuard.checkAndConsume(ExternalApiService.GOOGLE_MAPS_LOAD, userId);
    }
}
