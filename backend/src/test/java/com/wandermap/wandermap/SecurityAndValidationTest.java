package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.*;
import com.wandermap.wandermap.domain.expense.CreateExpenseRequest;
import com.wandermap.wandermap.domain.expense.ExpenseService;
import com.wandermap.wandermap.domain.itinerary.AddPlaceRequest;
import com.wandermap.wandermap.domain.itinerary.ItineraryService;
import com.wandermap.wandermap.domain.trip.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class SecurityAndValidationTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private TripService tripService;

    @Autowired
    private ExpenseService expenseService;

    @Autowired
    private ItineraryService itineraryService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginAttemptStore loginAttemptStore;

    @Autowired
    private PasswordResetTokenStore passwordResetTokenStore;

    @Test
    void confirmPasswordResetClearsLoginLockout() {
        String email = "reset-unlock@test.com";
        User user = userRepository.save(User.builder()
                .email(email)
                .password(passwordEncoder.encode("OldPass123"))
                .nickname("잠금해제테스터")
                .provider("LOCAL")
                .emailVerified(true)
                .build());
        loginAttemptStore.clear(email);
        for (int i = 0; i < LoginAttemptStore.MAX_FAIL_ATTEMPTS; i++) {
            loginAttemptStore.recordFailure(email);
        }
        assertThat(loginAttemptStore.isLocked(email)).isTrue();

        String token = passwordResetTokenStore.issueToken(user.getId(), email);
        authService.confirmPasswordReset(token, "NewPass123", "NewPass123");

        assertThat(loginAttemptStore.isLocked(email)).isFalse();
        LoginRequest loginReq = new LoginRequest();
        loginReq.setEmail(email);
        loginReq.setPassword("NewPass123");
        assertThat(authService.login(loginReq).getEmail()).isEqualTo(email);
    }

    @Test
    void completedTripRejectsNewJoinAndOutOfRangeDayRejected() {
        User owner = userRepository.save(User.builder()
                .email("guard-owner@test.com")
                .password("encoded")
                .nickname("가드방장")
                .emailVerified(true)
                .build());
        User outsider = userRepository.save(User.builder()
                .email("guard-outsider@test.com")
                .password("encoded")
                .nickname("가드외부인")
                .emailVerified(true)
                .build());

        TripCreateRequest createReq = new TripCreateRequest();
        createReq.setTitle("3일 여행");
        createReq.setDestination("도쿄");
        createReq.setStartDate(LocalDate.of(2026, 12, 1));
        createReq.setEndDate(LocalDate.of(2026, 12, 3));
        createReq.setUserId(owner.getId());
        TripResponse trip = tripService.createTrip(createReq);

        // 범위 밖 지출 일차(Day 5) 차단
        CreateExpenseRequest badDayExpense = new CreateExpenseRequest();
        badDayExpense.setDayNumber(5);
        badDayExpense.setTitle("범위 밖 지출");
        badDayExpense.setAmount(10000L);
        assertThatThrownBy(() -> expenseService.addExpense(trip.getId(), badDayExpense, owner.getId()))
                .isInstanceOf(IllegalArgumentException.class);

        // 범위 밖 장소 일차(Day 5) 차단
        AddPlaceRequest badDayPlace = new AddPlaceRequest();
        badDayPlace.setUserId(owner.getId());
        badDayPlace.setDayNumber(5);
        badDayPlace.setName("도쿄타워");
        assertThatThrownBy(() -> itineraryService.addPlace(trip.getId(), badDayPlace))
                .isInstanceOf(IllegalArgumentException.class);

        // 완료된 여행 신규 참여 차단
        tripService.updateTripStatus(trip.getId(), owner.getId(), "COMPLETED");
        assertThatThrownBy(() -> tripService.joinTrip(trip.getInviteCode(), outsider.getId()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("완료된 여행");
    }
}
