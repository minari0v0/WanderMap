package com.wandermap.wandermap.domain.expense;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;

public interface TripExpenseRepository extends JpaRepository<TripExpense, Long> {

    List<TripExpense> findByTripIdOrderByDayNumberAscCreatedAtAsc(Long tripId);

    void deleteByTripId(Long tripId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TripExpense e SET e.payerUser = null, e.payerName = '탈퇴한 계정' WHERE e.payerUser.id = :userId")
    void clearPayerUserByUserId(@Param("userId") Long userId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TripExpense e SET e.createdBy = null WHERE e.createdBy.id = :userId")
    void clearCreatedByByUserId(@Param("userId") Long userId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TripExpense e SET e.itineraryPlace = null WHERE e.itineraryPlace.id = :itineraryPlaceId")
    void clearItineraryPlaceByItineraryPlaceId(@Param("itineraryPlaceId") Long itineraryPlaceId);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TripExpense e SET e.itineraryPlace = null WHERE e.itineraryPlace.id IN :itineraryPlaceIds")
    void clearItineraryPlaceByItineraryPlaceIdIn(@Param("itineraryPlaceIds") Collection<Long> itineraryPlaceIds);

    @Modifying(clearAutomatically = true, flushAutomatically = true)
    @Query("UPDATE TripExpense e SET e.dayNumber = :dayNumber WHERE e.itineraryPlace.id = :itineraryPlaceId")
    void updateDayNumberByItineraryPlaceId(@Param("itineraryPlaceId") Long itineraryPlaceId, @Param("dayNumber") Integer dayNumber);

    @Query("SELECT DISTINCT e.dayNumber FROM TripExpense e WHERE e.trip.id = :tripId AND e.dayNumber > :maxDayNumber ORDER BY e.dayNumber ASC")
    List<Integer> findDistinctDayNumbersByTripIdAndDayNumberGreaterThan(
            @Param("tripId") Long tripId,
            @Param("maxDayNumber") Integer maxDayNumber
    );
}
