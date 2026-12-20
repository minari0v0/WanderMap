package com.wandermap.wandermap.domain.trip;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 여행 방 변경 번호(trip:{tripId}:rev)를 Redis(폴백: 인메모리)로 관리한다.
 * DB 컬럼을 두지 않으며, 리비전 조회는 DB 쿼리를 실행하지 않는다.
 */
@Slf4j
@Service
public class TripRevisionService {

    private final StringRedisTemplate redisTemplate;
    private final TripInviteCacheStore tripInviteCacheStore;
    private final ConcurrentHashMap<Long, AtomicLong> fallbackRevs = new ConcurrentHashMap<>();

    @Autowired
    public TripRevisionService(
            ObjectProvider<StringRedisTemplate> redisTemplateProvider,
            TripInviteCacheStore tripInviteCacheStore
    ) {
        this.redisTemplate = redisTemplateProvider != null ? redisTemplateProvider.getIfAvailable() : null;
        this.tripInviteCacheStore = tripInviteCacheStore;
    }

    public TripRevisionService(StringRedisTemplate redisTemplate, TripInviteCacheStore tripInviteCacheStore) {
        this.redisTemplate = redisTemplate;
        this.tripInviteCacheStore = tripInviteCacheStore;
    }

    /**
     * 현재 트랜잭션이 활성 상태면 커밋 직후(afterCommit)에 리비전을 증가시키고,
     * 트랜잭션 밖이면 즉시 증가시킨다.
     */
    public void bump(Long tripId) {
        if (tripId == null) {
            return;
        }
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    incrementNow(tripId);
                }
            });
            return;
        }
        incrementNow(tripId);
    }

    public long getRevision(Long tripId) {
        if (tripId == null) {
            return 0L;
        }
        if (redisTemplate != null) {
            String key = revKey(tripId);
            try {
                String raw = redisTemplate.opsForValue().get(key);
                if (raw != null && !raw.isBlank()) {
                    return Long.parseLong(raw.trim());
                }
                return 0L;
            } catch (Exception e) {
                log.warn("Redis unavailable during revision read; using in-memory fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        AtomicLong counter = fallbackRevs.get(tripId);
        return counter != null ? counter.get() : 0L;
    }

    public long getRevisionByInviteCode(String inviteCode) {
        if (tripInviteCacheStore == null || inviteCode == null || inviteCode.isBlank()) {
            return 0L;
        }
        return tripInviteCacheStore.getTripId(inviteCode)
                .map(this::getRevision)
                .orElse(0L);
    }

    private void incrementNow(Long tripId) {
        if (redisTemplate != null) {
            String key = revKey(tripId);
            try {
                Long next = redisTemplate.opsForValue().increment(key);
                if (next != null) {
                    fallbackRevs.computeIfAbsent(tripId, k -> new AtomicLong(0L)).set(next);
                }
                return;
            } catch (Exception e) {
                log.warn("Redis unavailable during revision bump; using in-memory fallback. key={}, cause={}", key, e.getMessage());
            }
        }
        fallbackRevs.computeIfAbsent(tripId, k -> new AtomicLong(0L)).incrementAndGet();
    }

    private static String revKey(Long tripId) {
        return "trip:" + tripId + ":rev";
    }
}
