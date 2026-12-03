package com.wandermap.wandermap.domain.preference;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface UserTravelPreferenceRepository extends JpaRepository<UserTravelPreference, Long> {
    Optional<UserTravelPreference> findByUserId(Long userId);
    List<UserTravelPreference> findByUserIdIn(Collection<Long> userIds);
    void deleteByUserId(Long userId);
}
