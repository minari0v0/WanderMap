package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.auth.UserSocialAccountRepository;
import com.wandermap.wandermap.domain.auth.oauth.OAuthProperties;
import com.wandermap.wandermap.domain.auth.oauth.OAuthProviderClient;
import com.wandermap.wandermap.domain.auth.oauth.OAuthService;
import com.wandermap.wandermap.domain.auth.oauth.OAuthStateStore;
import com.wandermap.wandermap.global.security.JwtTokenProvider;
import org.junit.jupiter.api.Test;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class OAuthAndJwtUnitTest {

    @Test
    void socialLoginWithDuplicateEmailDoesNotAutoLinkEvenWhenExistingAccountVerified() {
        OAuthProperties properties = new OAuthProperties(
                "http://localhost:3000", "http://localhost:8080",
                "g-id", "g-sec", "", "", "", ""
        );
        OAuthStateStore stateStore = new OAuthStateStore((org.springframework.data.redis.core.StringRedisTemplate) null);
        OAuthProviderClient providerClient = mock(OAuthProviderClient.class);
        UserRepository userRepository = mock(UserRepository.class);
        UserSocialAccountRepository socialAccountRepository = mock(UserSocialAccountRepository.class);

        OAuthService oauthService = new OAuthService(
                properties, stateStore, providerClient, userRepository, socialAccountRepository
        );

        String nonce = stateStore.generateNonce();
        String state = stateStore.createState(
                new OAuthStateStore.OAuthStatePayload("GOOGLE", "LOGIN", null, "/", nonce)
        );

        when(providerClient.fetchUserProfile("GOOGLE", "auth-code", state))
                .thenReturn(new OAuthProviderClient.OAuthUserProfile(
                        "GOOGLE", "google-sub-1", "existing@example.com", true, "테스터", null
                ));
        when(socialAccountRepository.findByProviderAndOauthId("GOOGLE", "google-sub-1"))
                .thenReturn(Optional.empty());
        when(userRepository.findByProviderAndOauthId("GOOGLE", "google-sub-1"))
                .thenReturn(Optional.empty());

        User existingVerifiedUser = User.builder()
                .email("existing@example.com")
                .nickname("기존유저")
                .emailVerified(true)
                .build();
        when(userRepository.findByEmail("existing@example.com"))
                .thenReturn(Optional.of(existingVerifiedUser));

        String redirectUrl = oauthService.handleCallback("google", "auth-code", state, null, nonce);

        assertTrue(redirectUrl.contains("/login?oauthError=EMAIL_EXISTS"),
                "Expected redirect to EMAIL_EXISTS, but got: " + redirectUrl);
        verify(socialAccountRepository, never()).save(any());
    }

    @Test
    void jwtTokenProviderRejectsBlankOrShortSecret() {
        assertThrows(IllegalStateException.class, () -> new JwtTokenProvider("", 3600000L, 604800000L));
        assertThrows(IllegalStateException.class, () -> new JwtTokenProvider("too-short-secret", 3600000L, 604800000L));
    }
}
