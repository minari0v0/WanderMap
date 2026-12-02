package com.wandermap.wandermap.domain.auth.oauth;

import com.wandermap.wandermap.domain.auth.AuthTokenResponse;
import com.wandermap.wandermap.domain.auth.UserResponse;
import com.wandermap.wandermap.global.security.JwtTokenProvider;
import com.wandermap.wandermap.global.security.RefreshTokenStore;
import com.wandermap.wandermap.global.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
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

    private static final String OAUTH_NONCE_COOKIE = "oauth_nonce";

    private final OAuthService oauthService;
    private final OAuthProperties oauthProperties;
    private final JwtTokenProvider jwtTokenProvider;
    private final RefreshTokenStore refreshTokenStore;

    @GetMapping("/{provider}/authorize")
    public ResponseEntity<Void> authorize(
            @PathVariable String provider,
            @RequestParam(required = false, defaultValue = "/") String redirect
    ) {
        OAuthService.AuthorizeRedirect result = oauthService.buildLoginAuthorizeRedirect(provider, redirect);
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(result.url()).toASCIIString());
        if (result.nonce() != null && !result.nonce().isBlank()) {
            builder.header(HttpHeaders.SET_COOKIE, buildNonceCookie(result.nonce(), Duration.ofMinutes(5)).toString());
        }
        return builder.build();
    }

    @PostMapping("/{provider}/link-url")
    public ResponseEntity<?> createLinkUrl(@PathVariable String provider) {
        try {
            Long currentUserId = SecurityUtils.getCurrentUserId();
            String authorizeUrl = oauthService.createLinkStartUrl(provider, currentUserId);
            return ResponseEntity.ok(Map.of("authorizeUrl", authorizeUrl));
        } catch (IllegalArgumentException e) {
            return ResponseEntity.badRequest().body(Map.of("error", e.getMessage(), "message", e.getMessage()));
        }
    }

    @GetMapping("/{provider}/link-start")
    public ResponseEntity<Void> startLink(
            @PathVariable String provider,
            @RequestParam(required = false) String ticket
    ) {
        OAuthService.AuthorizeRedirect result = oauthService.startLinkAuthorize(provider, ticket);
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, URI.create(result.url()).toASCIIString());
        if (result.nonce() != null && !result.nonce().isBlank()) {
            builder.header(HttpHeaders.SET_COOKIE, buildNonceCookie(result.nonce(), Duration.ofMinutes(5)).toString());
        }
        return builder.build();
    }

    @GetMapping("/{provider}/callback")
    public ResponseEntity<Void> callback(
            @PathVariable String provider,
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error,
            @CookieValue(name = OAUTH_NONCE_COOKIE, required = false) String cookieNonce
    ) {
        String redirectUrl = oauthService.handleCallback(provider, code, state, error, cookieNonce);
        return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.SET_COOKIE, buildNonceCookie("", Duration.ZERO).toString())
                .header(HttpHeaders.LOCATION, URI.create(redirectUrl).toASCIIString())
                .build();
    }

    private ResponseCookie buildNonceCookie(String value, Duration maxAge) {
        boolean secure = oauthProperties.getBackendUrl().toLowerCase().startsWith("https://");
        return ResponseCookie.from(OAUTH_NONCE_COOKIE, value)
                .httpOnly(true)
                .secure(secure)
                .sameSite("Lax")
                .path("/api/auth/oauth")
                .maxAge(maxAge)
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

    @PostMapping("/link-confirm")
    public ResponseEntity<Map<String, Object>> confirmLink(@RequestBody Map<String, String> body) {
        String code = body != null ? body.get("code") : null;
        Long currentUserId = SecurityUtils.getCurrentUserId();
        OAuthService.LinkConfirmResult result = oauthService.confirmLink(code, currentUserId);
        return ResponseEntity.ok(Map.of(
                "provider", result.provider(),
                "user", result.user()
        ));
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
