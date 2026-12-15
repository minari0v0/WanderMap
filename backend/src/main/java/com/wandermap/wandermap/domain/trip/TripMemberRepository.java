package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.domain.auth.User;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface TripMemberRepository extends JpaRepository<TripMember, Long> {
    boolean existsByTripAndUser(Trip trip, User user);
    boolean existsByTripIdAndUserId(Long tripId, Long userId);
    Optional<TripMember> findByTripIdAndUserId(Long tripId, Long userId);
    List<TripMember> findByTrip(Trip trip);
    List<TripMember> findByTripOrderByJoinedAtAsc(Trip trip);
    long countByTripId(Long tripId);
    List<TripMember> findByUserOrderByJoinedAtDesc(User user);
    void deleteByUser(User user);
    void deleteByTrip(Trip trip);
}
