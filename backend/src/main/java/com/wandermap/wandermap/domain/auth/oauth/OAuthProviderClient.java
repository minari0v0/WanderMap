package com.wandermap.wandermap.domain.auth.oauth;

import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.util.Map;

@Slf4j
@Component
public class OAuthProviderClient {

    private final OAuthProperties properties;
    private final RestClient restClient;

    public record OAuthUserProfile(
            String provider,
            String oauthId,
            String email,
            boolean emailVerified,
            String nickname,
            String profileImage
    ) {}

    public OAuthProviderClient(OAuthProperties properties) {
        this.properties = properties;
        this.restClient = RestClient.create();
    }

    public String buildAuthorizeUrl(String provider, String state) {
        String upper = provider.toUpperCase();
        String redirectUri = properties.getRedirectUri(upper);

        return switch (upper) {
            case "GOOGLE" -> UriComponentsBuilder.fromUriString("https://accounts.google.com/o/oauth2/v2/auth")
                    .queryParam("client_id", properties.getGoogleClientId())
                    .queryParam("redirect_uri", redirectUri)
                    .queryParam("response_type", "code")
                    .queryParam("scope", "openid email profile")
                    .queryParam("state", state)
                    .queryParam("prompt", "select_account")
                    .build()
                    .encode()
                    .toUriString();
            case "KAKAO" -> UriComponentsBuilder.fromUriString("https://kauth.kakao.com/oauth/authorize")
                    .queryParam("client_id", properties.getKakaoClientId())
                    .queryParam("redirect_uri", redirectUri)
                    .queryParam("response_type", "code")
                    .queryParam("state", state)
                    .build()
                    .encode()
                    .toUriString();
            case "NAVER" -> UriComponentsBuilder.fromUriString("https://nid.naver.com/oauth2.0/authorize")
                    .queryParam("client_id", properties.getNaverClientId())
                    .queryParam("redirect_uri", redirectUri)
                    .queryParam("response_type", "code")
                    .queryParam("state", state)
                    .build()
                    .encode()
                    .toUriString();
            default -> throw new IllegalArgumentException("지원하지 않는 소셜 로그인입니다: " + provider);
        };
    }

    public OAuthUserProfile fetchUserProfile(String provider, String code, String state) {
        String upper = provider.toUpperCase();
        return switch (upper) {
            case "GOOGLE" -> fetchGoogleProfile(code);
            case "KAKAO" -> fetchKakaoProfile(code);
            case "NAVER" -> fetchNaverProfile(code, state);
            default -> throw new IllegalArgumentException("지원하지 않는 소셜 로그인입니다: " + provider);
        };
    }

    @SuppressWarnings("unchecked")
    private OAuthUserProfile fetchGoogleProfile(String code) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("client_id", properties.getGoogleClientId());
        form.add("client_secret", properties.getGoogleClientSecret());
        form.add("redirect_uri", properties.getRedirectUri("GOOGLE"));
        form.add("code", code);

        Map<String, Object> tokenRes = restClient.post()
                .uri("https://oauth2.googleapis.com/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(Map.class);

        String accessToken = requireAccessToken("GOOGLE", tokenRes);

        Map<String, Object> profile = restClient.get()
                .uri("https://www.googleapis.com/oauth2/v3/userinfo")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .retrieve()
                .body(Map.class);

        if (profile == null || profile.get("sub") == null) {
            throw new IllegalStateException("Google 사용자 정보를 불러오지 못했습니다.");
        }

        boolean emailVerified = asBoolean(profile.get("email_verified"));
        return new OAuthUserProfile(
                "GOOGLE",
                String.valueOf(profile.get("sub")),
                asNullableString(profile.get("email")),
                emailVerified,
                asNullableString(profile.get("name")),
                asNullableString(profile.get("picture"))
        );
    }

    @SuppressWarnings("unchecked")
    private OAuthUserProfile fetchKakaoProfile(String code) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("client_id", properties.getKakaoClientId());
        if (!properties.getKakaoClientSecret().isEmpty()) {
            form.add("client_secret", properties.getKakaoClientSecret());
        }
        form.add("redirect_uri", properties.getRedirectUri("KAKAO"));
        form.add("code", code);

        Map<String, Object> tokenRes = restClient.post()
                .uri("https://kauth.kakao.com/oauth/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(Map.class);

        String accessToken = requireAccessToken("KAKAO", tokenRes);

        Map<String, Object> body = restClient.get()
                .uri("https://kapi.kakao.com/v2/user/me")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .retrieve()
                .body(Map.class);

        if (body == null || body.get("id") == null) {
            throw new IllegalStateException("Kakao 사용자 정보를 불러오지 못했습니다.");
        }

        String oauthId = String.valueOf(body.get("id"));
        String email = null;
        boolean emailVerified = false;
        String nickname = null;
        String profileImage = null;

        if (body.get("kakao_account") instanceof Map<?, ?> account) {
            email = asNullableString(account.get("email"));
            emailVerified = asBoolean(account.get("is_email_verified")) && asBoolean(account.get("is_email_valid"));
            if (account.get("profile") instanceof Map<?, ?> profileMap) {
                nickname = asNullableString(profileMap.get("nickname"));
                profileImage = asNullableString(profileMap.get("profile_image_url"));
            }
        }

        return new OAuthUserProfile("KAKAO", oauthId, email, emailVerified, nickname, profileImage);
    }

    @SuppressWarnings("unchecked")
    private OAuthUserProfile fetchNaverProfile(String code, String state) {
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "authorization_code");
        form.add("client_id", properties.getNaverClientId());
        form.add("client_secret", properties.getNaverClientSecret());
        form.add("code", code);
        form.add("state", state != null ? state : "");

        Map<String, Object> tokenRes = restClient.post()
                .uri("https://nid.naver.com/oauth2.0/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(form)
                .retrieve()
                .body(Map.class);

        String accessToken = requireAccessToken("NAVER", tokenRes);

        Map<String, Object> body = restClient.get()
                .uri("https://openapi.naver.com/v1/nid/me")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .retrieve()
                .body(Map.class);

        if (body == null || !(body.get("response") instanceof Map<?, ?> response) || response.get("id") == null) {
            throw new IllegalStateException("Naver 사용자 정보를 불러오지 못했습니다.");
        }

        String nickname = asNullableString(response.get("nickname"));
        if (nickname == null) {
            nickname = asNullableString(response.get("name"));
        }

        return new OAuthUserProfile(
                "NAVER",
                String.valueOf(response.get("id")),
                asNullableString(response.get("email")),
                false,
                nickname,
                asNullableString(response.get("profile_image"))
        );
    }

    private static String requireAccessToken(String provider, Map<String, Object> tokenRes) {
        if (tokenRes == null || tokenRes.get("access_token") == null) {
            throw new IllegalStateException(provider + " 액세스 토큰 발급에 실패했습니다.");
        }
        return String.valueOf(tokenRes.get("access_token"));
    }

    private static boolean asBoolean(Object raw) {
        if (raw instanceof Boolean b) return b;
        if (raw instanceof String s) return "true".equalsIgnoreCase(s.trim());
        return false;
    }

    private static String asNullableString(Object raw) {
        if (raw == null) return null;
        String s = String.valueOf(raw).trim();
        return s.isEmpty() ? null : s;
    }
}
