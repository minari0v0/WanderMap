package com.wandermap.wandermap.domain.place;

import com.wandermap.wandermap.global.quota.ExternalApiQuotaGuard;
import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/places")
@RequiredArgsConstructor
public class PlaceSearchController {

    private final PlaceSearchService placeSearchService;

    @GetMapping("/search")
    public ResponseEntity<PlaceSearchService.PlaceSearchResponse> searchPlaces(
            @RequestParam String query,
            @RequestParam(required = false) String destination
    ) {
        Long userId = SecurityUtils.getCurrentUserId();
        return ResponseEntity.ok(placeSearchService.search(query, destination, userId));
    }

    @PostMapping("/map-load-authorize")
    public ResponseEntity<Map<String, Object>> authorizeMapLoad() {
        Long userId = SecurityUtils.getCurrentUserId();
        ExternalApiQuotaGuard.QuotaResult result = placeSearchService.authorizeMapLoad(userId);
        return ResponseEntity.ok(Map.of(
                "allowed", true,
                "globalRemaining", result.globalRemaining(),
                "userRemaining", result.userRemaining()
        ));
    }
}
