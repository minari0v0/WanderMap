package com.wandermap.wandermap.global.quota;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

@Slf4j
@Component
public class ExternalApiQuotaGuard {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");
    private static final Duration KEY_TTL = Duration.ofHours(26);

    private final StringRedisTemplate redisTemplate;
    private final Map<ExternalApiService, Long> globalDailyLimits = new EnumMap<>(ExternalApiService.class);
    private final Map<ExternalApiService, Long> userDailyLimits = new EnumMap<>(ExternalApiService.class);
    private final ConcurrentHashMap<String, AtomicLong> fallbackCounters = new ConcurrentHashMap<>();

    public record QuotaResult(long globalUsed, long globalLimit, long userUsed, long userLimit) {
        public long globalRemaining() {
            return Math.max(0L, globalLimit - globalUsed);
        }

        public long userRemaining() {
            return Math.max(0L, userLimit - userUsed);
        }
    }

    @Autowired
    public ExternalApiQuotaGuard(
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            @Value("${app.quota.google-places-search.daily-global:150}") long placesGlobalLimit,
            @Value("${app.quota.google-places-search.daily-per-user:30}") long placesUserLimit,
            @Value("${app.quota.google-maps-load.daily-global:300}") long mapsGlobalLimit,
            @Value("${app.quota.google-maps-load.daily-per-user:50}") long mapsUserLimit,
            @Value("${app.quota.gemini-ai.daily-global:100}") long geminiGlobalLimit,
            @Value("${app.quota.gemini-ai.daily-per-user:10}") long geminiUserLimit
    ) {
        this(
                redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null,
                placesGlobalLimit, placesUserLimit,
                mapsGlobalLimit, mapsUserLimit,
                geminiGlobalLimit, geminiUserLimit
        );
    }

    public ExternalApiQuotaGuard(
            StringRedisTemplate redisTemplate,
            long placesGlobalLimit, long placesUserLimit,
            long mapsGlobalLimit, long mapsUserLimit,
            long geminiGlobalLimit, long geminiUserLimit
    ) {
        this.redisTemplate = redisTemplate;
        globalDailyLimits.put(ExternalApiService.GOOGLE_PLACES_SEARCH, placesGlobalLimit);
        userDailyLimits.put(ExternalApiService.GOOGLE_PLACES_SEARCH, placesUserLimit);
        globalDailyLimits.put(ExternalApiService.GOOGLE_MAPS_LOAD, mapsGlobalLimit);
        userDailyLimits.put(ExternalApiService.GOOGLE_MAPS_LOAD, mapsUserLimit);
        globalDailyLimits.put(ExternalApiService.GEMINI_AI, geminiGlobalLimit);
        userDailyLimits.put(ExternalApiService.GEMINI_AI, geminiUserLimit);
    }

    public QuotaResult checkAndConsume(ExternalApiService service, Long userId) {
        String today = LocalDate.now(KST).toString();
        long globalLimit = globalDailyLimits.getOrDefault(service, 100L);
        long userLimit = userDailyLimits.getOrDefault(service, 20L);

        String globalKey = "quota:api:" + service.getKey() + ":" + today;
        String userKey = userId != null
                ? "quota:api:" + service.getKey() + ":user:" + userId + ":" + today
                : null;

        long currentGlobal = getCount(globalKey);
        if (currentGlobal >= globalLimit) {
            log.warn("[Quota] Global daily limit exceeded. service={}, used={}, limit={}",
                    service.getKey(), currentGlobal, globalLimit);
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "오늘 " + service.getDisplayName() + " 서비스 일일 한도에 도달했습니다. 내일 다시 이용해 주세요."
            );
        }

        if (userKey != null) {
            long currentUser = getCount(userKey);
            if (currentUser >= userLimit) {
                log.warn("[Quota] User daily limit exceeded. service={}, userId={}, used={}, limit={}",
                        service.getKey(), userId, currentUser, userLimit);
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "오늘 " + service.getDisplayName() + " 개인 일일 사용 한도(" + userLimit + "회)를 초과했습니다. 내일 다시 이용해 주세요."
                );
            }
        }

        long nextGlobal = increment(globalKey);
        if (nextGlobal > globalLimit) {
            decrementSafe(globalKey);
            throw new ResponseStatusException(
                    HttpStatus.TOO_MANY_REQUESTS,
                    "오늘 " + service.getDisplayName() + " 서비스 일일 한도에 도달했습니다. 내일 다시 이용해 주세요."
            );
        }

        long nextUser = 0L;
        if (userKey != null) {
            nextUser = increment(userKey);
            if (nextUser > userLimit) {
                decrementSafe(userKey);
                decrementSafe(globalKey);
                throw new ResponseStatusException(
                        HttpStatus.TOO_MANY_REQUESTS,
                        "오늘 " + service.getDisplayName() + " 개인 일일 사용 한도(" + userLimit + "회)를 초과했습니다. 내일 다시 이용해 주세요."
                );
            }
        }

        return new QuotaResult(nextGlobal, globalLimit, nextUser, userLimit);
    }

    public void refund(ExternalApiService service, Long userId) {
        String today = LocalDate.now(KST).toString();
        String globalKey = "quota:api:" + service.getKey() + ":" + today;
        decrementSafe(globalKey);
        if (userId != null) {
            String userKey = "quota:api:" + service.getKey() + ":user:" + userId + ":" + today;
            decrementSafe(userKey);
        }
    }

    public Map<String, Map<String, Long>> getTodayUsageSnapshot() {
        String today = LocalDate.now(KST).toString();
        Map<String, Map<String, Long>> snapshot = new LinkedHashMap<>();
        for (ExternalApiService service : ExternalApiService.values()) {
            String globalKey = "quota:api:" + service.getKey() + ":" + today;
            long used = getCount(globalKey);
            long limit = globalDailyLimits.getOrDefault(service, 100L);
            snapshot.put(service.getKey(), Map.of(
                    "used", used,
                    "limit", limit,
                    "remaining", Math.max(0L, limit - used)
            ));
        }
        return snapshot;
    }

    private long getCount(String key) {
        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null && !raw.isBlank()) {
                    return Long.parseLong(raw.trim());
                }
                return 0L;
            } catch (Exception e) {
                log.warn("Redis unavailable during quota get; using fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        AtomicLong counter = fallbackCounters.get(key);
        return counter != null ? counter.get() : 0L;
    }

    private long increment(String key) {
        if (redisTemplate != null) {
            try {
                Long val = redisTemplate.opsForValue().increment(key);
                if (val != null && val == 1L) {
                    redisTemplate.expire(key, KEY_TTL);
                }
                return val != null ? val : 1L;
            } catch (Exception e) {
                log.warn("Redis unavailable during quota increment; using fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        if (fallbackCounters.size() > 5000) {
            fallbackCounters.clear();
        }
        return fallbackCounters.computeIfAbsent(key, k -> new AtomicLong(0L)).incrementAndGet();
    }

    private void decrementSafe(String key) {
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().decrement(key);
                return;
            } catch (Exception e) {
                log.warn("Redis unavailable during quota rollback. key={}, cause={}", key, e.getMessage());
            }
        }
        AtomicLong counter = fallbackCounters.get(key);
        if (counter != null) {
            counter.updateAndGet(v -> Math.max(0L, v - 1L));
        }
    }
}
