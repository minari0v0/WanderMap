package com.wandermap.wandermap.domain.preference;

import com.wandermap.wandermap.domain.auth.User;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Entity
@Table(name = "user_travel_preferences", uniqueConstraints = {
        @UniqueConstraint(columnNames = {"user_id"})
})
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class UserTravelPreference {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "user_id", nullable = false, unique = true)
    private User user;

    @Column(name = "travel_pace", length = 30)
    private String travelPace;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "food_categories", columnDefinition = "jsonb")
    private List<String> foodCategories = new ArrayList<>();

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "activity_types", columnDefinition = "jsonb")
    private List<String> activityTypes = new ArrayList<>();

    @Column(name = "excluded_keywords", length = 200)
    private String excludedKeywords;

    @Column(name = "summary_note", length = 120)
    private String summaryNote;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Builder
    public UserTravelPreference(
            User user,
            String travelPace,
            List<String> foodCategories,
            List<String> activityTypes,
            String excludedKeywords,
            String summaryNote
    ) {
        this.user = user;
        this.travelPace = travelPace;
        this.foodCategories = foodCategories != null ? new ArrayList<>(foodCategories) : new ArrayList<>();
        this.activityTypes = activityTypes != null ? new ArrayList<>(activityTypes) : new ArrayList<>();
        this.excludedKeywords = excludedKeywords;
        this.summaryNote = summaryNote;
        this.updatedAt = LocalDateTime.now();
    }

    public void update(
            String travelPace,
            List<String> foodCategories,
            List<String> activityTypes,
            String excludedKeywords,
            String summaryNote
    ) {
        this.travelPace = travelPace;
        this.foodCategories = foodCategories != null ? new ArrayList<>(foodCategories) : new ArrayList<>();
        this.activityTypes = activityTypes != null ? new ArrayList<>(activityTypes) : new ArrayList<>();
        this.excludedKeywords = excludedKeywords;
        this.summaryNote = summaryNote;
        this.updatedAt = LocalDateTime.now();
    }
}
