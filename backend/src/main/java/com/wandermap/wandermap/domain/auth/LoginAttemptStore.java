package com.wandermap.wandermap.domain.auth;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
public class LoginAttemptStore {

    public static final int MAX_FAIL_ATTEMPTS = 5;
    public static final Duration LOCK_WINDOW = Duration.ofMinutes(15);

    private static final String FAIL_PREFIX = "auth:login:fail:";

    private final StringRedisTemplate redisTemplate;
    private final ConcurrentHashMap<String, FailEntry> fallbackFails = new ConcurrentHashMap<>();

    private record FailEntry(int count, Instant expiresAt) {}

    @Autowired
    public LoginAttemptStore(ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
        this.redisTemplate = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
    }

    public LoginAttemptStore(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public boolean isLocked(String email) {
        return getFailCount(email) >= MAX_FAIL_ATTEMPTS;
    }

    public int getFailCount(String email) {
        String norm = normalize(email);
        if (norm.isEmpty()) {
            return 0;
        }
        String key = FAIL_PREFIX + norm;

        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null && !raw.isBlank()) {
                    return Integer.parseInt(raw.trim());
                }
                return 0;
            } catch (Exception e) {
                log.warn("Redis unavailable during getFailCount; checking fallback. cause={}", e.getMessage());
            }
        }

        FailEntry entry = fallbackFails.get(norm);
        if (entry != null) {
            if (entry.expiresAt().isAfter(Instant.now())) {
                return entry.count();
            }
            fallbackFails.remove(norm, entry);
        }
        return 0;
    }

    public int recordFailure(String email) {
        String norm = normalize(email);
        if (norm.isEmpty()) {
            return 0;
        }
        String key = FAIL_PREFIX + norm;

        if (redisTemplate != null) {
            try {
                Long next = redisTemplate.opsForValue().increment(key);
                redisTemplate.expire(key, LOCK_WINDOW);
                fallbackFails.remove(norm);
                return next != null ? next.intValue() : 1;
            } catch (Exception e) {
                log.warn("Redis unavailable during recordFailure; using fallback. cause={}", e.getMessage());
            }
        }

        Instant now = Instant.now();
        FailEntry updated = fallbackFails.compute(norm, (k, existing) -> {
            int nextCount = (existing != null && existing.expiresAt().isAfter(now))
                    ? existing.count() + 1
                    : 1;
            return new FailEntry(nextCount, now.plus(LOCK_WINDOW));
        });
        return updated.count();
    }

    public void clear(String email) {
        String norm = normalize(email);
        if (norm.isEmpty()) {
            return;
        }
        fallbackFails.remove(norm);

        if (redisTemplate != null) {
            try {
                redisTemplate.delete(FAIL_PREFIX + norm);
            } catch (Exception e) {
                log.warn("Redis unavailable during clear login attempts. cause={}", e.getMessage());
            }
        }
    }

    private static String normalize(String email) {
        return email == null ? "" : email.trim().toLowerCase();
    }
}
