package com.wandermap.wandermap.domain.auth.oauth;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Component
public class OAuthStateStore {

    private static final String STATE_PREFIX = "auth:oauth:state:";
    private static final String PENDING_PREFIX = "auth:oauth:pending:";
    private static final String EXCHANGE_PREFIX = "auth:oauth:exchange:";
    private static final String LINK_TICKET_PREFIX = "auth:oauth:link-ticket:";
    private static final String PENDING_LINK_PREFIX = "auth:oauth:pending-link:";

    private static final Duration STATE_TTL = Duration.ofMinutes(5);
    private static final Duration PENDING_TTL = Duration.ofMinutes(10);
    private static final Duration EXCHANGE_TTL = Duration.ofMinutes(2);
    private static final Duration LINK_TICKET_TTL = Duration.ofMinutes(1);
    private static final Duration PENDING_LINK_TTL = Duration.ofMinutes(2);

    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Base64.Encoder B64_ENCODER = Base64.getUrlEncoder().withoutPadding();
    private static final Base64.Decoder B64_DECODER = Base64.getUrlDecoder();

    private final StringRedisTemplate redisTemplate;
    private final ConcurrentHashMap<String, FallbackEntry> fallbackStore = new ConcurrentHashMap<>();

    private record FallbackEntry(String value, Instant expiresAt) {}

    public record OAuthStatePayload(String provider, String mode, Long linkUserId, String redirectPath, String nonce) {}

    public record LinkTicketPayload(String provider, Long userId) {}

    public record PendingLinkPayload(Long userId, String provider, String oauthId) {}

    public record PendingSocialSignupPayload(
            String provider,
            String oauthId,
            String email,
            boolean emailVerified,
            String suggestedNickname,
            String profileImage,
            String redirectPath
    ) {}

    public record LoginExchangePayload(Long userId, String redirectPath) {}

    @Autowired
    public OAuthStateStore(ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
        this.redisTemplate = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
    }

    public OAuthStateStore(StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public String generateNonce() {
        return randomToken(24);
    }

    public String createState(OAuthStatePayload payload) {
        String state = randomToken(24);
        String encoded = String.join("|",
                enc(payload.provider()),
                enc(payload.mode()),
                payload.linkUserId() != null ? String.valueOf(payload.linkUserId()) : "",
                enc(payload.redirectPath()),
                enc(payload.nonce())
        );
        save(STATE_PREFIX + state, encoded, STATE_TTL);
        return state;
    }

    public Optional<OAuthStatePayload> consumeState(String state) {
        if (state == null || state.isBlank()) return Optional.empty();
        return consume(STATE_PREFIX + state.trim()).flatMap(raw -> {
            String[] parts = raw.split("\\|", -1);
            if (parts.length < 5) return Optional.empty();
            Long linkUserId = parts[2].isEmpty() ? null : Long.parseLong(parts[2]);
            return Optional.of(new OAuthStatePayload(dec(parts[0]), dec(parts[1]), linkUserId, dec(parts[3]), dec(parts[4])));
        });
    }

    public String createLinkTicket(LinkTicketPayload payload) {
        String ticket = randomToken(24);
        String encoded = enc(payload.provider()) + "|" + payload.userId();
        save(LINK_TICKET_PREFIX + ticket, encoded, LINK_TICKET_TTL);
        return ticket;
    }

    public Optional<LinkTicketPayload> consumeLinkTicket(String ticket) {
        if (ticket == null || ticket.isBlank()) return Optional.empty();
        return consume(LINK_TICKET_PREFIX + ticket.trim()).flatMap(raw -> {
            String[] parts = raw.split("\\|", -1);
            if (parts.length < 2 || parts[1].isEmpty()) return Optional.empty();
            try {
                return Optional.of(new LinkTicketPayload(dec(parts[0]), Long.parseLong(parts[1])));
            } catch (NumberFormatException e) {
                return Optional.empty();
            }
        });
    }

    public String createPendingLink(PendingLinkPayload payload) {
        String code = randomToken(24);
        String encoded = String.join("|",
                String.valueOf(payload.userId()),
                enc(payload.provider()),
                enc(payload.oauthId())
        );
        save(PENDING_LINK_PREFIX + code, encoded, PENDING_LINK_TTL);
        return code;
    }

    public Optional<PendingLinkPayload> consumePendingLink(String code) {
        if (code == null || code.isBlank()) return Optional.empty();
        return consume(PENDING_LINK_PREFIX + code.trim()).flatMap(raw -> {
            String[] parts = raw.split("\\|", -1);
            if (parts.length < 3 || parts[0].isEmpty()) return Optional.empty();
            try {
                return Optional.of(new PendingLinkPayload(Long.parseLong(parts[0]), dec(parts[1]), dec(parts[2])));
            } catch (NumberFormatException e) {
                return Optional.empty();
            }
        });
    }

    public String createPendingSignup(PendingSocialSignupPayload payload) {
        String ticket = randomToken(24);
        String encoded = String.join("|",
                enc(payload.provider()),
                enc(payload.oauthId()),
                enc(payload.email()),
                payload.emailVerified() ? "1" : "0",
                enc(payload.suggestedNickname()),
                enc(payload.profileImage()),
                enc(payload.redirectPath())
        );
        save(PENDING_PREFIX + ticket, encoded, PENDING_TTL);
        return ticket;
    }

    public Optional<PendingSocialSignupPayload> getPendingSignup(String ticket) {
        if (ticket == null || ticket.isBlank()) return Optional.empty();
        return get(PENDING_PREFIX + ticket.trim()).flatMap(OAuthStateStore::decodePending);
    }

    public Optional<PendingSocialSignupPayload> consumePendingSignup(String ticket) {
        if (ticket == null || ticket.isBlank()) return Optional.empty();
        return consume(PENDING_PREFIX + ticket.trim()).flatMap(OAuthStateStore::decodePending);
    }

    public String createLoginExchange(LoginExchangePayload payload) {
        String code = randomToken(24);
        String encoded = payload.userId() + "|" + enc(payload.redirectPath());
        save(EXCHANGE_PREFIX + code, encoded, EXCHANGE_TTL);
        return code;
    }

    public Optional<LoginExchangePayload> consumeLoginExchange(String code) {
        if (code == null || code.isBlank()) return Optional.empty();
        return consume(EXCHANGE_PREFIX + code.trim()).flatMap(raw -> {
            String[] parts = raw.split("\\|", -1);
            if (parts.length < 2 || parts[0].isEmpty()) return Optional.empty();
            try {
                return Optional.of(new LoginExchangePayload(Long.parseLong(parts[0]), dec(parts[1])));
            } catch (NumberFormatException e) {
                return Optional.empty();
            }
        });
    }

    private static Optional<PendingSocialSignupPayload> decodePending(String raw) {
        String[] parts = raw.split("\\|", -1);
        if (parts.length < 7) return Optional.empty();
        return Optional.of(new PendingSocialSignupPayload(
                dec(parts[0]),
                dec(parts[1]),
                emptyToNull(dec(parts[2])),
                "1".equals(parts[3]),
                dec(parts[4]),
                emptyToNull(dec(parts[5])),
                dec(parts[6])
        ));
    }

    private void save(String key, String value, Duration ttl) {
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(key, value, ttl);
                fallbackStore.remove(key);
                return;
            } catch (Exception e) {
                log.warn("Redis unavailable during OAuthStateStore.save; using fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        if (fallbackStore.size() > 1000) {
            Instant now = Instant.now();
            fallbackStore.entrySet().removeIf(e -> !e.getValue().expiresAt().isAfter(now));
        }
        fallbackStore.put(key, new FallbackEntry(value, Instant.now().plus(ttl)));
    }

    private Optional<String> get(String key) {
        if (redisTemplate != null) {
            try {
                String val = redisTemplate.opsForValue().get(key);
                if (val != null) return Optional.of(val);
            } catch (Exception e) {
                log.warn("Redis unavailable during OAuthStateStore.get; checking fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        FallbackEntry entry = fallbackStore.get(key);
        if (entry != null) {
            if (entry.expiresAt().isAfter(Instant.now())) {
                return Optional.of(entry.value());
            }
            fallbackStore.remove(key, entry);
        }
        return Optional.empty();
    }

    private Optional<String> consume(String key) {
        if (redisTemplate != null) {
            try {
                String val = redisTemplate.opsForValue().getAndDelete(key);
                fallbackStore.remove(key);
                if (val != null) {
                    return Optional.of(val);
                }
            } catch (Exception e) {
                log.warn("Redis unavailable during OAuthStateStore.consume; checking fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        FallbackEntry entry = fallbackStore.remove(key);
        if (entry != null && entry.expiresAt().isAfter(Instant.now())) {
            return Optional.of(entry.value());
        }
        return Optional.empty();
    }

    private static String randomToken(int numBytes) {
        byte[] bytes = new byte[numBytes];
        SECURE_RANDOM.nextBytes(bytes);
        return B64_ENCODER.encodeToString(bytes);
    }

    private static String enc(String raw) {
        if (raw == null || raw.isEmpty()) return "";
        return B64_ENCODER.encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private static String dec(String encoded) {
        if (encoded == null || encoded.isEmpty()) return "";
        return new String(B64_DECODER.decode(encoded), StandardCharsets.UTF_8);
    }

    private static String emptyToNull(String val) {
        return (val == null || val.isBlank()) ? null : val;
    }
}
