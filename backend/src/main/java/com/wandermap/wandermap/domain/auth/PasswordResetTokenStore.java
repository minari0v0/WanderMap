package com.wandermap.wandermap.domain.auth;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
public class PasswordResetTokenStore {

    private static final String TOKEN_PREFIX = "auth:pw-reset:";
    private static final String COOLDOWN_PREFIX = "auth:pw-reset:cooldown:";
    private static final Duration TOKEN_TTL = Duration.ofMinutes(15);
    private static final Duration COOLDOWN_TTL = Duration.ofSeconds(60);
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Base64.Encoder B64_URL = Base64.getUrlEncoder().withoutPadding();

    private final StringRedisTemplate redisTemplate;
    private final ConcurrentHashMap<String, FallbackTokenEntry> fallbackTokens = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Instant> fallbackCooldowns = new ConcurrentHashMap<>();

    private record FallbackTokenEntry(Long userId, Instant expiresAt) {}

    @Autowired
    public PasswordResetTokenStore(ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
        this.redisTemplate = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
    }

    public PasswordResetTokenStore(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public boolean isCooldownActive(String email) {
        String norm = normalize(email);
        if (norm.isEmpty()) return false;
        String key = COOLDOWN_PREFIX + norm;

        if (redisTemplate != null) {
            try {
                if (Boolean.TRUE.equals(redisTemplate.hasKey(key))) {
                    return true;
                }
            } catch (Exception e) {
                log.warn("Redis unavailable during pw-reset cooldown check; using fallback. cause={}", e.getMessage());
            }
        }

        Instant until = fallbackCooldowns.get(norm);
        if (until != null) {
            if (until.isAfter(Instant.now())) {
                return true;
            }
            fallbackCooldowns.remove(norm, until);
        }
        return false;
    }

    public String issueToken(Long userId, String email) {
        String norm = normalize(email);
        byte[] bytes = new byte[32];
        SECURE_RANDOM.nextBytes(bytes);
        String token = B64_URL.encodeToString(bytes);

        String tokenKey = TOKEN_PREFIX + token;
        String cooldownKey = COOLDOWN_PREFIX + norm;

        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(tokenKey, String.valueOf(userId), TOKEN_TTL);
                if (!norm.isEmpty()) {
                    redisTemplate.opsForValue().set(cooldownKey, "1", COOLDOWN_TTL);
                }
                return token;
            } catch (Exception e) {
                log.warn("Redis unavailable during pw-reset token save; using fallback. cause={}", e.getMessage());
            }
        }

        Instant now = Instant.now();
        if (fallbackTokens.size() > 1000) {
            fallbackTokens.entrySet().removeIf(e -> !e.getValue().expiresAt().isAfter(now));
        }
        fallbackTokens.put(token, new FallbackTokenEntry(userId, now.plus(TOKEN_TTL)));
        if (!norm.isEmpty()) {
            fallbackCooldowns.put(norm, now.plus(COOLDOWN_TTL));
        }
        return token;
    }

    public Optional<Long> resolveUserId(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        String cleanToken = token.trim();
        String key = TOKEN_PREFIX + cleanToken;

        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null && !raw.isBlank()) {
                    return Optional.of(Long.parseLong(raw.trim()));
                }
            } catch (Exception e) {
                log.warn("Redis unavailable during pw-reset resolve; checking fallback. cause={}", e.getMessage());
            }
        }

        FallbackTokenEntry entry = fallbackTokens.get(cleanToken);
        if (entry != null) {
            if (entry.expiresAt().isAfter(Instant.now())) {
                return Optional.ofNullable(entry.userId());
            }
            fallbackTokens.remove(cleanToken, entry);
        }
        return Optional.empty();
    }

    public Optional<Long> consumeAndResolveUserId(String token) {
        if (token == null || token.isBlank()) {
            return Optional.empty();
        }
        String cleanToken = token.trim();
        String key = TOKEN_PREFIX + cleanToken;

        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().getAndDelete(key);
                fallbackTokens.remove(cleanToken);
                if (raw != null && !raw.isBlank()) {
                    return Optional.of(Long.parseLong(raw.trim()));
                }
                return Optional.empty();
            } catch (Exception e) {
                log.warn("Redis unavailable during pw-reset atomic consume; checking fallback. cause={}", e.getMessage());
            }
        }

        FallbackTokenEntry entry = fallbackTokens.remove(cleanToken);
        if (entry != null && entry.expiresAt().isAfter(Instant.now())) {
            return Optional.ofNullable(entry.userId());
        }
        return Optional.empty();
    }

    public void consumeToken(String token) {
        if (token == null || token.isBlank()) {
            return;
        }
        String cleanToken = token.trim();
        fallbackTokens.remove(cleanToken);

        if (redisTemplate != null) {
            try {
                redisTemplate.delete(TOKEN_PREFIX + cleanToken);
            } catch (Exception e) {
                log.warn("Redis unavailable during pw-reset consume. cause={}", e.getMessage());
            }
        }
    }

    private static String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase();
    }
}
