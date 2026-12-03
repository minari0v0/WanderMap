package com.wandermap.wandermap.domain.preference;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.global.exception.UnauthorizedException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class UserTravelPreferenceService {

    private final UserTravelPreferenceRepository repository;
    private final UserRepository userRepository;

    public UserTravelPreferenceResponse getMyPreference(Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요한 기능입니다.");
        }
        return repository.findByUserId(userId)
                .map(UserTravelPreferenceResponse::from)
                .orElse(null);
    }

    @Transactional
    public UserTravelPreferenceResponse upsertMyPreference(Long userId, UserTravelPreferenceRequest request) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요한 기능입니다.");
        }
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new UnauthorizedException("로그인이 필요한 기능입니다."));

        String pace = normalizePace(request != null ? request.getTravelPace() : null);
        List<String> foods = sanitizeTags(request != null ? request.getFoodCategories() : null);
        List<String> activities = sanitizeTags(request != null ? request.getActivityTypes() : null);
        String excluded = trimMax(request != null ? request.getExcludedKeywords() : null, 200);
        String note = trimMax(request != null ? request.getSummaryNote() : null, 120);

        UserTravelPreference entity = repository.findByUserId(userId)
                .map(existing -> {
                    existing.update(pace, foods, activities, excluded, note);
                    return existing;
                })
                .orElseGet(() -> UserTravelPreference.builder()
                        .user(user)
                        .travelPace(pace)
                        .foodCategories(foods)
                        .activityTypes(activities)
                        .excludedKeywords(excluded)
                        .summaryNote(note)
                        .build());

        return UserTravelPreferenceResponse.from(repository.save(entity));
    }

    public Map<Long, UserTravelPreferenceResponse> getPreferenceMapByUserIds(Collection<Long> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return Collections.emptyMap();
        }
        return repository.findByUserIdIn(userIds).stream()
                .filter(p -> p.getUser() != null && p.getUser().getId() != null)
                .collect(Collectors.toMap(
                        p -> p.getUser().getId(),
                        UserTravelPreferenceResponse::from,
                        (a, b) -> a
                ));
    }

    private String normalizePace(String raw) {
        if (raw == null || raw.isBlank()) {
            return "BALANCED";
        }
        String upper = raw.trim().toUpperCase();
        return switch (upper) {
            case "RELAXED", "BALANCED", "PACKED" -> upper;
            default -> "BALANCED";
        };
    }

    private List<String> sanitizeTags(List<String> raw) {
        if (raw == null) {
            return Collections.emptyList();
        }
        return raw.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .distinct()
                .limit(10)
                .toList();
    }

    private String trimMax(String raw, int maxLen) {
        if (raw == null) {
            return null;
        }
        String trimmed = raw.trim();
        if (trimmed.isEmpty()) {
            return null;
        }
        return trimmed.length() > maxLen ? trimmed.substring(0, maxLen) : trimmed;
    }
}
