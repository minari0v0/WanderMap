package com.wandermap.wandermap.domain.preference;

import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users/me/preference")
@RequiredArgsConstructor
public class UserTravelPreferenceController {

    private final UserTravelPreferenceService userTravelPreferenceService;

    @GetMapping
    public ResponseEntity<UserTravelPreferenceResponse> getMyPreference() {
        UserTravelPreferenceResponse pref = userTravelPreferenceService.getMyPreference(
                SecurityUtils.getCurrentUserId()
        );
        if (pref == null) {
            return ResponseEntity.noContent().build();
        }
        return ResponseEntity.ok(pref);
    }

    @PutMapping
    public ResponseEntity<UserTravelPreferenceResponse> upsertMyPreference(
            @RequestBody UserTravelPreferenceRequest request
    ) {
        return ResponseEntity.ok(
                userTravelPreferenceService.upsertMyPreference(SecurityUtils.getCurrentUserId(), request)
        );
    }
}
