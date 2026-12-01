package com.wandermap.wandermap.domain.place;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.Map;

@Slf4j
@Component
public class GooglePlacesClient {

    private static final String PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText";
    // Pro 티어 최소 필드만 요청하여 무료 한도(월 5,000회) 유지
    private static final String FIELD_MASK =
            "places.id,places.displayName,places.formattedAddress,places.location,places.primaryType,places.primaryTypeDisplayName";

    private final String apiKey;
    private final RestClient restClient;

    public GooglePlacesClient(@Value("${app.google.maps-api-key:}") String apiKey) {
        this.apiKey = apiKey != null ? apiKey.trim() : "";
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(5));
        factory.setReadTimeout(Duration.ofSeconds(5));
        this.restClient = RestClient.builder().requestFactory(factory).build();
    }

    public boolean isConfigured() {
        return !apiKey.isEmpty();
    }

    @SuppressWarnings("unchecked")
    public List<PlaceSearchResult> searchText(String textQuery, int maxResults) {
        if (!isConfigured()) {
            throw new ResponseStatusException(
                    HttpStatus.SERVICE_UNAVAILABLE,
                    "Google Places API 키가 설정되지 않았습니다."
            );
        }

        Map<String, Object> body = Map.of(
                "textQuery", textQuery,
                "languageCode", "ko",
                "maxResultCount", Math.max(1, Math.min(8, maxResults))
        );

        try {
            Map<String, Object> response = restClient.post()
                    .uri(PLACES_SEARCH_URL)
                    .contentType(MediaType.APPLICATION_JSON)
                    .header("X-Goog-Api-Key", apiKey)
                    .header("X-Goog-FieldMask", FIELD_MASK)
                    .body(body)
                    .retrieve()
                    .body(Map.class);

            if (response == null || !(response.get("places") instanceof List<?> rawPlaces)) {
                return Collections.emptyList();
            }

            List<PlaceSearchResult> results = new ArrayList<>(rawPlaces.size());
            for (Object item : rawPlaces) {
                if (!(item instanceof Map<?, ?> placeMap)) continue;
                String id = asString(placeMap.get("id"));
                String name = extractLocalizedText(placeMap.get("displayName"));
                if (name.isBlank()) continue;

                String address = asString(placeMap.get("formattedAddress"));
                String primaryType = asString(placeMap.get("primaryType"));
                BigDecimal lat = null;
                BigDecimal lng = null;
                if (placeMap.get("location") instanceof Map<?, ?> loc) {
                    lat = asBigDecimal(loc.get("latitude"));
                    lng = asBigDecimal(loc.get("longitude"));
                }

                results.add(new PlaceSearchResult(
                        id.isBlank() ? null : id,
                        name,
                        mapCategory(primaryType),
                        address,
                        lat,
                        lng,
                        primaryType.isBlank() ? null : primaryType
                ));
            }
            return results;
        } catch (ResponseStatusException e) {
            throw e;
        } catch (Exception e) {
            log.error("[GooglePlaces] searchText failed. query={}, cause={}", textQuery, e.getMessage());
            throw new ResponseStatusException(
                    HttpStatus.BAD_GATEWAY,
                    "장소 검색 중 외부 지도 API 오류가 발생했습니다. 잠시 후 다시 시도해 주세요."
            );
        }
    }

    private static String extractLocalizedText(Object raw) {
        if (raw instanceof Map<?, ?> map) {
            return asString(map.get("text"));
        }
        return asString(raw);
    }

    private static String mapCategory(String primaryType) {
        if (primaryType == null || primaryType.isBlank()) {
            return "관광 · 명소";
        }
        String t = primaryType.toLowerCase(Locale.ROOT);
        if (t.contains("cafe") || t.contains("coffee") || t.contains("bakery") || t.contains("dessert") || t.contains("tea_house")) {
            return "카페 · 디저트";
        }
        if (t.contains("restaurant") || t.contains("food") || t.contains("bar") || t.contains("pub")
                || t.contains("ramen") || t.contains("sushi") || t.contains("steak") || t.contains("meal")) {
            return "맛집";
        }
        if (t.contains("hotel") || t.contains("lodging") || t.contains("resort") || t.contains("hostel")
                || t.contains("motel") || t.contains("guest_house") || t.contains("inn")) {
            return "숙소";
        }
        if (t.contains("shop") || t.contains("store") || t.contains("mall") || t.contains("market")
                || t.contains("department") || t.contains("boutique")) {
            return "쇼핑";
        }
        return "관광 · 명소";
    }

    private static String asString(Object raw) {
        return raw == null ? "" : String.valueOf(raw).trim();
    }

    private static BigDecimal asBigDecimal(Object raw) {
        if (raw == null) return null;
        try {
            return new BigDecimal(String.valueOf(raw));
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
