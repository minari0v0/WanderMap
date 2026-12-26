package com.wandermap.wandermap.domain.auth;

import com.wandermap.wandermap.domain.expense.TripExpenseRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryDay;
import com.wandermap.wandermap.domain.itinerary.ItineraryDayRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlace;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlaceRepository;
import com.wandermap.wandermap.domain.itinerary.PlaceVoteRepository;
import com.wandermap.wandermap.domain.preference.UserTravelPreferenceRepository;
import com.wandermap.wandermap.domain.trip.Trip;
import com.wandermap.wandermap.domain.trip.TripInviteCacheStore;
import com.wandermap.wandermap.domain.trip.TripMember;
import com.wandermap.wandermap.domain.trip.TripMemberRepository;
import com.wandermap.wandermap.domain.trip.TripRepository;
import com.wandermap.wandermap.domain.trip.TripRevisionService;
import com.wandermap.wandermap.domain.trip.TripRole;
import com.wandermap.wandermap.global.security.RefreshTokenStore;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class AuthService {

    private final UserRepository userRepository;
    private final UserSocialAccountRepository socialAccountRepository;
    private final EmailVerificationRepository emailVerificationRepository;
    private final TripRepository tripRepository;
    private final TripMemberRepository tripMemberRepository;
    private final UserTravelPreferenceRepository userTravelPreferenceRepository;
    private final ItineraryDayRepository itineraryDayRepository;
    private final ItineraryPlaceRepository itineraryPlaceRepository;
    private final PlaceVoteRepository placeVoteRepository;
    private final TripInviteCacheStore tripInviteCacheStore;
    private final TripRevisionService tripRevisionService;
    private final EmailOtpStore emailOtpStore;
    private final LoginAttemptStore loginAttemptStore;
    private final PasswordResetTokenStore passwordResetTokenStore;
    private final MailNotificationService mailNotificationService;
    private final TripExpenseRepository tripExpenseRepository;
    private final RefreshTokenStore refreshTokenStore;
    private final PasswordEncoder passwordEncoder;

    @org.springframework.beans.factory.annotation.Value("${app.frontend-url:http://localhost:3000}")
    private String frontendUrl;

    private static final java.util.regex.Pattern PASSWORD_PATTERN = java.util.regex.Pattern
            .compile("^(?=.*[A-Za-z])(?=.*\\d).{8,20}$");
    private static final java.util.regex.Pattern NICKNAME_PATTERN = java.util.regex.Pattern
            .compile("^[a-zA-Z0-9가-힣_\\-\\s]{2,16}$");

    private static final int EXPIRY_MINUTES = 5;
    private static final int RESEND_COOLDOWN_SECONDS = 30;
    private static final int MAX_RESEND_COUNT = 5;
    private static final int MAX_OTP_VERIFY_FAILS = 5;

    @Transactional
    public UserResponse signup(SignupRequest request) {
        if (request.getEmail() == null || request.getEmail().isBlank()) {
            throw new IllegalArgumentException("이메일을 입력해 주세요.");
        }
        if (request.getPassword() == null || !PASSWORD_PATTERN.matcher(request.getPassword()).matches()) {
            throw new IllegalArgumentException("비밀번호는 영문과 숫자를 포함하여 8~20자여야 합니다.");
        }
        if (request.getNickname() == null || request.getNickname().isBlank()) {
            throw new IllegalArgumentException("닉네임을 입력해 주세요.");
        }

        String normalizedEmail = request.getEmail().trim().toLowerCase();
        String trimmedNickname = request.getNickname().trim();

        if (!NICKNAME_PATTERN.matcher(trimmedNickname).matches()) {
            throw new IllegalArgumentException("닉네임은 2~16자의 한글, 영문, 숫자만 사용 가능합니다.");
        }
        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new IllegalArgumentException("이미 사용 중인 이메일입니다: " + normalizedEmail);
        }
        if (userRepository.existsByNickname(trimmedNickname)) {
            throw new IllegalArgumentException("이미 사용 중인 닉네임입니다: " + trimmedNickname);
        }

        User user = User.builder()
                .email(normalizedEmail)
                .password(passwordEncoder.encode(request.getPassword()))
                .nickname(trimmedNickname)
                .profileImage(request.getProfileImage() != null && !request.getProfileImage().isBlank()
                        ? request.getProfileImage()
                        : User.generateRandomProfileImage())
                .provider("LOCAL")
                .emailVerified(false)
                .build();

        User savedUser = userRepository.save(user);
        return buildUserResponse(savedUser);
    }

    public UserResponse login(LoginRequest request) {
        if (request.getEmail() == null || request.getEmail().isBlank()) {
            throw new IllegalArgumentException("이메일을 입력해 주세요.");
        }
        if (request.getPassword() == null || request.getPassword().isBlank()) {
            throw new IllegalArgumentException("비밀번호를 입력해 주세요.");
        }

        String normalizedEmail = request.getEmail().trim().toLowerCase();

        if (loginAttemptStore.isLocked(normalizedEmail)) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                    "로그인 시도가 너무 많습니다. 15분 후 다시 시도해 주세요.");
        }

        User user = userRepository.findByEmail(normalizedEmail).orElse(null);
        if (user == null) {
            recordLoginFailureOrThrowLocked(normalizedEmail);
            throw new IllegalArgumentException("가입되지 않은 이메일이거나 비밀번호가 올바르지 않습니다.");
        }

        if (user.getPassword() == null || user.getPassword().isBlank()) {
            throw new IllegalArgumentException("소셜 로그인으로 가입된 계정입니다. 간편 로그인을 이용해 주세요.");
        }

        if (!passwordEncoder.matches(request.getPassword(), user.getPassword())) {
            recordLoginFailureOrThrowLocked(normalizedEmail);
            throw new IllegalArgumentException("가입되지 않은 이메일이거나 비밀번호가 올바르지 않습니다.");
        }

        loginAttemptStore.clear(normalizedEmail);
        return buildUserResponse(user);
    }

    private void recordLoginFailureOrThrowLocked(String normalizedEmail) {
        int attempts = loginAttemptStore.recordFailure(normalizedEmail);
        if (attempts >= LoginAttemptStore.MAX_FAIL_ATTEMPTS) {
            throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                    "로그인에 5회 연속 실패했습니다. 15분 후 다시 시도해 주세요.");
        }
    }

    public UserResponse getMe(Long userId) {
        User user = getUser(userId);
        return buildUserResponse(user);
    }

    public boolean isNicknameDuplicate(String nickname, Long excludeUserId) {
        if (nickname == null || nickname.isBlank()) {
            throw new IllegalArgumentException("닉네임을 입력해 주세요.");
        }
        String trimmed = nickname.trim();
        if (excludeUserId != null) {
            User current = userRepository.findById(excludeUserId).orElse(null);
            if (current != null && trimmed.equals(current.getNickname())) {
                return false;
            }
        }
        return userRepository.existsByNickname(trimmed);
    }

    /**
     * 중복된 닉네임에 순차 채번(1, 2, ...)을 붙여 사용 가능한 첫 닉네임을 반환한다.
     * - withSpace = true: 사용자 입력 닉네임 추천용 ("민수 1", "민수 2")
     * - withSpace = false: 랜덤 닉네임 채번용 ("청량한바다표범1", "청량한바다표범2")
     */
    public String suggestAvailableNickname(String baseNickname, boolean withSpace) {
        String base = baseNickname == null ? "" : baseNickname.trim();
        if (base.isEmpty()) {
            base = "여행가";
        }
        String queryPrefix = base.length() > 10 ? base.substring(0, 10) : base;
        java.util.Set<String> existing = new java.util.HashSet<>(
                userRepository.findNicknamesStartingWith(queryPrefix));
        for (int n = 1; n <= 9999; n++) {
            String suffix = withSpace ? (" " + n) : String.valueOf(n);
            int maxBaseLen = Math.max(1, 16 - suffix.length());
            String trimmedBase = base.length() > maxBaseLen ? base.substring(0, maxBaseLen).trim() : base;
            String candidate = trimmedBase + suffix;
            if (!existing.contains(candidate) && !userRepository.existsByNickname(candidate)) {
                return candidate;
            }
        }
        return base.substring(0, Math.min(10, base.length())) + System.currentTimeMillis() % 10000;
    }

    @Transactional
    public UserResponse updateProfile(Long userId, String nickname, String profileImage, String bio) {
        User user = getUser(userId);

        if ("LOCAL".equalsIgnoreCase(user.getProvider()) && !user.isEmailVerified()) {
            throw new IllegalArgumentException("이메일 인증을 완료한 후에만 프로필을 설정할 수 있습니다.");
        }

        if (nickname != null && !nickname.isBlank()) {
            String trimmedNickname = nickname.trim();
            if (!NICKNAME_PATTERN.matcher(trimmedNickname).matches()) {
                throw new IllegalArgumentException("닉네임은 2~16자의 한글, 영문, 숫자만 사용 가능합니다.");
            }
            if (!trimmedNickname.equals(user.getNickname()) && userRepository.existsByNickname(trimmedNickname)) {
                throw new IllegalArgumentException("이미 사용 중인 닉네임입니다.");
            }
        }

        user.updateProfile(nickname, profileImage, bio);
        return buildUserResponse(user);
    }

    @Transactional
    public UserResponse changePassword(Long userId, String currentPassword, String newPassword,
            String newPasswordConfirm) {
        User user = getUser(userId);

        if (newPassword == null || !PASSWORD_PATTERN.matcher(newPassword).matches()) {
            throw new IllegalArgumentException("새 비밀번호는 8~20자의 영문과 숫자를 조합하여 입력해 주세요.");
        }
        if (newPasswordConfirm != null && !newPassword.equals(newPasswordConfirm)) {
            throw new IllegalArgumentException("새 비밀번호와 비밀번호 확인이 일치하지 않습니다.");
        }

        if (user.getPassword() != null && !user.getPassword().isBlank()) {
            if (currentPassword == null || !passwordEncoder.matches(currentPassword, user.getPassword())) {
                throw new IllegalArgumentException("현재 비밀번호가 일치하지 않습니다.");
            }
            if (passwordEncoder.matches(newPassword, user.getPassword())) {
                throw new IllegalArgumentException("현재 사용 중인 비밀번호와 동일한 비밀번호로는 변경할 수 없습니다.");
            }
        }

        user.updatePassword(passwordEncoder.encode(newPassword));
        return buildUserResponse(user);
    }

    public void requestPasswordReset(String email) {
        if (email == null || email.isBlank()) {
            throw new IllegalArgumentException("이메일을 입력해 주세요.");
        }
        String normalizedEmail = email.trim().toLowerCase();
        if (normalizedEmail.endsWith("@social.wandermap.local")) {
            return;
        }
        User user = userRepository.findByEmail(normalizedEmail).orElse(null);
        if (user == null) {
            // 계정 존재 여부를 외부에 노출하지 않음 (개인정보 보호)
            return;
        }
        if (passwordResetTokenStore.isCooldownActive(normalizedEmail)) {
            return;
        }

        String token = passwordResetTokenStore.issueToken(user.getId(), normalizedEmail);
        String cleanFrontend = frontendUrl != null ? frontendUrl.replaceAll("/+$", "") : "http://localhost:3000";
        String resetUrl = cleanFrontend + "/reset-password?token=" + token;
        mailNotificationService.sendPasswordResetEmail(normalizedEmail, resetUrl);
    }

    public boolean verifyPasswordResetToken(String token) {
        return passwordResetTokenStore.resolveUserId(token)
                .flatMap(userRepository::findById)
                .isPresent();
    }

    @Transactional
    public void confirmPasswordReset(String token, String newPassword, String newPasswordConfirm) {
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException("유효하지 않거나 만료된 비밀번호 재설정 링크입니다.");
        }
        if (newPassword == null || !PASSWORD_PATTERN.matcher(newPassword).matches()) {
            throw new IllegalArgumentException("비밀번호는 영문과 숫자를 포함하여 8~20자여야 합니다.");
        }
        if (newPasswordConfirm == null || !newPassword.equals(newPasswordConfirm)) {
            throw new IllegalArgumentException("비밀번호 확인이 일치하지 않습니다.");
        }

        Long userId = passwordResetTokenStore.resolveUserId(token)
                .orElseThrow(() -> new IllegalArgumentException("유효하지 않거나 만료된 비밀번호 재설정 링크입니다."));

        User user = getUser(userId);
        if (user.getPassword() != null && !user.getPassword().isBlank()
                && passwordEncoder.matches(newPassword, user.getPassword())) {
            throw new IllegalArgumentException("현재 사용 중인 비밀번호와 동일한 비밀번호로는 변경할 수 없습니다.");
        }

        // 모든 검증 완료 후 원자적으로 토큰 1회 소비 (동시 요청 이중 사용 방지)
        Long consumedUserId = passwordResetTokenStore.consumeAndResolveUserId(token)
                .orElseThrow(() -> new IllegalArgumentException("유효하지 않거나 만료된 비밀번호 재설정 링크입니다."));
        if (!consumedUserId.equals(user.getId())) {
            throw new IllegalArgumentException("유효하지 않거나 만료된 비밀번호 재설정 링크입니다.");
        }

        user.updatePassword(passwordEncoder.encode(newPassword));
        refreshTokenStore.deleteAllForUser(user.getId());
    }

    @Transactional
    public String sendEmailVerificationCode(Long userId, String emailParam) {
        String targetEmail;
        if (userId != null) {
            User user = getUser(userId);
            targetEmail = user.getEmail();
        } else if (emailParam != null && !emailParam.isBlank()) {
            targetEmail = emailParam.trim().toLowerCase();
        } else {
            throw new IllegalArgumentException("인증할 이메일 정보가 필요합니다.");
        }

        if (emailOtpStore.isCooldownActive(targetEmail)) {
            throw new IllegalArgumentException("인증 코드는 30초 간격으로 재전송할 수 있습니다. 잠시 후 다시 시도해 주세요.");
        }
        if (emailOtpStore.getResendCount(targetEmail) >= MAX_RESEND_COUNT) {
            throw new IllegalArgumentException("인증 코드 재전송 횟수(최대 5회)를 초과했습니다. 잠시 후 다시 시도해 주세요.");
        }

        String code = generate6DigitCode();
        emailOtpStore.saveOtp(
                targetEmail,
                code,
                Duration.ofMinutes(EXPIRY_MINUTES),
                Duration.ofSeconds(RESEND_COOLDOWN_SECONDS));
        mailNotificationService.sendEmailVerificationCode(targetEmail, code);

        return code;
    }

    @Transactional
    public UserResponse verifyEmailCode(Long userId, String emailParam, String code) {
        if (code == null || code.trim().length() != 6) {
            throw new IllegalArgumentException("6자리 인증 코드를 정확히 입력해 주세요.");
        }

        User user = userId != null ? getUser(userId) : null;
        String targetEmail = user != null
                ? user.getEmail()
                : (emailParam != null ? emailParam.trim().toLowerCase() : null);

        if (targetEmail == null || targetEmail.isBlank()) {
            throw new IllegalArgumentException("인증할 이메일 정보가 없습니다.");
        }

        String savedCode = emailOtpStore.getOtp(targetEmail)
                .orElseThrow(() -> new IllegalArgumentException("인증 요청 내역이 없거나 만료되었습니다. 코드를 다시 전송해 주세요."));

        if (!savedCode.equals(code.trim())) {
            int failCount = emailOtpStore.recordVerifyFailure(targetEmail, Duration.ofMinutes(EXPIRY_MINUTES));
            if (failCount >= MAX_OTP_VERIFY_FAILS) {
                emailOtpStore.invalidateOtpOnly(targetEmail);
                throw new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.TOO_MANY_REQUESTS,
                        "인증 코드를 5회 이상 잘못 입력해 코드가 만료되었습니다. 새 코드를 다시 전송해 주세요.");
            }
            int remaining = MAX_OTP_VERIFY_FAILS - failCount;
            throw new IllegalArgumentException("인증 코드가 일치하지 않습니다. (남은 시도 " + remaining + "회)");
        }

        emailOtpStore.clearOtp(targetEmail);

        if (user == null) {
            user = userRepository.findByEmail(targetEmail).orElse(null);
        }
        if (user != null) {
            user.verifyEmail();
            return buildUserResponse(user);
        }
        return null;
    }

    @Transactional
    public UserResponse linkSocial(Long userId, String provider, String oauthId) {
        User user = getUser(userId);
        String upperProvider = provider.toUpperCase();

        if (socialAccountRepository.findByUserIdAndProvider(userId, upperProvider).isEmpty()) {
            UserSocialAccount socialAccount = UserSocialAccount.builder()
                    .user(user)
                    .provider(upperProvider)
                    .oauthId(oauthId != null && !oauthId.isBlank() ? oauthId
                            : "linked-" + upperProvider.toLowerCase() + "-" + userId)
                    .build();
            socialAccountRepository.save(socialAccount);
        }

        return buildUserResponse(user);
    }

    @Transactional
    public UserResponse unlinkSocial(Long userId, String provider) {
        User user = getUser(userId);
        String upperProvider = provider.toUpperCase();

        boolean hasPassword = user.getPassword() != null && !user.getPassword().isBlank();
        List<UserSocialAccount> linkedAccounts = socialAccountRepository.findByUserId(userId);
        long remainingCount = linkedAccounts.stream()
                .filter(acc -> !upperProvider.equalsIgnoreCase(acc.getProvider()))
                .count();

        if (!hasPassword && remainingCount == 0) {
            throw new IllegalArgumentException("비밀번호가 설정되지 않은 계정은 마지막 소셜 연동을 해제할 수 없습니다. 먼저 비밀번호를 설정해 주세요.");
        }

        socialAccountRepository.deleteByUserIdAndProvider(userId, upperProvider);
        return buildUserResponse(user);
    }

    @Transactional
    public void withdraw(Long userId) {
        User user = getUser(userId);

        // 1. 유저가 제출한 투표, 선호도 설문, 지출 내역 참조 및 참여한 여정 멤버십 정리
        placeVoteRepository.deleteByUserId(userId);
        userTravelPreferenceRepository.deleteByUserId(userId);
        tripExpenseRepository.clearPayerUserByUserId(userId);
        tripExpenseRepository.clearCreatedByByUserId(userId);
        // bulk UPDATE 이후 영속성 컨텍스트가 초기화되므로 managed User를 다시 조회
        user = getUser(userId);
        tripMemberRepository.deleteByUser(user);

        // 2. 유저가 방장(createdBy)인 여행 방 처리:
        //    - 다른 멤버가 남아 있으면 가장 먼저 합류한 멤버에게 방장 자동 위임 (일정·지출·기록 유지)
        //    - 혼자 남은 여행 방만 하위 데이터와 함께 영구 삭제
        List<Trip> createdTrips = tripRepository.findByCreatedBy(user);
        for (Trip trip : createdTrips) {
            List<TripMember> remainingMembers = tripMemberRepository.findByTripOrderByJoinedAtAsc(trip)
                    .stream()
                    .filter(m -> m.getUser() != null && !Objects.equals(m.getUser().getId(), userId))
                    .toList();

            if (!remainingMembers.isEmpty()) {
                TripMember nextOwner = remainingMembers.get(0);
                nextOwner.updateRole(TripRole.OWNER);
                trip.transferOwner(nextOwner.getUser());
                tripRevisionService.bump(trip.getId());
                continue;
            }

            tripExpenseRepository.deleteByTripId(trip.getId());
            List<ItineraryDay> days = itineraryDayRepository.findByTripIdOrderByDayNumberAsc(trip.getId());
            if (!days.isEmpty()) {
                List<Long> dayIds = days.stream().map(ItineraryDay::getId).toList();
                List<ItineraryPlace> places = itineraryPlaceRepository.findByDayIdInOrderByVisitOrderAsc(dayIds);
                if (!places.isEmpty()) {
                    List<Long> placeIds = places.stream().map(ItineraryPlace::getId).toList();
                    placeVoteRepository.deleteByItineraryPlaceIdIn(placeIds);
                    itineraryPlaceRepository.deleteAll(places);
                }
                itineraryDayRepository.deleteAll(days);
            }
            tripMemberRepository.deleteByTrip(trip);
            tripInviteCacheStore.evict(trip.getInviteCode());
            tripRepository.delete(trip);
        }

        // 3. 소셜 연동, 이메일 인증 내역, 로그인 실패 카운트, 리프레시 토큰 및 계정 영구 삭제
        socialAccountRepository.deleteByUserId(userId);
        emailOtpStore.clearOtp(user.getEmail());
        loginAttemptStore.clear(user.getEmail());
        emailVerificationRepository.deleteByEmail(user.getEmail());
        userRepository.delete(user);
        refreshTokenStore.deleteAllForUser(userId);
    }

    private User getUser(Long userId) {
        if (userId == null) {
            throw new IllegalArgumentException("사용자 ID가 필요합니다.");
        }
        return userRepository.findById(userId)
                .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 사용자입니다. ID: " + userId));
    }

    private UserResponse buildUserResponse(User user) {
        List<String> linked = socialAccountRepository.findByUserId(user.getId())
                .stream()
                .map(UserSocialAccount::getProvider)
                .collect(Collectors.toList());
        return UserResponse.from(user, linked);
    }

    private String generate6DigitCode() {
        SecureRandom random = new SecureRandom();
        int number = random.nextInt(900000) + 100000;
        return String.valueOf(number);
    }
}
