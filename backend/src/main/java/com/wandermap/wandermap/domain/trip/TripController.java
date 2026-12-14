package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/trips")
@RequiredArgsConstructor
public class TripController {

    private final TripService tripService;

    @PostMapping
    public ResponseEntity<TripResponse> createTrip(@RequestBody TripCreateRequest request) {
        request.setUserId(SecurityUtils.getCurrentUserId());
        TripResponse response = tripService.createTrip(request);
        return ResponseEntity.ok(response);
    }

    @PostMapping("/join/{inviteCode}")
    public ResponseEntity<TripResponse> joinTrip(@PathVariable String inviteCode) {
        TripResponse response = tripService.joinTrip(inviteCode, SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(response);
    }

    @GetMapping("/{idOrCode}")
    public ResponseEntity<TripResponse> getTrip(@PathVariable String idOrCode) {
        Long userId = SecurityUtils.getCurrentUserId();
        if (idOrCode != null && idOrCode.matches("^\\d+$")) {
            return ResponseEntity.ok(tripService.getTrip(Long.parseLong(idOrCode), userId));
        }
        return ResponseEntity.ok(tripService.getTripByInviteCodeForMember(idOrCode, userId));
    }

    @GetMapping("/invite/{inviteCode}")
    public ResponseEntity<TripInvitePreviewResponse> getTripByInviteCode(@PathVariable String inviteCode) {
        TripInvitePreviewResponse response = tripService.getTripInvitePreview(inviteCode);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/shared/{inviteCode}")
    public ResponseEntity<SharedTripResponse> getSharedTrip(@PathVariable String inviteCode) {
        return ResponseEntity.ok(tripService.getSharedTrip(inviteCode));
    }

    @GetMapping("/my")
    public ResponseEntity<java.util.List<TripResponse>> getMyTrips() {
        java.util.List<TripResponse> response = tripService.getMyTrips(SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(response);
    }

    @PatchMapping("/{tripId}/diary")
    public ResponseEntity<TripResponse> updateTripDiary(
            @PathVariable Long tripId,
            @RequestBody TripDiaryUpdateRequest request
    ) {
        TripResponse response = tripService.updateTripDiary(
                tripId,
                SecurityUtils.getCurrentUserId(),
                request != null ? request.getDiaryMemo() : null
        );
        return ResponseEntity.ok(response);
    }
}
