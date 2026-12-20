package com.wandermap.wandermap.domain.expense;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlace;
import com.wandermap.wandermap.domain.trip.Trip;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.Set;

@Entity
@Table(name = "trip_expenses")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class TripExpense {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "trip_id", nullable = false)
    private Trip trip;

    @Column(name = "day_number", nullable = false)
    private Integer dayNumber;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "itinerary_place_id")
    private ItineraryPlace itineraryPlace;

    @Column(nullable = false, length = 120)
    private String title;

    @Column(nullable = false)
    private Long amount;

    @Column(name = "currency", length = 10)
    private String currency;

    @Column(name = "payer_type", nullable = false, length = 20)
    private String payerType; // SHARED | MEMBER (기존 UNSPECIFIED 데이터 호환)

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "payer_user_id")
    private User payerUser;

    @Column(name = "payer_name", length = 60)
    private String payerName;

    @ElementCollection(fetch = FetchType.LAZY)
    @CollectionTable(name = "expense_participants", joinColumns = @JoinColumn(name = "expense_id"))
    @Column(name = "user_id")
    private Set<Long> participantUserIds = new LinkedHashSet<>();

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    public String getCurrency() {
        return (currency != null && !currency.isBlank()) ? currency : "KRW";
    }

    @Builder
    public TripExpense(
            Trip trip,
            Integer dayNumber,
            ItineraryPlace itineraryPlace,
            String title,
            Long amount,
            String currency,
            String payerType,
            User payerUser,
            String payerName,
            Collection<Long> participantUserIds,
            User createdBy
    ) {
        this.trip = trip;
        this.dayNumber = dayNumber;
        this.itineraryPlace = itineraryPlace;
        this.title = title;
        this.amount = amount;
        this.currency = (currency != null && !currency.isBlank()) ? currency : "KRW";
        this.payerType = payerType != null ? payerType : "SHARED";
        this.payerUser = payerUser;
        this.payerName = payerName;
        this.participantUserIds = participantUserIds != null
                ? new LinkedHashSet<>(participantUserIds)
                : new LinkedHashSet<>();
        this.createdBy = createdBy;
    }

    public void updateTitle(String title) {
        this.title = title;
    }

    public void updateAmount(Long amount) {
        this.amount = amount;
    }

    public void updateCurrency(String currency) {
        this.currency = (currency != null && !currency.isBlank()) ? currency : "KRW";
    }

    public void updatePayer(String payerType, User payerUser, String payerName) {
        this.payerType = payerType != null ? payerType : "SHARED";
        this.payerUser = payerUser;
        this.payerName = payerName;
    }

    public void updateItineraryPlace(ItineraryPlace itineraryPlace) {
        this.itineraryPlace = itineraryPlace;
    }

    public void updateDayNumber(Integer dayNumber) {
        if (dayNumber != null && dayNumber >= 1) {
            this.dayNumber = dayNumber;
        }
    }

    public void updateParticipants(Collection<Long> userIds) {
        this.participantUserIds.clear();
        if (userIds != null) {
            this.participantUserIds.addAll(userIds);
        }
    }
}
