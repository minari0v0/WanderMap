package com.wandermap.wandermap.domain.auth;

import com.wandermap.wandermap.global.exception.UnauthorizedException;
import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/users/me")
@RequiredArgsConstructor
public class UserSettingsController {

    private final UserRepository userRepository;
    private final UserSocialAccountRepository userSocialAccountRepository;

    @PatchMapping("/settings")
    @Transactional
    public ResponseEntity<UserResponse> updateMySettings(@RequestBody Map<String, String> body) {
        Long userId = SecurityUtils.getCurrentUserId();
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UnauthorizedException("로그인이 필요합니다."));

        String rawFont = body != null ? body.get("recordFont") : null;
        RecordFont parsed = RecordFont.parseOrThrow(rawFont);
        user.updateRecordFont(parsed.getCode());

        List<String> linkedProviders = userSocialAccountRepository.findByUserId(user.getId()).stream()
                .map(UserSocialAccount::getProvider)
                .toList();

        return ResponseEntity.ok(UserResponse.from(user, linkedProviders));
    }
}
