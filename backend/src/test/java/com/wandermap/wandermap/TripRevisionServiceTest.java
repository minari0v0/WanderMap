package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.trip.TripInviteCacheStore;
import com.wandermap.wandermap.domain.trip.TripRevisionService;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;

import static org.assertj.core.api.Assertions.assertThat;

class TripRevisionServiceTest {

    @Test
    void bumpAndLookupWorkWithoutDatabaseQueries() {
        TripInviteCacheStore inviteCache = new TripInviteCacheStore((StringRedisTemplate) null);
        TripRevisionService revisionService = new TripRevisionService((StringRedisTemplate) null, inviteCache);

        assertThat(revisionService.getRevision(101L)).isEqualTo(0L);
        assertThat(revisionService.getRevisionByInviteCode("demo-code")).isEqualTo(0L);

        inviteCache.cache("demo-code", 101L);
        revisionService.bump(101L);
        revisionService.bump(101L);

        assertThat(revisionService.getRevision(101L)).isEqualTo(2L);
        assertThat(revisionService.getRevisionByInviteCode("demo-code")).isEqualTo(2L);

        inviteCache.evict("demo-code");
        assertThat(revisionService.getRevisionByInviteCode("demo-code")).isEqualTo(0L);
    }
}
