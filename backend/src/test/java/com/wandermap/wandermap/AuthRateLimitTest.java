package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class AuthRateLimitTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private LoginAttemptStore loginAttemptStore;

    @Autowired
    private EmailOtpStore emailOtpStore;

    @Test
    void loginLocksAfterFiveConsecutiveFailuresAndResetsOnSuccess() {
        String email = "ratelimit-login@test.com";
        userRepository.save(User.builder()
                .email(email)
                .password(passwordEncoder.encode("Pass1234!"))
                .nickname("로그인제한테스터")
                .provider("LOCAL")
                .emailVerified(true)
                .build());
        loginAttemptStore.clear(email);

        LoginRequest wrongReq = new LoginRequest();
        wrongReq.setEmail(email);
        wrongReq.setPassword("WrongPass1!");

        // 1~4회 실패는 일반 오류 (400)
        for (int i = 0; i < 4; i++) {
            assertThatThrownBy(() -> authService.login(wrongReq))
                    .isInstanceOf(IllegalArgumentException.class);
        }

        // 5회 실패 시 429 차단
        assertThatThrownBy(() -> authService.login(wrongReq))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        // 차단 중에는 올바른 비밀번호로도 429
        LoginRequest validReq = new LoginRequest();
        validReq.setEmail(email);
        validReq.setPassword("Pass1234!");
        assertThatThrownBy(() -> authService.login(validReq))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        // 차단 해제 후 3회 실패 → 성공 시 카운트 초기화
        loginAttemptStore.clear(email);
        for (int i = 0; i < 3; i++) {
            assertThatThrownBy(() -> authService.login(wrongReq))
                    .isInstanceOf(IllegalArgumentException.class);
        }
        UserResponse loggedIn = authService.login(validReq);
        assertThat(loggedIn.getEmail()).isEqualTo(email);
        assertThat(loginAttemptStore.getFailCount(email)).isZero();
    }

    @Test
    void emailOtpInvalidatesAfterFiveWrongAttempts() {
        String email = "ratelimit-otp@test.com";
        User user = userRepository.save(User.builder()
                .email(email)
                .password(passwordEncoder.encode("Pass1234!"))
                .nickname("인증코드테스터")
                .provider("LOCAL")
                .emailVerified(false)
                .build());
        emailOtpStore.clearOtp(email);
        emailOtpStore.saveOtp(email, "123456", Duration.ofMinutes(5), Duration.ofSeconds(30));

        // 1~4회 오입력은 남은 시도 안내와 함께 400
        for (int i = 1; i <= 4; i++) {
            int expectedRemaining = 5 - i;
            assertThatThrownBy(() -> authService.verifyEmailCode(user.getId(), email, "000000"))
                    .isInstanceOf(IllegalArgumentException.class)
                    .hasMessageContaining("남은 시도 " + expectedRemaining + "회");
        }

        // 5회 오입력 시 429 및 코드 즉시 폐기
        assertThatThrownBy(() -> authService.verifyEmailCode(user.getId(), email, "000000"))
                .isInstanceOf(ResponseStatusException.class)
                .satisfies(ex -> assertThat(((ResponseStatusException) ex).getStatusCode())
                        .isEqualTo(HttpStatus.TOO_MANY_REQUESTS));

        // 폐기 후에는 기존 정답 코드도 통하지 않음
        assertThat(emailOtpStore.getOtp(email)).isEmpty();
        assertThatThrownBy(() -> authService.verifyEmailCode(user.getId(), email, "123456"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("만료");
    }
}
