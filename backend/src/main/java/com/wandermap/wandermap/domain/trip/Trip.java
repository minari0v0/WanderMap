package com.wandermap.wandermap.domain.trip;

import com.wandermap.wandermap.domain.auth.User;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

@Entity
@Table(name = "trips")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class Trip {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "invite_code", unique = true, nullable = false, length = 36)
    private String inviteCode;

    @Column(nullable = false, length = 100)
    private String title;

    @Column(nullable = false, length = 50)
    private String destination;

    @Column(name = "start_date", nullable = false)
    private LocalDate startDate;

    @Column(name = "end_date", nullable = false)
    private LocalDate endDate;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private TripStatus status;

    @Column(name = "diary_memo", columnDefinition = "TEXT")
    private String diaryMemo;

    @Column(name = "diary_font", length = 10)
    private String diaryFont;

    @Column(name = "diary_updated_at")
    private LocalDateTime diaryUpdatedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private User createdBy;

    @CreationTimestamp
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Builder
    public Trip(String title, String destination, LocalDate startDate, LocalDate endDate, User createdBy) {
        this.inviteCode = UUID.randomUUID().toString();
        this.title = title;
        this.destination = destination;
        this.startDate = startDate;
        this.endDate = endDate;
        this.status = TripStatus.PLANNING;
        this.createdBy = createdBy;
    }

    public void completeTrip() {
        this.status = TripStatus.COMPLETED;
    }

    public void updateStatus(TripStatus status) {
        if (status != null) {
            this.status = status;
        }
    }

    public void updateDetails(String title, String destination, LocalDate startDate, LocalDate endDate) {
        this.title = title;
        this.destination = destination;
        this.startDate = startDate;
        this.endDate = endDate;
    }

    public String regenerateInviteCode() {
        String previous = this.inviteCode;
        this.inviteCode = UUID.randomUUID().toString();
        return previous;
    }

    public void transferOwner(User newOwner) {
        this.createdBy = newOwner;
    }

    public void updateDiaryMemo(String diaryMemo) {
        updateDiaryMemo(diaryMemo, null);
    }

    public void updateDiaryMemo(String diaryMemo, String diaryFont) {
        this.diaryMemo = diaryMemo;
        if (diaryFont != null && !diaryFont.isBlank()) {
            this.diaryFont = diaryFont;
        }
        this.diaryUpdatedAt = LocalDateTime.now().truncatedTo(ChronoUnit.MICROS);
    }
}
