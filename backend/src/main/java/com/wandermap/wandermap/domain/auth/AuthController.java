package com.wandermap.wandermap.domain.auth;

import com.wandermap.wandermap.global.exception.UnauthorizedException;
import com.wandermap.wandermap.global.security.JwtTokenProvider;
import com.wandermap.wandermap.global.security.RefreshTokenStore;
import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final JwtTokenProvider jwtTokenProvider;
    private final RefreshTokenStore refreshTokenStore;

    @PostMapping("/signup")
    public ResponseEntity<?> signup(@RequestBody SignupRequest request) {
        try {
            UserResponse response = authService.signup(request);
            return ResponseEntity.ok(issueTokens(response));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/login")
    public ResponseEntity<?> login(@RequestBody LoginRequest request) {
        try {
            UserResponse response = authService.login(request);
            return ResponseEntity.ok(issueTokens(response));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/refresh")
    public ResponseEntity<?> refresh(@RequestBody(required = false) Map<String, String> body) {
        String refreshToken = body != null ? body.get("refreshToken") : null;
        Optional<JwtTokenProvider.JwtClaims> claimsOpt = jwtTokenProvider.parseAndValidate(refreshToken, "refresh");
        if (claimsOpt.isEmpty()) {
            return unauthorizedRefreshResponse("유효하지 않거나 만료된 리프레시 토큰입니다.");
        }

        JwtTokenProvider.JwtClaims claims = claimsOpt.get();
        if (!refreshTokenStore.exists(claims.userId(), claims.jti())) {
            return unauthorizedRefreshResponse("만료되었거나 이미 사용된 리프레시 토큰입니다.");
        }

        UserResponse user;
        try {
            user = authService.getMe(claims.userId());
        } catch (IllegalArgumentException e) {
            refreshTokenStore.delete(claims.userId(), claims.jti());
            return unauthorizedRefreshResponse("존재하지 않는 사용자입니다.");
        }

        refreshTokenStore.delete(claims.userId(), claims.jti());
        return ResponseEntity.ok(issueTokens(user));
    }

    @PostMapping("/logout")
    public ResponseEntity<?> logout(@RequestBody(required = false) Map<String, String> body) {
        String refreshToken = body != null ? body.get("refreshToken") : null;
        if (refreshToken != null && !refreshToken.isBlank()) {
            jwtTokenProvider.parseAndValidate(refreshToken, "refresh")
                    .ifPresent(claims -> refreshTokenStore.delete(claims.userId(), claims.jti()));
        }
        return ResponseEntity.ok(Map.of("message", "로그아웃 되었습니다."));
    }

    @GetMapping("/me")
    public ResponseEntity<?> getMe() {
        try {
            UserResponse response = authService.getMe(requireCurrentUserId());
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @GetMapping("/check-nickname")
    public ResponseEntity<?> checkNickname(@RequestParam String nickname) {
        try {
            boolean isDuplicate = authService.isNicknameDuplicate(nickname, SecurityUtils.getCurrentUserId());
            Map<String, Object> result = new java.util.LinkedHashMap<>();
            result.put("duplicate", isDuplicate);
            result.put("suggestedNickname", isDuplicate ? authService.suggestAvailableNickname(nickname, true) : null);
            return ResponseEntity.ok(result);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PutMapping("/profile")
    public ResponseEntity<?> updateProfile(@RequestBody Map<String, Object> body) {
        try {
            Long currentUserId = requireCurrentUserId();
            String nickname = body != null && body.get("nickname") != null ? String.valueOf(body.get("nickname")) : null;
            String profileImage = body != null && body.get("profileImage") != null ? String.valueOf(body.get("profileImage")) : null;
            String bio = body != null && body.get("bio") != null ? String.valueOf(body.get("bio")) : null;

            UserResponse response = authService.updateProfile(currentUserId, nickname, profileImage, bio);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/password")
    public ResponseEntity<?> changePassword(@RequestBody Map<String, Object> body) {
        try {
            Long currentUserId = requireCurrentUserId();
            String currentPassword = body != null && body.get("currentPassword") != null ? String.valueOf(body.get("currentPassword")) : null;
            String newPassword = body != null && body.get("newPassword") != null ? String.valueOf(body.get("newPassword")) : null;
            String newPasswordConfirm = body != null && body.get("newPasswordConfirm") != null ? String.valueOf(body.get("newPasswordConfirm")) : null;

            UserResponse updatedUser = authService.changePassword(currentUserId, currentPassword, newPassword, newPasswordConfirm);
            return ResponseEntity.ok(Map.of(
                    "message", "비밀번호가 성공적으로 변경되었습니다.",
                    "user", updatedUser
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/password-reset/request")
    public ResponseEntity<?> requestPasswordReset(@RequestBody Map<String, String> body) {
        try {
            String email = body != null ? body.get("email") : null;
            authService.requestPasswordReset(email);
            return ResponseEntity.ok(Map.of(
                    "message", "입력하신 이메일로 비밀번호 재설정 안내 메일을 보냈습니다. 메일함을 확인해 주세요."
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @GetMapping("/password-reset/verify")
    public ResponseEntity<?> verifyPasswordResetToken(@RequestParam String token) {
        boolean valid = authService.verifyPasswordResetToken(token);
        return ResponseEntity.ok(Map.of("valid", valid));
    }

    @PostMapping("/password-reset/confirm")
    public ResponseEntity<?> confirmPasswordReset(@RequestBody Map<String, String> body) {
        try {
            String token = body != null ? body.get("token") : null;
            String newPassword = body != null ? body.get("newPassword") : null;
            String newPasswordConfirm = body != null ? body.get("newPasswordConfirm") : null;
            authService.confirmPasswordReset(token, newPassword, newPasswordConfirm);
            return ResponseEntity.ok(Map.of(
                    "message", "비밀번호가 성공적으로 변경되었습니다. 새 비밀번호로 로그인해 주세요."
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/email/verification-request")
    public ResponseEntity<?> requestEmailVerification(@RequestBody(required = false) Map<String, Object> body) {
        try {
            Long currentUserId = requireCurrentUserId();
            String email = body != null && body.get("email") != null ? String.valueOf(body.get("email")) : null;

            String code = authService.sendEmailVerificationCode(currentUserId, email);
            return ResponseEntity.ok(Map.of(
                    "message", "인증 코드가 발송되었습니다. (유효시간 5분)",
                    "devCode", code
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/email/verify")
    public ResponseEntity<?> verifyEmail(@RequestBody Map<String, Object> body) {
        try {
            Long currentUserId = requireCurrentUserId();
            String email = body != null && body.get("email") != null ? String.valueOf(body.get("email")) : null;
            String code = body != null && body.get("code") != null ? String.valueOf(body.get("code")) : null;

            UserResponse updatedUser = authService.verifyEmailCode(currentUserId, email, code);
            return ResponseEntity.ok(Map.of(
                    "verified", true,
                    "message", "이메일 인증이 완료되었습니다.",
                    "user", updatedUser != null ? updatedUser : Map.of()
            ));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/social/{provider}")
    public ResponseEntity<?> linkSocial(
            @PathVariable String provider,
            @RequestBody(required = false) Map<String, Object> body
    ) {
        try {
            Long currentUserId = requireCurrentUserId();
            String oauthId = body != null && body.get("oauthId") != null ? String.valueOf(body.get("oauthId")) : null;

            UserResponse response = authService.linkSocial(currentUserId, provider, oauthId);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @DeleteMapping("/social/{provider}")
    public ResponseEntity<?> unlinkSocial(@PathVariable String provider) {
        try {
            UserResponse response = authService.unlinkSocial(requireCurrentUserId(), provider);
            return ResponseEntity.ok(response);
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @DeleteMapping("/withdraw")
    public ResponseEntity<?> withdraw() {
        try {
            authService.withdraw(requireCurrentUserId());
            return ResponseEntity.ok(Map.of("message", "회원 탈퇴가 완료되었습니다."));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    private AuthTokenResponse issueTokens(UserResponse user) {
        String accessToken = jwtTokenProvider.generateAccessToken(user.getId(), user.getEmail());
        JwtTokenProvider.RefreshTokenResult refreshResult = jwtTokenProvider.generateRefreshToken(user.getId(), user.getEmail());
        refreshTokenStore.save(user.getId(), refreshResult.jti(), Duration.ofMillis(refreshResult.ttlMillis()));
        return AuthTokenResponse.builder()
                .user(user)
                .accessToken(accessToken)
                .refreshToken(refreshResult.token())
                .build();
    }

    private static Long requireCurrentUserId() {
        Long authUserId = SecurityUtils.getCurrentUserId();
        if (authUserId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        return authUserId;
    }

    private static ResponseEntity<Map<String, Object>> unauthorizedRefreshResponse(String message) {
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body(Map.of(
                "status", 401,
                "error", message,
                "message", message
        ));
    }
}
