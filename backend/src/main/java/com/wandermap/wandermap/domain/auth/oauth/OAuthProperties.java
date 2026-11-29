package com.wandermap.wandermap.domain.auth.oauth;

import lombok.Getter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Getter
@Component
public class OAuthProperties {

    private final String frontendUrl;
    private final String backendUrl;

    private final String googleClientId;
    private final String googleClientSecret;

    private final String kakaoClientId;
    private final String kakaoClientSecret;

    private final String naverClientId;
    private final String naverClientSecret;

    public OAuthProperties(
            @Value("${app.frontend-url:http://localhost:3000}") String frontendUrl,
            @Value("${app.backend-url:http://localhost:8080}") String backendUrl,
            @Value("${app.oauth.google.client-id:}") String googleClientId,
            @Value("${app.oauth.google.client-secret:}") String googleClientSecret,
            @Value("${app.oauth.kakao.client-id:}") String kakaoClientId,
            @Value("${app.oauth.kakao.client-secret:}") String kakaoClientSecret,
            @Value("${app.oauth.naver.client-id:}") String naverClientId,
            @Value("${app.oauth.naver.client-secret:}") String naverClientSecret
    ) {
        this.frontendUrl = trimTrailingSlash(frontendUrl, "http://localhost:3000");
        this.backendUrl = trimTrailingSlash(backendUrl, "http://localhost:8080");
        this.googleClientId = safeTrim(googleClientId);
        this.googleClientSecret = safeTrim(googleClientSecret);
        this.kakaoClientId = safeTrim(kakaoClientId);
        this.kakaoClientSecret = safeTrim(kakaoClientSecret);
        this.naverClientId = safeTrim(naverClientId);
        this.naverClientSecret = safeTrim(naverClientSecret);
    }

    public boolean isConfigured(String provider) {
        if (provider == null) return false;
        return switch (provider.toUpperCase()) {
            case "GOOGLE" -> !googleClientId.isEmpty() && !googleClientSecret.isEmpty();
            case "KAKAO" -> !kakaoClientId.isEmpty();
            case "NAVER" -> !naverClientId.isEmpty() && !naverClientSecret.isEmpty();
            default -> false;
        };
    }

    public String getRedirectUri(String provider) {
        return backendUrl + "/api/auth/oauth/" + provider.toLowerCase() + "/callback";
    }

    private static String safeTrim(String val) {
        return val == null ? "" : val.trim();
    }

    private static String trimTrailingSlash(String val, String fallback) {
        String base = (val == null || val.isBlank()) ? fallback : val.trim();
        return base.replaceAll("/+$", "");
    }
}
