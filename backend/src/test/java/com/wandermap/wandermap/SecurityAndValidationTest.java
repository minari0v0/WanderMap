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
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class SecurityAndValidationTest {

    @Autowired
    private AuthController authController;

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

    @Test
    @SuppressWarnings("unchecked")
    void changePasswordRevokesOldRefreshAndIssuesWorkingNewTokens() {
        String email = "pw-rotate@test.com";
        User user = userRepository.save(User.builder()
                .email(email)
                .password(passwordEncoder.encode("OldPass123"))
                .nickname("비번토큰테스터")
                .provider("LOCAL")
                .emailVerified(true)
                .build());

        // 1. 기존 로그인으로 발급받은 refreshToken 확보
        LoginRequest loginReq = new LoginRequest();
        loginReq.setEmail(email);
        loginReq.setPassword("OldPass123");
        ResponseEntity<?> loginRes = authController.login(loginReq);
        assertThat(loginRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        AuthTokenResponse initialTokens = (AuthTokenResponse) loginRes.getBody();
        assertThat(initialTokens).isNotNull();
        String oldRefreshToken = initialTokens.getRefreshToken();

        // 2. 인증 컨텍스트 설정 후 비밀번호 변경 요청
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(user.getId(), null, List.of())
        );
        try {
            ResponseEntity<?> changeRes = authController.changePassword(Map.of(
                    "currentPassword", "OldPass123",
                    "newPassword", "NewPass456",
                    "newPasswordConfirm", "NewPass456"
            ));
            assertThat(changeRes.getStatusCode()).isEqualTo(HttpStatus.OK);
            Map<String, Object> body = (Map<String, Object>) changeRes.getBody();
            assertThat(body).isNotNull();
            String newAccessToken = (String) body.get("accessToken");
            String newRefreshToken = (String) body.get("refreshToken");
            assertThat(newAccessToken).isNotBlank();
            assertThat(newRefreshToken).isNotBlank().isNotEqualTo(oldRefreshToken);

            // 3. 이전 refreshToken은 거부(401)
            ResponseEntity<?> oldRefreshRes = authController.refresh(Map.of("refreshToken", oldRefreshToken));
            assertThat(oldRefreshRes.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

            // 4. 새로 발급된 refreshToken은 갱신 성공(200)
            ResponseEntity<?> newRefreshRes = authController.refresh(Map.of("refreshToken", newRefreshToken));
            assertThat(newRefreshRes.getStatusCode()).isEqualTo(HttpStatus.OK);
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
