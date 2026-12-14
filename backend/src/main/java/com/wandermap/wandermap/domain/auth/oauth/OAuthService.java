package com.wandermap.wandermap.domain.auth.oauth;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.auth.UserResponse;
import com.wandermap.wandermap.domain.auth.UserSocialAccount;
import com.wandermap.wandermap.domain.auth.UserSocialAccountRepository;
import com.wandermap.wandermap.global.exception.ForbiddenException;
import com.wandermap.wandermap.global.exception.UnauthorizedException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.util.UriComponentsBuilder;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.List;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class OAuthService {

    private static final Pattern NICKNAME_PATTERN = Pattern.compile("^[a-zA-Z0-9가-힣_\\-\\s]{2,16}$");
    private static final String[] NICKNAME_PREFIXES = {
            "소용돌이속", "화끈한", "검은색", "노을빛", "바람타는", "반짝이는",
            "느긋한", "설레는", "신비로운", "유쾌한", "포근한", "산뜻한",
            "은은한", "용감한", "달빛아래", "구름위", "별빛품은", "청량한",
            "낭만적인", "자유로운", "따뜻한", "말랑한", "씩씩한", "호기심많은"
    };
    private static final String[] NICKNAME_NOUNS = {
            "조약돌", "늑대", "하트", "고슴도치", "여우", "나침반",
            "별똥별", "고래", "발자국", "도토리", "수달", "파도",
            "등대", "열기구", "펭귄", "하늘", "다람쥐", "모래시계",
            "캠프파이어", "종이비행기", "은하수", "선인장", "바다표범", "여행가"
    };

    private final OAuthProperties properties;
    private final OAuthStateStore stateStore;
    private final OAuthProviderClient providerClient;
    private final UserRepository userRepository;
    private final UserSocialAccountRepository socialAccountRepository;

    public record PendingSignupView(
            String provider,
            String suggestedNickname,
            String oauthProfileImage,
            boolean hasOauthProfileImage,
            String defaultProfileImage
    ) {}

    public record OAuthLoginResult(UserResponse user, String redirect) {}

    public record AuthorizeRedirect(String url, String nonce) {}

    public record LinkConfirmResult(String provider, UserResponse user) {}

    public String generateUniqueRandomNickname() {
        java.util.concurrent.ThreadLocalRandom rnd = java.util.concurrent.ThreadLocalRandom.current();
        String base = NICKNAME_PREFIXES[rnd.nextInt(NICKNAME_PREFIXES.length)]
                + NICKNAME_NOUNS[rnd.nextInt(NICKNAME_NOUNS.length)];
        String normalizedBase = base.length() > 16 ? base.substring(0, 16) : base;

        String queryPrefix = normalizedBase.length() > 10 ? normalizedBase.substring(0, 10) : normalizedBase;
        java.util.Set<String> existing = new java.util.HashSet<>(
                userRepository.findNicknamesStartingWith(queryPrefix)
        );

        if (!existing.contains(normalizedBase) && !userRepository.existsByNickname(normalizedBase)) {
            return normalizedBase;
        }

        for (int n = 1; n <= 9999; n++) {
            String suffix = String.valueOf(n);
            int maxBaseLen = Math.max(1, 16 - suffix.length());
            String trimmedBase = normalizedBase.length() > maxBaseLen
                    ? normalizedBase.substring(0, maxBaseLen).trim()
                    : normalizedBase;
            String candidate = trimmedBase + suffix;
            if (!existing.contains(candidate) && !userRepository.existsByNickname(candidate)) {
                return candidate;
            }
        }
        String fallbackBase = normalizedBase.length() > 12 ? normalizedBase.substring(0, 12) : normalizedBase;
        return fallbackBase + rnd.nextInt(100, 9999);
    }

    public AuthorizeRedirect buildLoginAuthorizeRedirect(String provider, String redirectPath) {
        String upper = normalizeProvider(provider);
        if (!properties.isConfigured(upper)) {
            String fallbackUrl = UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + "/login")
                    .queryParam("oauthError", "NOT_CONFIGURED")
                    .queryParam("provider", upper)
                    .build()
                    .encode()
                    .toUriString();
            return new AuthorizeRedirect(fallbackUrl, null);
        }
        String safeRedirect = sanitizeRedirectPath(redirectPath);
        String nonce = stateStore.generateNonce();
        String state = stateStore.createState(new OAuthStateStore.OAuthStatePayload(upper, "LOGIN", null, safeRedirect, nonce));
        return new AuthorizeRedirect(providerClient.buildAuthorizeUrl(upper, state), nonce);
    }

    public String createLinkStartUrl(String provider, Long userId) {
        if (userId == null) {
            throw new IllegalArgumentException("로그인이 필요한 기능입니다.");
        }
        String upper = normalizeProvider(provider);
        if (!properties.isConfigured(upper)) {
            throw new IllegalArgumentException(providerDisplayName(upper) + " OAuth 설정이 아직 등록되지 않았습니다.");
        }
        String ticket = stateStore.createLinkTicket(new OAuthStateStore.LinkTicketPayload(upper, userId));
        return UriComponentsBuilder.fromUriString(
                        properties.getBackendUrl() + "/api/auth/oauth/" + upper.toLowerCase() + "/link-start"
                )
                .queryParam("ticket", ticket)
                .build()
                .encode()
                .toUriString();
    }

    public AuthorizeRedirect startLinkAuthorize(String provider, String ticket) {
        String upper = normalizeProvider(provider);
        if (!properties.isConfigured(upper)) {
            return new AuthorizeRedirect(
                    UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + "/settings")
                            .queryParam("oauthError", "NOT_CONFIGURED")
                            .queryParam("provider", upper)
                            .build()
                            .encode()
                            .toUriString(),
                    null
            );
        }
        Optional<OAuthStateStore.LinkTicketPayload> ticketOpt = stateStore.consumeLinkTicket(ticket);
        if (ticketOpt.isEmpty() || !upper.equalsIgnoreCase(ticketOpt.get().provider()) || ticketOpt.get().userId() == null) {
            return new AuthorizeRedirect(buildFrontendRedirect("/settings", "oauthError", "INVALID_STATE"), null);
        }
        String nonce = stateStore.generateNonce();
        String state = stateStore.createState(
                new OAuthStateStore.OAuthStatePayload(upper, "LINK", ticketOpt.get().userId(), "/settings", nonce)
        );
        return new AuthorizeRedirect(providerClient.buildAuthorizeUrl(upper, state), nonce);
    }

    @Transactional
    public String handleCallback(String provider, String code, String state, String error, String cookieNonce) {
        String upper = normalizeProvider(provider);
        Optional<OAuthStateStore.OAuthStatePayload> stateOpt = stateStore.consumeState(state);

        boolean isLinkMode = stateOpt.isPresent() && "LINK".equalsIgnoreCase(stateOpt.get().mode());
        String errorBasePath = isLinkMode ? "/settings" : "/login";

        if (error != null && !error.isBlank()) {
            return buildFrontendRedirect(errorBasePath, "oauthError", "OAUTH_CANCELLED");
        }
        if (stateOpt.isEmpty() || !upper.equalsIgnoreCase(stateOpt.get().provider()) || code == null || code.isBlank()) {
            return buildFrontendRedirect(errorBasePath, "oauthError", "INVALID_STATE");
        }

        OAuthStateStore.OAuthStatePayload statePayload = stateOpt.get();
        if (!isValidNonce(statePayload.nonce(), cookieNonce)) {
            return buildFrontendRedirect(errorBasePath, "oauthError", "INVALID_STATE");
        }

        OAuthProviderClient.OAuthUserProfile profile;
        try {
            profile = providerClient.fetchUserProfile(upper, code, state);
        } catch (Exception e) {
            log.warn("OAuth profile fetch failed. provider={}, cause={}", upper, e.getMessage());
            return buildFrontendRedirect(errorBasePath, "oauthError", "PROVIDER_ERROR");
        }

        if ("LINK".equalsIgnoreCase(statePayload.mode())) {
            return handleLinkCallback(upper, statePayload.linkUserId(), profile);
        }
        return handleLoginCallback(upper, statePayload.redirectPath(), profile);
    }

    private static boolean isValidNonce(String expectedNonce, String actualNonce) {
        if (expectedNonce == null || expectedNonce.isBlank() || actualNonce == null || actualNonce.isBlank()) {
            return false;
        }
        return MessageDigest.isEqual(
                expectedNonce.getBytes(StandardCharsets.UTF_8),
                actualNonce.trim().getBytes(StandardCharsets.UTF_8)
        );
    }

    public PendingSignupView getPendingSignup(String ticket) {
        OAuthStateStore.PendingSocialSignupPayload pending = stateStore.getPendingSignup(ticket)
                .orElseThrow(() -> new IllegalArgumentException("소셜 회원가입 세션이 만료되었습니다. 다시 시도해 주세요."));
        boolean hasOauthImg = pending.profileImage() != null && !pending.profileImage().isBlank();
        return new PendingSignupView(
                pending.provider(),
                generateUniqueRandomNickname(),
                hasOauthImg ? pending.profileImage() : null,
                hasOauthImg,
                User.generateRandomProfileImage()
        );
    }

    @Transactional
    public OAuthLoginResult completeSocialSignup(
            String ticket,
            String nicknameInput,
            Boolean useOauthProfileImage,
            String defaultProfileImage
    ) {
        OAuthStateStore.PendingSocialSignupPayload pending = stateStore.getPendingSignup(ticket)
                .orElseThrow(() -> new IllegalArgumentException("소셜 회원가입 세션이 만료되었습니다. 다시 시도해 주세요."));

        String trimmedNickname = nicknameInput != null ? nicknameInput.trim() : "";
        if (!NICKNAME_PATTERN.matcher(trimmedNickname).matches()) {
            throw new IllegalArgumentException("닉네임은 2~16자의 한글, 영문, 숫자만 사용 가능합니다.");
        }
        if (userRepository.existsByNickname(trimmedNickname)) {
            throw new IllegalArgumentException("이미 사용 중인 닉네임입니다.");
        }

        boolean emailFromProvider = pending.email() != null && !pending.email().isBlank();
        String resolvedEmail = emailFromProvider
                ? pending.email().trim().toLowerCase()
                : buildPlaceholderSocialEmail(pending.provider(), pending.oauthId());

        if (userRepository.existsByEmail(resolvedEmail)) {
            throw new IllegalArgumentException("이미 가입된 이메일입니다. 기존 계정으로 로그인한 뒤 설정에서 소셜 계정을 연결해 주세요.");
        }

        if (socialAccountRepository.findByProviderAndOauthId(pending.provider(), pending.oauthId()).isPresent()
                || userRepository.findByProviderAndOauthId(pending.provider(), pending.oauthId()).isPresent()) {
            throw new IllegalArgumentException("이미 가입된 소셜 계정입니다. 로그인을 진행해 주세요.");
        }

        boolean hasOauthImg = pending.profileImage() != null && !pending.profileImage().isBlank();
        String resolvedProfileImage;
        if (Boolean.TRUE.equals(useOauthProfileImage) && hasOauthImg) {
            resolvedProfileImage = pending.profileImage();
        } else if (defaultProfileImage != null && !defaultProfileImage.isBlank()) {
            resolvedProfileImage = defaultProfileImage.trim();
        } else {
            resolvedProfileImage = User.generateRandomProfileImage();
        }

        // 모든 검증 통과 후 티켓 소비
        stateStore.consumePendingSignup(ticket);

        boolean trustedVerifiedEmail = "GOOGLE".equalsIgnoreCase(pending.provider())
                && emailFromProvider
                && pending.emailVerified();

        User newUser = User.builder()
                .email(resolvedEmail)
                .password(null)
                .nickname(trimmedNickname)
                .profileImage(resolvedProfileImage)
                .provider(pending.provider())
                .oauthId(pending.oauthId())
                .emailVerified(trustedVerifiedEmail)
                .build();

        User savedUser = userRepository.save(newUser);

        UserSocialAccount socialLink = UserSocialAccount.builder()
                .user(savedUser)
                .provider(pending.provider())
                .oauthId(pending.oauthId())
                .build();
        socialAccountRepository.save(socialLink);

        return new OAuthLoginResult(buildUserResponse(savedUser), sanitizeRedirectPath(pending.redirectPath()));
    }

    private static String buildPlaceholderSocialEmail(String provider, String oauthId) {
        String safeProvider = (provider != null ? provider.toLowerCase() : "social").replaceAll("[^a-z0-9]", "");
        String safeId = (oauthId != null ? oauthId : "").replaceAll("[^a-zA-Z0-9]", "");
        if (safeId.length() > 24) {
            safeId = safeId.substring(0, 24);
        }
        if (safeId.isEmpty()) {
            safeId = java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 12);
        }
        return safeProvider + "_" + safeId.toLowerCase() + "@social.wandermap.local";
    }

    public OAuthLoginResult exchangeLoginCode(String code) {
        OAuthStateStore.LoginExchangePayload payload = stateStore.consumeLoginExchange(code)
                .orElseThrow(() -> new IllegalArgumentException("유효하지 않거나 만료된 소셜 로그인 코드입니다."));

        User user = userRepository.findById(payload.userId())
                .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 사용자입니다."));

        return new OAuthLoginResult(buildUserResponse(user), sanitizeRedirectPath(payload.redirectPath()));
    }

    private String handleLinkCallback(String provider, Long userId, OAuthProviderClient.OAuthUserProfile profile) {
        if (userId == null) {
            return buildFrontendRedirect("/settings", "oauthError", "UNAUTHORIZED");
        }
        User user = userRepository.findById(userId).orElse(null);
        if (user == null) {
            return buildFrontendRedirect("/settings", "oauthError", "UNAUTHORIZED");
        }

        Optional<UserSocialAccount> existingByOauth = socialAccountRepository.findByProviderAndOauthId(provider, profile.oauthId());
        if (existingByOauth.isPresent() && !existingByOauth.get().getUser().getId().equals(userId)) {
            return buildFrontendRedirect("/settings", "oauthError", "ALREADY_LINKED");
        }

        Optional<User> existingPrimary = userRepository.findByProviderAndOauthId(provider, profile.oauthId());
        if (existingPrimary.isPresent() && !existingPrimary.get().getId().equals(userId)) {
            return buildFrontendRedirect("/settings", "oauthError", "ALREADY_LINKED");
        }

        // 콜백에서 즉시 연결하지 않고, 로그인된 본인 브라우저의 link-confirm에서 확인 후 연결
        String linkCode = stateStore.createPendingLink(
                new OAuthStateStore.PendingLinkPayload(userId, provider, profile.oauthId())
        );

        return UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + "/settings")
                .queryParam("linkCode", linkCode)
                .build()
                .encode()
                .toUriString();
    }

    @Transactional
    public LinkConfirmResult confirmLink(String code, Long currentUserId) {
        if (currentUserId == null) {
            throw new UnauthorizedException("로그인이 필요합니다.");
        }
        OAuthStateStore.PendingLinkPayload payload = stateStore.consumePendingLink(code)
                .orElseThrow(() -> new ForbiddenException("소셜 계정 연결 요청이 유효하지 않습니다."));

        if (!currentUserId.equals(payload.userId())) {
            throw new ForbiddenException("소셜 계정 연결 요청이 유효하지 않습니다.");
        }

        User user = userRepository.findById(currentUserId)
                .orElseThrow(() -> new UnauthorizedException("로그인이 필요합니다."));

        String provider = normalizeProvider(payload.provider());
        String oauthId = payload.oauthId();

        Optional<UserSocialAccount> existingByOauth = socialAccountRepository.findByProviderAndOauthId(provider, oauthId);
        if (existingByOauth.isPresent() && !existingByOauth.get().getUser().getId().equals(currentUserId)) {
            throw new IllegalArgumentException("이미 다른 WanderMap 계정에 연결된 소셜 계정입니다.");
        }

        Optional<User> existingPrimary = userRepository.findByProviderAndOauthId(provider, oauthId);
        if (existingPrimary.isPresent() && !existingPrimary.get().getId().equals(currentUserId)) {
            throw new IllegalArgumentException("이미 다른 WanderMap 계정에 연결된 소셜 계정입니다.");
        }

        if (socialAccountRepository.findByUserIdAndProvider(currentUserId, provider).isEmpty()) {
            socialAccountRepository.save(UserSocialAccount.builder()
                    .user(user)
                    .provider(provider)
                    .oauthId(oauthId)
                    .build());
        }

        return new LinkConfirmResult(provider, buildUserResponse(user));
    }

    private String handleLoginCallback(String provider, String redirectPath, OAuthProviderClient.OAuthUserProfile profile) {
        User existingUser = socialAccountRepository.findByProviderAndOauthId(provider, profile.oauthId())
                .map(UserSocialAccount::getUser)
                .orElseGet(() -> userRepository.findByProviderAndOauthId(provider, profile.oauthId()).orElse(null));

        if (existingUser != null) {
            if (socialAccountRepository.findByUserIdAndProvider(existingUser.getId(), provider).isEmpty()) {
                socialAccountRepository.save(UserSocialAccount.builder()
                        .user(existingUser)
                        .provider(provider)
                        .oauthId(profile.oauthId())
                        .build());
            }
            String exchangeCode = stateStore.createLoginExchange(
                    new OAuthStateStore.LoginExchangePayload(existingUser.getId(), sanitizeRedirectPath(redirectPath))
            );
            return UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + "/auth/callback")
                    .queryParam("code", exchangeCode)
                    .build()
                    .encode()
                    .toUriString();
        }

        String normalizedEmail = profile.email() != null ? profile.email().trim().toLowerCase() : null;
        if (normalizedEmail != null && !normalizedEmail.isBlank()) {
            User existingByEmail = userRepository.findByEmail(normalizedEmail).orElse(null);
            if (existingByEmail != null) {
                // 보안상 이메일 일치만으로 자동 연결하지 않고 기존 계정 로그인 후 수동 연결로 유도
                return UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + "/login")
                        .queryParam("oauthError", "EMAIL_EXISTS")
                        .queryParam("email", normalizedEmail)
                        .build()
                        .encode()
                        .toUriString();
            }
        }

        String ticket = stateStore.createPendingSignup(new OAuthStateStore.PendingSocialSignupPayload(
                provider,
                profile.oauthId(),
                normalizedEmail,
                profile.emailVerified(),
                sanitizeSuggestedNickname(profile.nickname()),
                profile.profileImage(),
                sanitizeRedirectPath(redirectPath)
        ));

        return UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + "/signup/social")
                .queryParam("ticket", ticket)
                .build()
                .encode()
                .toUriString();
    }

    private UserResponse buildUserResponse(User user) {
        List<String> linked = socialAccountRepository.findByUserId(user.getId())
                .stream()
                .map(UserSocialAccount::getProvider)
                .collect(Collectors.toList());
        return UserResponse.from(user, linked);
    }

    private String buildFrontendRedirect(String path, String paramKey, String paramValue) {
        return UriComponentsBuilder.fromUriString(properties.getFrontendUrl() + path)
                .queryParam(paramKey, paramValue)
                .build()
                .encode()
                .toUriString();
    }

    private static String normalizeProvider(String provider) {
        if (provider == null || provider.isBlank()) {
            throw new IllegalArgumentException("소셜 로그인 제공자가 필요합니다.");
        }
        String upper = provider.trim().toUpperCase();
        if (!upper.equals("GOOGLE") && !upper.equals("KAKAO") && !upper.equals("NAVER")) {
            throw new IllegalArgumentException("지원하지 않는 소셜 로그인입니다: " + provider);
        }
        return upper;
    }

    private static String providerDisplayName(String upperProvider) {
        return switch (upperProvider) {
            case "GOOGLE" -> "구글";
            case "KAKAO" -> "카카오";
            case "NAVER" -> "네이버";
            default -> upperProvider;
        };
    }

    private static String sanitizeRedirectPath(String redirectPath) {
        if (redirectPath == null || redirectPath.isBlank()) return "/";
        String trimmed = redirectPath.trim();
        if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/";
        return trimmed;
    }

    private static String sanitizeSuggestedNickname(String raw) {
        if (raw == null || raw.isBlank()) return "";
        String cleaned = raw.replaceAll("[^a-zA-Z0-9가-힣_\\-\\s]", "").trim();
        if (cleaned.length() > 16) {
            cleaned = cleaned.substring(0, 16).trim();
        }
        return cleaned;
    }
}
