package com.wandermap.wandermap.domain.place;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Collections;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
public class PlaceSearchCacheStore {

    private static final String CACHE_PREFIX = "place:search:";
    private static final Duration CACHE_TTL = Duration.ofHours(24);
    private static final Base64.Encoder B64_ENC = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_DEC = Base64.getUrlDecoder();

    private final StringRedisTemplate redisTemplate;
    private final ConcurrentHashMap<String, FallbackEntry> fallbackCache = new ConcurrentHashMap<>();

    private record FallbackEntry(String payload, Instant expiresAt) {}

    @Autowired
    public PlaceSearchCacheStore(ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
        this.redisTemplate = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
    }

    public PlaceSearchCacheStore(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public Optional<List<PlaceSearchResult>> get(String normalizedQueryKey) {
        String key = CACHE_PREFIX + sha256Hex(normalizedQueryKey);
        if (redisTemplate != null) {
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null) {
                    return Optional.of(deserialize(raw));
                }
            } catch (Exception e) {
                log.warn("Redis unavailable during PlaceSearchCacheStore.get; checking fallback. cause={}", e.getMessage());
            }
        }

        FallbackEntry entry = fallbackCache.get(key);
        if (entry != null) {
            if (entry.expiresAt().isAfter(Instant.now())) {
                return Optional.of(deserialize(entry.payload()));
            }
            fallbackCache.remove(key, entry);
        }
        return Optional.empty();
    }

    public void put(String normalizedQueryKey, List<PlaceSearchResult> results) {
        String key = CACHE_PREFIX + sha256Hex(normalizedQueryKey);
        String serialized = serialize(results);

        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(key, serialized, CACHE_TTL);
                fallbackCache.remove(key);
                return;
            } catch (Exception e) {
                log.warn("Redis unavailable during PlaceSearchCacheStore.put; using fallback. cause={}", e.getMessage());
            }
        }

        if (fallbackCache.size() > 500) {
            Instant now = Instant.now();
            fallbackCache.entrySet().removeIf(e -> !e.getValue().expiresAt().isAfter(now));
        }
        fallbackCache.put(key, new FallbackEntry(serialized, Instant.now().plus(CACHE_TTL)));
    }

    private static String serialize(List<PlaceSearchResult> results) {
        if (results == null || results.isEmpty()) {
            return "";
        }
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < results.size(); i++) {
            PlaceSearchResult r = results.get(i);
            if (i > 0) sb.append('\n');
            sb.append(enc(r.googlePlaceId())).append('|')
                    .append(enc(r.name())).append('|')
                    .append(enc(r.category())).append('|')
                    .append(enc(r.address())).append('|')
                    .append(r.latitude() != null ? r.latitude().toPlainString() : "").append('|')
                    .append(r.longitude() != null ? r.longitude().toPlainString() : "").append('|')
                    .append(enc(r.primaryType()));
        }
        return sb.toString();
    }

    private static List<PlaceSearchResult> deserialize(String raw) {
        if (raw == null || raw.isBlank()) {
            return Collections.emptyList();
        }
        String[] lines = raw.split("\n");
        List<PlaceSearchResult> list = new ArrayList<>(lines.length);
        for (String line : lines) {
            if (line.isBlank()) continue;
            String[] p = line.split("\\|", -1);
            if (p.length < 7) continue;
            list.add(new PlaceSearchResult(
                    emptyToNull(dec(p[0])),
                    dec(p[1]),
                    dec(p[2]),
                    dec(p[3]),
                    p[4].isEmpty() ? null : new BigDecimal(p[4]),
                    p[5].isEmpty() ? null : new BigDecimal(p[5]),
                    emptyToNull(dec(p[6]))
            ));
        }
        return list;
    }

    private static String sha256Hex(String input) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash).substring(0, 32);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 unavailable", e);
        }
    }

    private static String enc(String val) {
        if (val == null || val.isEmpty()) return "";
        return B64_ENC.encodeToString(val.getBytes(StandardCharsets.UTF_8));
    }

    private static String dec(String val) {
        if (val == null || val.isEmpty()) return "";
        return new String(B64_DEC.decode(val), StandardCharsets.UTF_8);
    }

    private static String emptyToNull(String val) {
        return (val == null || val.isBlank()) ? null : val;
    }
}
