package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.place.GooglePlacesClient;
import com.wandermap.wandermap.domain.place.PlaceSearchCacheStore;
import com.wandermap.wandermap.domain.place.PlaceSearchResult;
import com.wandermap.wandermap.domain.place.PlaceSearchService;
import com.wandermap.wandermap.global.quota.ExternalApiQuotaGuard;
import com.wandermap.wandermap.global.quota.ExternalApiService;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class ExternalApiQuotaAndPlaceSearchTest {

    @Test
    void enforcesPerUserAndGlobalDailyLimits() {
        ExternalApiQuotaGuard guard = new ExternalApiQuotaGuard(
                (org.springframework.data.redis.core.StringRedisTemplate) null,
                3L, 2L,
                10L, 5L,
                10L, 5L
        );

        // user 1: 2회 성공, 3회째 429 (개인 한도 초과)
        guard.checkAndConsume(ExternalApiService.GOOGLE_PLACES_SEARCH, 1L);
        guard.checkAndConsume(ExternalApiService.GOOGLE_PLACES_SEARCH, 1L);
        ResponseStatusException userEx = assertThrows(
                ResponseStatusException.class,
                () -> guard.checkAndConsume(ExternalApiService.GOOGLE_PLACES_SEARCH, 1L)
        );
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, userEx.getStatusCode());

        // user 2: 전역 3회째 성공, 4회째 429 (전역 한도 초과)
        guard.checkAndConsume(ExternalApiService.GOOGLE_PLACES_SEARCH, 2L);
        ResponseStatusException globalEx = assertThrows(
                ResponseStatusException.class,
                () -> guard.checkAndConsume(ExternalApiService.GOOGLE_PLACES_SEARCH, 2L)
        );
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, globalEx.getStatusCode());
    }

    @Test
    void placeSearchCacheHitDoesNotConsumeQuotaOrCallGoogleAgain() {
        GooglePlacesClient googleClient = mock(GooglePlacesClient.class);
        when(googleClient.isConfigured()).thenReturn(true);
        when(googleClient.searchText(anyString(), anyInt())).thenReturn(List.of(
                new PlaceSearchResult(
                        "ChIJ123", "이치란 라멘", "맛집", "도쿄 시부야",
                        new BigDecimal("35.661"), new BigDecimal("139.701"), "ramen_restaurant"
                )
        ));

        PlaceSearchCacheStore cacheStore = new PlaceSearchCacheStore((org.springframework.data.redis.core.StringRedisTemplate) null);
        ExternalApiQuotaGuard quotaGuard = new ExternalApiQuotaGuard(
                (org.springframework.data.redis.core.StringRedisTemplate) null,
                1L, 1L, 10L, 5L, 10L, 5L
        );
        PlaceSearchService service = new PlaceSearchService(googleClient, cacheStore, quotaGuard);

        PlaceSearchService.PlaceSearchResponse first = service.search("이치란 라멘", "도쿄", 10L);
        assertFalse(first.cached());
        assertEquals(1, first.results().size());

        // 동일 검색어는 캐시 히트 → 전역 한도가 1회여도 429 없이 성공 & Google API 미호출
        PlaceSearchService.PlaceSearchResponse second = service.search("이치란 라멘", "도쿄", 10L);
        assertTrue(second.cached());
        assertEquals(1, second.results().size());
        verify(googleClient, times(1)).searchText(anyString(), anyInt());
    }

    @Test
    void googlePlacesExceptionRefundsQuotaAndDoesNotCacheFailure() {
        GooglePlacesClient googleClient = mock(GooglePlacesClient.class);
        when(googleClient.isConfigured()).thenReturn(true);
        when(googleClient.searchText(anyString(), anyInt()))
                .thenThrow(new ResponseStatusException(HttpStatus.BAD_GATEWAY, "upstream error"))
                .thenReturn(List.of(new PlaceSearchResult(
                        "ChIJ999", "도톤보리", "관광 · 명소", "오사카",
                        new BigDecimal("34.668"), new BigDecimal("135.501"), "tourist_attraction"
                )));

        PlaceSearchCacheStore cacheStore = new PlaceSearchCacheStore((org.springframework.data.redis.core.StringRedisTemplate) null);
        ExternalApiQuotaGuard quotaGuard = new ExternalApiQuotaGuard(
                (org.springframework.data.redis.core.StringRedisTemplate) null,
                1L, 1L, 10L, 5L, 10L, 5L
        );
        PlaceSearchService service = new PlaceSearchService(googleClient, cacheStore, quotaGuard);

        // 1차 호출 실패 → 502 예외 발생 & 쿼터 롤백
        assertThrows(ResponseStatusException.class, () -> service.search("도톤보리", "오사카", 20L));
        assertEquals(0L, quotaGuard.getTodayUsageSnapshot().get("google_places_search").get("used"));

        // 2차 재시도: 일일 한도가 1회이지만 1차가 롤백되었으므로 정상 성공
        PlaceSearchService.PlaceSearchResponse retry = service.search("도톤보리", "오사카", 20L);
        assertFalse(retry.cached());
        assertEquals(1, retry.results().size());
        assertEquals(1L, quotaGuard.getTodayUsageSnapshot().get("google_places_search").get("used"));
    }
}
