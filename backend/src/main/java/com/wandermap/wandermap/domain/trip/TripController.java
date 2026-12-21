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
    private final TripAccessGuard tripAccessGuard;
    private final TripRevisionService tripRevisionService;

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

    @GetMapping("/{tripId}/revision")
    public ResponseEntity<java.util.Map<String, Long>> getTripRevision(@PathVariable Long tripId) {
        tripAccessGuard.requireMemberExists(tripId, SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(java.util.Map.of("rev", tripRevisionService.getRevision(tripId)));
    }

    @GetMapping("/shared/{inviteCode}/revision")
    public ResponseEntity<java.util.Map<String, Long>> getSharedTripRevision(@PathVariable String inviteCode) {
        return ResponseEntity.ok(java.util.Map.of("rev", tripRevisionService.getRevisionByInviteCode(inviteCode)));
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
                request
        );
        return ResponseEntity.ok(response);
    }

    @PatchMapping("/{tripId}/diary/font")
    public ResponseEntity<TripResponse> updateTripDiaryFont(
            @PathVariable Long tripId,
            @RequestBody java.util.Map<String, String> body
    ) {
        String font = body != null ? body.get("font") : null;
        TripResponse response = tripService.updateTripDiaryFont(
                tripId,
                SecurityUtils.getCurrentUserId(),
                font
        );
        return ResponseEntity.ok(response);
    }

    @PatchMapping("/{tripId}")
    public ResponseEntity<TripResponse> updateTrip(
            @PathVariable Long tripId,
            @RequestBody TripUpdateRequest request
    ) {
        TripResponse response = tripService.updateTrip(
                tripId,
                SecurityUtils.getCurrentUserId(),
                request
        );
        return ResponseEntity.ok(response);
    }

    @PatchMapping("/{tripId}/status")
    public ResponseEntity<TripResponse> updateTripStatus(
            @PathVariable Long tripId,
            @RequestBody java.util.Map<String, String> body
    ) {
        String status = body != null ? body.get("status") : null;
        return ResponseEntity.ok(
                tripService.updateTripStatus(tripId, SecurityUtils.getCurrentUserId(), status)
        );
    }

    @PostMapping("/{tripId}/invite-code/regenerate")
    public ResponseEntity<TripResponse> regenerateInviteCode(@PathVariable Long tripId) {
        TripResponse response = tripService.regenerateInviteCode(
                tripId,
                SecurityUtils.getCurrentUserId()
        );
        return ResponseEntity.ok(response);
    }

    @PostMapping("/{tripId}/leave")
    public ResponseEntity<java.util.Map<String, Object>> leaveTrip(@PathVariable Long tripId) {
        return ResponseEntity.ok(tripService.leaveTrip(tripId, SecurityUtils.getCurrentUserId()));
    }

    @DeleteMapping("/{tripId}/members/{memberUserId}")
    public ResponseEntity<TripResponse> removeMember(
            @PathVariable Long tripId,
            @PathVariable Long memberUserId
    ) {
        TripResponse response = tripService.removeMember(
                tripId,
                SecurityUtils.getCurrentUserId(),
                memberUserId
        );
        return ResponseEntity.ok(response);
    }

    @DeleteMapping("/{tripId}")
    public ResponseEntity<java.util.Map<String, Object>> deleteTrip(@PathVariable Long tripId) {
        tripService.deleteTrip(tripId, SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(java.util.Map.of("deleted", true));
    }
}
