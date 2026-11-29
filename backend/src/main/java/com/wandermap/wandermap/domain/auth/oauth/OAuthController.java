package com.wandermap.wandermap.domain.auth.oauth;

import com.wandermap.wandermap.domain.auth.AuthTokenResponse;
import com.wandermap.wandermap.domain.auth.UserResponse;
import com.wandermap.wandermap.global.security.JwtTokenProvider;
import com.wandermap.wandermap.global.security.RefreshTokenStore;
import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.net.URI;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/auth/oauth")
@RequiredArgsConstructor
public class OAuthController {

    private final OAuthService oauthService;
    private final JwtTokenProvider jwtTokenProvider;
    private final RefreshTokenStore refreshTokenStore;

    @GetMapping("/{provider}/authorize")
    public ResponseEntity<Void> authorize(
            @PathVariable String provider,
            @RequestParam(required = false, defaultValue = "/") String redirect
    ) {
        String targetUrl = oauthService.buildLoginAuthorizeUrl(provider, redirect);
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(targetUrl).toASCIIString())
                .build();
    }

    @PostMapping("/{provider}/link-url")
    public ResponseEntity<?> createLinkUrl(@PathVariable String provider) {
        try {
            Long currentUserId = SecurityUtils.getCurrentUserId();
            String authorizeUrl = oauthService.buildLinkAuthorizeUrl(provider, currentUserId);
            return ResponseEntity.ok(Map.of("authorizeUrl", authorizeUrl));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @GetMapping("/{provider}/callback")
    public ResponseEntity<Void> callback(
            @PathVariable String provider,
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error
    ) {
        String redirectUrl = oauthService.handleCallback(provider, code, state, error);
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(redirectUrl).toASCIIString())
                .build();
    }

    @GetMapping("/random-nickname")
    public ResponseEntity<Map<String, String>> getRandomNickname() {
        return ResponseEntity.ok(Map.of("nickname", oauthService.generateUniqueRandomNickname()));
    }

    @GetMapping("/pending/{ticket}")
    public ResponseEntity<?> getPendingSignup(@PathVariable String ticket) {
        try {
            return ResponseEntity.ok(oauthService.getPendingSignup(ticket));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/complete-signup")
    public ResponseEntity<?> completeSocialSignup(@RequestBody Map<String, Object> body) {
        try {
            String ticket = body != null && body.get("ticket") != null ? String.valueOf(body.get("ticket")) : null;
            String nickname = body != null && body.get("nickname") != null ? String.valueOf(body.get("nickname")) : null;
            Boolean useOauthProfileImage = body != null && body.get("useOauthProfileImage") != null
                    ? Boolean.valueOf(String.valueOf(body.get("useOauthProfileImage")))
                    : Boolean.FALSE;
            String defaultProfileImage = body != null && body.get("defaultProfileImage") != null
                    ? String.valueOf(body.get("defaultProfileImage"))
                    : null;

            OAuthService.OAuthLoginResult result = oauthService.completeSocialSignup(
                    ticket,
                    nickname,
                    useOauthProfileImage,
                    defaultProfileImage
            );
            return ResponseEntity.ok(buildAuthResponse(result));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @PostMapping("/exchange")
    public ResponseEntity<?> exchangeCode(@RequestBody Map<String, String> body) {
        try {
            String code = body != null ? body.get("code") : null;
            OAuthService.OAuthLoginResult result = oauthService.exchangeLoginCode(code);
            return ResponseEntity.ok(buildAuthResponse(result));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    private Map<String, Object> buildAuthResponse(OAuthService.OAuthLoginResult result) {
        UserResponse user = result.user();
        String accessToken = jwtTokenProvider.generateAccessToken(user.getId(), user.getEmail());
        JwtTokenProvider.RefreshTokenResult refreshResult = jwtTokenProvider.generateRefreshToken(user.getId(), user.getEmail());
        refreshTokenStore.save(user.getId(), refreshResult.jti(), Duration.ofMillis(refreshResult.ttlMillis()));

        AuthTokenResponse tokens = AuthTokenResponse.builder()
                .user(user)
                .accessToken(accessToken)
                .refreshToken(refreshResult.token())
                .build();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("user", tokens.getUser());
        body.put("accessToken", tokens.getAccessToken());
        body.put("refreshToken", tokens.getRefreshToken());
        body.put("redirect", result.redirect());
        return body;
    }
}
