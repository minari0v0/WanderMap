package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.AuthService;
import com.wandermap.wandermap.domain.auth.PasswordResetTokenStore;
import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.auth.oauth.OAuthStateStore;
import com.wandermap.wandermap.domain.itinerary.ItineraryDay;
import com.wandermap.wandermap.domain.itinerary.ItineraryDayRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlace;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlaceRepository;
import com.wandermap.wandermap.domain.itinerary.Place;
import com.wandermap.wandermap.domain.itinerary.PlaceRepository;
import com.wandermap.wandermap.domain.trip.Trip;
import com.wandermap.wandermap.domain.trip.TripMember;
import com.wandermap.wandermap.domain.trip.TripMemberRepository;
import com.wandermap.wandermap.domain.trip.TripRepository;
import com.wandermap.wandermap.domain.trip.TripRole;
import com.wandermap.wandermap.global.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class SecurityRegressionTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private UserRepository userRepository;
    @Autowired private TripRepository tripRepository;
    @Autowired private TripMemberRepository tripMemberRepository;
    @Autowired private ItineraryDayRepository itineraryDayRepository;
    @Autowired private PlaceRepository placeRepository;
    @Autowired private ItineraryPlaceRepository itineraryPlaceRepository;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    @Autowired private OAuthStateStore oauthStateStore;
    @Autowired private PasswordResetTokenStore passwordResetTokenStore;
    @Autowired private AuthService authService;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private com.wandermap.wandermap.domain.auth.UserSocialAccountRepository userSocialAccountRepository;

    private User ownerUser;
    private User outsiderUser;
    private Trip ownerTrip;
    private Trip outsiderTrip;
    private ItineraryPlace ownerTripPlace;
    private ItineraryPlace outsiderTripPlace;
    private String ownerToken;
    private String outsiderToken;

    @BeforeEach
    void setUp() {
        ownerUser = userRepository.save(User.builder()
                .email("owner@example.com")
                .password(passwordEncoder.encode("Password123!"))
                .nickname("방장유저")
                .emailVerified(true)
                .build());

        outsiderUser = userRepository.save(User.builder()
                .email("outsider@example.com")
                .password(passwordEncoder.encode("Password123!"))
                .nickname("외부유저")
                .emailVerified(true)
                .build());

        ownerTrip = tripRepository.save(Trip.builder()
                .title("도쿄 여행")
                .destination("도쿄")
                .startDate(LocalDate.of(2026, 5, 1))
                .endDate(LocalDate.of(2026, 5, 3))
                .createdBy(ownerUser)
                .build());
        tripMemberRepository.save(TripMember.builder()
                .trip(ownerTrip)
                .user(ownerUser)
                .role(TripRole.OWNER)
                .build());

        outsiderTrip = tripRepository.save(Trip.builder()
                .title("오사카 여행")
                .destination("오사카")
                .startDate(LocalDate.of(2026, 6, 1))
                .endDate(LocalDate.of(2026, 6, 3))
                .createdBy(outsiderUser)
                .build());
        tripMemberRepository.save(TripMember.builder()
                .trip(outsiderTrip)
                .user(outsiderUser)
                .role(TripRole.OWNER)
                .build());

        ItineraryDay ownerDay = itineraryDayRepository.save(ItineraryDay.builder()
                .trip(ownerTrip)
                .dayNumber(1)
                .date(LocalDate.of(2026, 5, 1))
                .memo("")
                .build());
        Place place1 = placeRepository.save(Place.builder()
                .name("시부야 스카이")
                .category("관광")
                .address("도쿄 시부야")
                .build());
        ownerTripPlace = itineraryPlaceRepository.save(ItineraryPlace.builder()
                .day(ownerDay)
                .place(place1)
                .visitOrder(1)
                .status("VOTING")
                .build());

        ItineraryDay outsiderDay = itineraryDayRepository.save(ItineraryDay.builder()
                .trip(outsiderTrip)
                .dayNumber(1)
                .date(LocalDate.of(2026, 6, 1))
                .memo("")
                .build());
        Place place2 = placeRepository.save(Place.builder()
                .name("도톤보리")
                .category("관광")
                .address("오사카 난바")
                .build());
        outsiderTripPlace = itineraryPlaceRepository.save(ItineraryPlace.builder()
                .day(outsiderDay)
                .place(place2)
                .visitOrder(1)
                .status("VOTING")
                .build());

        ownerToken = jwtTokenProvider.generateAccessToken(ownerUser.getId(), ownerUser.getEmail());
        outsiderToken = jwtTokenProvider.generateAccessToken(outsiderUser.getId(), outsiderUser.getEmail());
    }

    @Test
    void unauthenticatedGetTripReturns401() throws Exception {
        mockMvc.perform(get("/api/trips/{id}", ownerTrip.getId()))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void nonMemberCannotReadItineraryOrDeletePlaceOrAddExpense() throws Exception {
        mockMvc.perform(get("/api/trips/{id}/itinerary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + outsiderToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(delete("/api/trips/{tripId}/itinerary/places/{placeId}",
                        ownerTrip.getId(), ownerTripPlace.getId())
                        .header("Authorization", "Bearer " + outsiderToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/trips/{tripId}/expenses", ownerTrip.getId())
                        .header("Authorization", "Bearer " + outsiderToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"dayNumber\":1,\"title\":\"라멘\",\"amount\":15000,\"currency\":\"KRW\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void deletingPlaceBelongingToAnotherTripReturns404() throws Exception {
        mockMvc.perform(delete("/api/trips/{tripId}/itinerary/places/{placeId}",
                        ownerTrip.getId(), outsiderTripPlace.getId())
                        .header("Authorization", "Bearer " + ownerToken))
                .andExpect(status().isNotFound());
    }

    @Test
    void invitePreviewOmitsInviteCodeAndEmail() throws Exception {
        mockMvc.perform(get("/api/trips/invite/{code}", ownerTrip.getInviteCode()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title", is("도쿄 여행")))
                .andExpect(jsonPath("$.ownerNickname", is("방장유저")))
                .andExpect(jsonPath("$.inviteCode").doesNotExist())
                .andExpect(jsonPath("$.members").doesNotExist())
                .andExpect(jsonPath("$.email").doesNotExist());
    }

    @Test
    void sharedTripAllowsUnauthenticatedReadAndOmitsSensitiveFields() throws Exception {
        mockMvc.perform(get("/api/trips/shared/{code}", ownerTrip.getInviteCode()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.trip.title", is("도쿄 여행")))
                .andExpect(jsonPath("$.trip.ownerNickname", is("방장유저")))
                .andExpect(jsonPath("$.trip.members").doesNotExist())
                .andExpect(jsonPath("$.itinerary.days[0].places[0].name", is("시부야 스카이")))
                .andExpect(jsonPath("$.itinerary.days[0].places[0].memo").doesNotExist())
                .andExpect(jsonPath("$.itinerary.days[0].places[0].voters").doesNotExist())
                .andExpect(jsonPath("$.itinerary.days[0].places[0].photos").doesNotExist());
    }

    @Test
    void oauthCallbackWithoutNonceCookieRedirectsWithInvalidState() throws Exception {
        String state = oauthStateStore.createState(
                new OAuthStateStore.OAuthStatePayload("GOOGLE", "LOGIN", null, "/", "expected-nonce-123")
        );

        mockMvc.perform(get("/api/auth/oauth/google/callback")
                        .param("code", "dummy-auth-code")
                        .param("state", state))
                .andExpect(status().isFound())
                .andExpect(header().string("Location", containsString("oauthError=INVALID_STATE")));
    }

    @Test
    void passwordResetTokenCannotBeReusedAfterSingleUse() {
        String token = passwordResetTokenStore.issueToken(ownerUser.getId(), ownerUser.getEmail());

        authService.confirmPasswordReset(token, "NewPass1234", "NewPass1234");

        assertThrows(
                IllegalArgumentException.class,
                () -> authService.confirmPasswordReset(token, "AnotherPass1234", "AnotherPass1234")
        );
    }

    @Test
    void oauthLinkConfirmRejectsDifferentUserAndUnauthenticatedAndReuse() throws Exception {
        // 1. 다른 유저(outsider)가 owner의 linkCode로 확인 시도 → 403, 연결 안 됨
        String codeForOtherUser = oauthStateStore.createPendingLink(
                new OAuthStateStore.PendingLinkPayload(ownerUser.getId(), "GOOGLE", "g-oauth-999")
        );
        mockMvc.perform(post("/api/auth/oauth/link-confirm")
                        .header("Authorization", "Bearer " + outsiderToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + codeForOtherUser + "\"}"))
                .andExpect(status().isForbidden());
        org.junit.jupiter.api.Assertions.assertTrue(
                userSocialAccountRepository.findByProviderAndOauthId("GOOGLE", "g-oauth-999").isEmpty()
        );

        // 2. 비로그인 요청 → 401
        String codeForUnauth = oauthStateStore.createPendingLink(
                new OAuthStateStore.PendingLinkPayload(ownerUser.getId(), "KAKAO", "k-oauth-888")
        );
        mockMvc.perform(post("/api/auth/oauth/link-confirm")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + codeForUnauth + "\"}"))
                .andExpect(status().isUnauthorized());

        // 3. 본인(owner) 정상 확인 → 200 & DB 연결 완료, 같은 code 재사용 → 403
        String validCode = oauthStateStore.createPendingLink(
                new OAuthStateStore.PendingLinkPayload(ownerUser.getId(), "NAVER", "n-oauth-777")
        );
        mockMvc.perform(post("/api/auth/oauth/link-confirm")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + validCode + "\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.provider", is("NAVER")));
        org.junit.jupiter.api.Assertions.assertTrue(
                userSocialAccountRepository.findByProviderAndOauthId("NAVER", "n-oauth-777").isPresent()
        );

        mockMvc.perform(post("/api/auth/oauth/link-confirm")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"code\":\"" + validCode + "\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void tripDiaryIsMemberOnlyAndNeverLeakedToSharedGuestView() throws Exception {
        String body = "{\"diaryMemo\":\"## Day 1\\n우리만의 비밀 여행기\"}";

        // 비로그인 수정 차단 (401)
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isUnauthorized());

        // 비멤버 수정 차단 (403)
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + outsiderToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isForbidden());

        // 멤버 수정 성공 및 조회 확인
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.diaryMemo", is("## Day 1\n우리만의 비밀 여행기")))
                .andExpect(jsonPath("$.diaryUpdatedAt").isNotEmpty());

        // 게스트 공유 API에는 diaryMemo가 절대 노출되지 않음
        mockMvc.perform(get("/api/trips/shared/{inviteCode}", ownerTrip.getInviteCode()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.trip.diaryMemo").doesNotExist())
                .andExpect(jsonPath("$.trip.diaryUpdatedAt").doesNotExist());
    }

    @Test
    void tripDiaryOptimisticConflictForceOverwriteAndLengthLimit() throws Exception {
        // 1. 최초 저장 성공
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"diaryMemo\":\"첫 번째 저장\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.diaryMemo", is("첫 번째 저장")));

        // 2. 오래된 baseUpdatedAt으로 저장 시도 → 409 Conflict + 최신 서버 내용 반환
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"diaryMemo\":\"충돌 내용\",\"baseUpdatedAt\":\"2020-01-01T00:00:00\"}"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code", is("DIARY_CONFLICT")))
                .andExpect(jsonPath("$.diaryMemo", is("첫 번째 저장")))
                .andExpect(jsonPath("$.diaryUpdatedAt").isNotEmpty());

        // 3. force: true → 충돌 무시하고 덮어쓰기 성공
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"diaryMemo\":\"강제 덮어쓰기\",\"baseUpdatedAt\":\"2020-01-01T00:00:00\",\"force\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.diaryMemo", is("강제 덮어쓰기")));

        // 4. 50,000자 초과 → 400 Bad Request
        String tooLong = "a".repeat(50_001);
        mockMvc.perform(patch("/api/trips/{tripId}/diary", ownerTrip.getId())
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"diaryMemo\":\"" + tooLong + "\",\"force\":true}"))
                .andExpect(status().isBadRequest());
    }
}
