package com.wandermap.wandermap.domain.preference;

import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/trips/{tripId}/preferences")
@RequiredArgsConstructor
public class PreferenceController {

    private final PreferenceService preferenceService;

    @PostMapping
    public ResponseEntity<PreferenceResponse> submitPreference(
            @PathVariable Long tripId,
            @RequestBody PreferenceSubmitRequest request) {
        request.setUserId(SecurityUtils.getCurrentUserId());
        PreferenceResponse response = preferenceService.submitPreference(tripId, request);
        return ResponseEntity.ok(response);
    }

    @GetMapping("/me")
    public ResponseEntity<PreferenceResponse> getMyPreference(@PathVariable Long tripId) {
        PreferenceResponse response = preferenceService.getMyPreference(tripId, SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(response);
    }

    @GetMapping
    public ResponseEntity<List<PreferenceResponse>> getTripPreferences(@PathVariable Long tripId) {
        List<PreferenceResponse> responses = preferenceService.getTripPreferences(tripId, SecurityUtils.getCurrentUserId());
        return ResponseEntity.ok(responses);
    }
}
