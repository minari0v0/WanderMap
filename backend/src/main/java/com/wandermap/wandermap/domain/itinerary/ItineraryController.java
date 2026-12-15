package com.wandermap.wandermap.domain.itinerary;

import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/trips/{tripId}/itinerary")
@RequiredArgsConstructor
public class ItineraryController {

    private final ItineraryService itineraryService;

    @GetMapping
    public ResponseEntity<TripItineraryResponse> getItinerary(
            @PathVariable Long tripId
    ) {
        return ResponseEntity.ok(itineraryService.getTripItinerary(tripId, SecurityUtils.getCurrentUserId()));
    }

    @PutMapping("/days/{dayNumber}/memo")
    public ResponseEntity<TripItineraryResponse> updateDayMemo(
            @PathVariable Long tripId,
            @PathVariable int dayNumber,
            @RequestBody Map<String, Object> body
    ) {
        String memo = body.get("memo") != null ? String.valueOf(body.get("memo")) : "";
        return ResponseEntity.ok(itineraryService.updateDayMemo(tripId, dayNumber, memo, SecurityUtils.getCurrentUserId()));
    }

    @PostMapping("/places")
    public ResponseEntity<TripItineraryResponse> addPlace(
            @PathVariable Long tripId,
            @RequestBody AddPlaceRequest request
    ) {
        request.setUserId(SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(itineraryService.addPlace(tripId, request));
    }

    @PostMapping("/places/batch")
    public ResponseEntity<TripItineraryResponse> addPlacesBatch(
            @PathVariable Long tripId,
            @RequestBody BatchAddPlacePayload payload
    ) {
        return ResponseEntity.ok(
                itineraryService.addPlacesBatch(
                        tripId,
                        payload.getPlaces(),
                        payload.isReplaceAll(),
                        SecurityUtils.getCurrentUserId()
                )
        );
    }

    @PutMapping("/places/{itineraryPlaceId}")
    public ResponseEntity<TripItineraryResponse> updatePlaceDiary(
            @PathVariable Long tripId,
            @PathVariable Long itineraryPlaceId,
            @RequestBody UpdatePlaceDiaryRequest request
    ) {
        return ResponseEntity.ok(itineraryService.updatePlaceDiary(tripId, itineraryPlaceId, request, SecurityUtils.getCurrentUserId()));
    }

    @DeleteMapping("/places/{itineraryPlaceId}")
    public ResponseEntity<TripItineraryResponse> deletePlace(
            @PathVariable Long tripId,
            @PathVariable Long itineraryPlaceId
    ) {
        return ResponseEntity.ok(itineraryService.deletePlace(tripId, itineraryPlaceId, SecurityUtils.getCurrentUserId()));
    }

    @PatchMapping("/places/{itineraryPlaceId}/day")
    public ResponseEntity<TripItineraryResponse> movePlaceToDay(
            @PathVariable Long tripId,
            @PathVariable Long itineraryPlaceId,
            @RequestBody Map<String, Object> body
    ) {
        Object rawDay = body != null ? body.get("dayNumber") : null;
        if (rawDay == null) {
            throw new IllegalArgumentException("이동할 일차(dayNumber)를 지정해 주세요.");
        }
        int dayNumber = Integer.parseInt(String.valueOf(rawDay));
        return ResponseEntity.ok(
                itineraryService.movePlaceToDay(tripId, itineraryPlaceId, dayNumber, SecurityUtils.getCurrentUserId())
        );
    }

    @PutMapping("/days/{dayNumber}/reorder")
    public ResponseEntity<TripItineraryResponse> reorderDayPlaces(
            @PathVariable Long tripId,
            @PathVariable int dayNumber,
            @RequestBody ReorderPayload payload
    ) {
        return ResponseEntity.ok(
                itineraryService.reorderDayPlaces(tripId, dayNumber, payload.getPlaceIds(), SecurityUtils.getCurrentUserId())
        );
    }

    @PostMapping("/places/{itineraryPlaceId}/vote")
    public ResponseEntity<PlaceVoteResponse> votePlace(
            @PathVariable Long tripId,
            @PathVariable Long itineraryPlaceId,
            @RequestBody Map<String, Object> body
    ) {
        String voteType = body.get("voteType") != null ? String.valueOf(body.get("voteType")) : "UP";
        return ResponseEntity.ok(itineraryService.votePlace(tripId, itineraryPlaceId, SecurityUtils.getCurrentUserId(), voteType));
    }

    @Data
    public static class BatchAddPlacePayload {
        private List<AddPlaceRequest> places;
        private boolean replaceAll;
        private Long userId;
    }

    @Data
    public static class ReorderPayload {
        private List<Long> placeIds;
        private Long userId;
    }
}

