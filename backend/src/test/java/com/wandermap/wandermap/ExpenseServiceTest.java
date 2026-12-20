package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.expense.CreateExpenseRequest;
import com.wandermap.wandermap.domain.expense.ExpenseService;
import com.wandermap.wandermap.domain.expense.TripExpenseSummaryResponse;
import com.wandermap.wandermap.domain.expense.UpdateExpenseRequest;
import com.wandermap.wandermap.domain.itinerary.AddPlaceRequest;
import com.wandermap.wandermap.domain.itinerary.ItineraryService;
import com.wandermap.wandermap.domain.itinerary.TripItineraryResponse;
import com.wandermap.wandermap.domain.trip.Trip;
import com.wandermap.wandermap.domain.trip.TripMember;
import com.wandermap.wandermap.domain.trip.TripMemberRepository;
import com.wandermap.wandermap.domain.trip.TripRepository;
import com.wandermap.wandermap.domain.trip.TripRole;
import com.wandermap.wandermap.global.exception.NotFoundException;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class ExpenseServiceTest {

    @Autowired private UserRepository userRepository;
    @Autowired private TripRepository tripRepository;
    @Autowired private TripMemberRepository tripMemberRepository;
    @Autowired private ItineraryService itineraryService;
    @Autowired private ExpenseService expenseService;

    private User owner;
    private User member;
    private User outsider;
    private Trip tripA;
    private Trip tripB;
    private Long placeInTripA;
    private Long placeInTripB;

    @BeforeEach
    void setUp() {
        owner = userRepository.save(User.builder()
                .email("exp-owner@wandermap.test")
                .nickname("민준")
                .provider("LOCAL")
                .emailVerified(true)
                .build());
        member = userRepository.save(User.builder()
                .email("exp-member@wandermap.test")
                .nickname("서연")
                .provider("LOCAL")
                .emailVerified(true)
                .build());
        outsider = userRepository.save(User.builder()
                .email("exp-outsider@wandermap.test")
                .nickname("외부인")
                .provider("LOCAL")
                .emailVerified(true)
                .build());

        tripA = tripRepository.save(Trip.builder()
                .title("오사카 여행")
                .destination("오사카")
                .startDate(LocalDate.of(2026, 10, 1))
                .endDate(LocalDate.of(2026, 10, 3))
                .createdBy(owner)
                .build());
        tripMemberRepository.save(TripMember.builder().trip(tripA).user(owner).role(TripRole.OWNER).build());
        tripMemberRepository.save(TripMember.builder().trip(tripA).user(member).role(TripRole.MEMBER).build());

        tripB = tripRepository.save(Trip.builder()
                .title("도쿄 여행")
                .destination("도쿄")
                .startDate(LocalDate.of(2026, 11, 1))
                .endDate(LocalDate.of(2026, 11, 2))
                .createdBy(outsider)
                .build());
        tripMemberRepository.save(TripMember.builder().trip(tripB).user(outsider).role(TripRole.OWNER).build());

        AddPlaceRequest reqA = new AddPlaceRequest();
        reqA.setDayNumber(1);
        reqA.setName("이치란 라멘");
        reqA.setCategory("맛집");
        reqA.setAddress("도톤보리");
        reqA.setExpectedVisitTime("12:00");
        reqA.setUserId(owner.getId());
        TripItineraryResponse itinA = itineraryService.addPlace(tripA.getId(), reqA);
        placeInTripA = itinA.getDays().get(0).getPlaces().get(0).getId();

        AddPlaceRequest reqB = new AddPlaceRequest();
        reqB.setDayNumber(1);
        reqB.setName("시부야 스카이");
        reqB.setCategory("명소");
        reqB.setAddress("시부야");
        reqB.setExpectedVisitTime("18:00");
        reqB.setUserId(outsider.getId());
        TripItineraryResponse itinB = itineraryService.addPlace(tripB.getId(), reqB);
        placeInTripB = itinB.getDays().get(0).getPlaces().get(0).getId();
    }

    @Test
    void createLinkedDuplicateAndDirectExpensesAndDefaultParticipants() {
        // 1. 장소 연결 지출 (메모 없음 -> 장소명 스냅샷, 분담 멤버 미전달 -> 현재 전원)
        CreateExpenseRequest first = new CreateExpenseRequest();
        first.setDayNumber(1);
        first.setItineraryPlaceId(placeInTripA);
        first.setAmount(22000L);
        first.setCurrency("KRW");
        first.setPayerType("MEMBER");
        first.setPayerUserId(owner.getId());
        expenseService.addExpense(tripA.getId(), first, owner.getId());

        // 2. 같은 장소에 중복 연결 + 메모 포함
        CreateExpenseRequest second = new CreateExpenseRequest();
        second.setDayNumber(1);
        second.setItineraryPlaceId(placeInTripA);
        second.setTitle("추가 면사리");
        second.setAmount(4000L);
        second.setCurrency("KRW");
        second.setPayerType("MEMBER");
        second.setPayerUserId(member.getId());
        expenseService.addExpense(tripA.getId(), second, member.getId());

        // 3. 직접 입력 (장소 연결 없음)
        CreateExpenseRequest direct = new CreateExpenseRequest();
        direct.setDayNumber(1);
        direct.setTitle("편의점 간식");
        direct.setAmount(6500L);
        direct.setCurrency("KRW");
        direct.setPayerType("UNSPECIFIED");
        TripExpenseSummaryResponse summary = expenseService.addExpense(tripA.getId(), direct, owner.getId());

        List<TripExpenseSummaryResponse.ExpenseItem> day1Items = summary.getDays().get(0).getItems();
        assertThat(day1Items).hasSize(3);
        assertThat(day1Items.get(0).getTitle()).isEqualTo("이치란 라멘");
        assertThat(day1Items.get(0).getItineraryPlaceId()).isEqualTo(placeInTripA);
        assertThat(day1Items.get(0).getPlaceVisitOrder()).isEqualTo(1);
        assertThat(day1Items.get(0).getParticipantUserIds())
                .containsExactlyInAnyOrder(owner.getId(), member.getId());

        assertThat(day1Items.get(1).getTitle()).isEqualTo("이치란 라멘 · 추가 면사리");
        assertThat(day1Items.get(1).getItineraryPlaceId()).isEqualTo(placeInTripA);

        assertThat(day1Items.get(2).getTitle()).isEqualTo("편의점 간식");
        assertThat(day1Items.get(2).getItineraryPlaceId()).isNull();
        assertThat(day1Items.get(2).getPlaceVisitOrder()).isNull();
    }

    @Test
    void rejectsPlaceFromOtherTripWith404AndNonMemberParticipantWith400() {
        CreateExpenseRequest foreignPlaceReq = new CreateExpenseRequest();
        foreignPlaceReq.setDayNumber(1);
        foreignPlaceReq.setItineraryPlaceId(placeInTripB);
        foreignPlaceReq.setAmount(10000L);

        assertThatThrownBy(() -> expenseService.addExpense(tripA.getId(), foreignPlaceReq, owner.getId()))
                .isInstanceOf(NotFoundException.class);

        CreateExpenseRequest nonMemberParticipantReq = new CreateExpenseRequest();
        nonMemberParticipantReq.setDayNumber(1);
        nonMemberParticipantReq.setTitle("저녁 식사");
        nonMemberParticipantReq.setAmount(30000L);
        nonMemberParticipantReq.setParticipantUserIds(List.of(owner.getId(), outsider.getId()));

        assertThatThrownBy(() -> expenseService.addExpense(tripA.getId(), nonMemberParticipantReq, owner.getId()))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void deletingLinkedPlacePreservesExpenseAndClearsItineraryPlaceId() {
        CreateExpenseRequest req = new CreateExpenseRequest();
        req.setDayNumber(1);
        req.setItineraryPlaceId(placeInTripA);
        req.setTitle("라멘 2그릇");
        req.setAmount(26000L);
        req.setPayerType("MEMBER");
        req.setPayerUserId(owner.getId());
        expenseService.addExpense(tripA.getId(), req, owner.getId());

        itineraryService.deletePlace(tripA.getId(), placeInTripA, owner.getId());

        TripExpenseSummaryResponse afterDelete = expenseService.getTripExpenses(tripA.getId(), owner.getId());
        List<TripExpenseSummaryResponse.ExpenseItem> items = afterDelete.getDays().get(0).getItems();
        assertThat(items).hasSize(1);
        assertThat(items.get(0).getTitle()).isEqualTo("이치란 라멘 · 라멘 2그릇");
        assertThat(items.get(0).getItineraryPlaceId()).isNull();
        assertThat(items.get(0).getPlaceVisitOrder()).isNull();
    }

    @Test
    void patchExpenseUpdatesPayerAndParticipants() {
        CreateExpenseRequest req = new CreateExpenseRequest();
        req.setDayNumber(1);
        req.setTitle("택시비");
        req.setAmount(15000L);
        req.setPayerType("UNSPECIFIED");
        TripExpenseSummaryResponse created = expenseService.addExpense(tripA.getId(), req, owner.getId());
        Long expenseId = created.getDays().get(0).getItems().get(0).getId();

        UpdateExpenseRequest patch = new UpdateExpenseRequest();
        patch.setPayerType("MEMBER");
        patch.setPayerUserId(member.getId());
        patch.setParticipantUserIds(List.of(member.getId()));
        TripExpenseSummaryResponse updated = expenseService.updateExpense(tripA.getId(), expenseId, patch, owner.getId());

        TripExpenseSummaryResponse.ExpenseItem item = updated.getDays().get(0).getItems().get(0);
        assertThat(item.getPayerType()).isEqualTo("MEMBER");
        assertThat(item.getPayerUserId()).isEqualTo(member.getId());
        assertThat(item.getParticipantUserIds()).containsExactly(member.getId());
    }

    @Test
    void payerMustBeCurrentTripMemberWithUniformErrorMessage() {
        CreateExpenseRequest outsiderReq = new CreateExpenseRequest();
        outsiderReq.setDayNumber(1);
        outsiderReq.setTitle("비멤버 결제");
        outsiderReq.setAmount(10000L);
        outsiderReq.setPayerType("MEMBER");
        outsiderReq.setPayerUserId(outsider.getId());

        assertThatThrownBy(() -> expenseService.addExpense(tripA.getId(), outsiderReq, owner.getId()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("해당 여행의 멤버만 결제자로 지정할 수 있습니다.");

        CreateExpenseRequest unknownReq = new CreateExpenseRequest();
        unknownReq.setDayNumber(1);
        unknownReq.setTitle("존재하지 않는 유저 결제");
        unknownReq.setAmount(10000L);
        unknownReq.setPayerType("MEMBER");
        unknownReq.setPayerUserId(99999999L);

        assertThatThrownBy(() -> expenseService.addExpense(tripA.getId(), unknownReq, owner.getId()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("해당 여행의 멤버만 결제자로 지정할 수 있습니다.");
    }

    @Test
    void updatingAmountPreservesFormerMemberPayer() {
        CreateExpenseRequest req = new CreateExpenseRequest();
        req.setDayNumber(1);
        req.setTitle("회식");
        req.setAmount(30000L);
        req.setPayerType("MEMBER");
        req.setPayerUserId(member.getId());
        TripExpenseSummaryResponse created = expenseService.addExpense(tripA.getId(), req, owner.getId());
        Long expenseId = created.getDays().get(0).getItems().get(0).getId();

        // 멤버가 방을 나간 뒤에도 결제자 필드 없이 금액만 수정하면 기존 결제자가 유지되어야 한다
        tripMemberRepository.findByTripIdAndUserId(tripA.getId(), member.getId())
                .ifPresent(tripMemberRepository::delete);
        tripMemberRepository.flush();

        UpdateExpenseRequest patch = new UpdateExpenseRequest();
        patch.setAmount(35000L);
        TripExpenseSummaryResponse updated = expenseService.updateExpense(tripA.getId(), expenseId, patch, owner.getId());

        TripExpenseSummaryResponse.ExpenseItem item = updated.getDays().get(0).getItems().get(0);
        assertThat(item.getAmount()).isEqualTo(35000L);
        assertThat(item.getPayerType()).isEqualTo("MEMBER");
        assertThat(item.getPayerUserId()).isEqualTo(member.getId());
        assertThat(item.getPayerLabel()).isEqualTo("서연");
    }

    @Test
    void linkedPlaceOverridesExpenseDayNumber() {
        AddPlaceRequest addDay3 = new AddPlaceRequest();
        addDay3.setDayNumber(3);
        addDay3.setName("우메다 스카이");
        addDay3.setCategory("명소");
        addDay3.setAddress("오사카");
        addDay3.setUserId(owner.getId());
        TripItineraryResponse itinerary = itineraryService.addPlace(tripA.getId(), addDay3);
        Long day3PlaceId = itinerary.getDays().get(2).getPlaces().get(0).getId();

        CreateExpenseRequest req = new CreateExpenseRequest();
        req.setDayNumber(1); // 요청은 Day 1이지만 Day 3 장소를 연결
        req.setItineraryPlaceId(day3PlaceId);
        req.setAmount(18000L);
        req.setPayerType("MEMBER");
        req.setPayerUserId(owner.getId());

        TripExpenseSummaryResponse res = expenseService.addExpense(tripA.getId(), req, owner.getId());
        assertThat(res.getDays().get(0).getItems()).isEmpty();
        assertThat(res.getDays().get(2).getDayNumber()).isEqualTo(3);
        assertThat(res.getDays().get(2).getItems()).hasSize(1);
        assertThat(res.getDays().get(2).getItems().get(0).getDayNumber()).isEqualTo(3);
    }

    @Test
    void defaultsMissingOrUnspecifiedPayerTypeToShared() {
        CreateExpenseRequest omitted = new CreateExpenseRequest();
        omitted.setDayNumber(1);
        omitted.setTitle("공용 생수");
        omitted.setAmount(3000L);
        omitted.setCurrency("KRW");
        expenseService.addExpense(tripA.getId(), omitted, owner.getId());

        CreateExpenseRequest legacyUnspecified = new CreateExpenseRequest();
        legacyUnspecified.setDayNumber(1);
        legacyUnspecified.setTitle("공용 간식");
        legacyUnspecified.setAmount(5000L);
        legacyUnspecified.setCurrency("KRW");
        legacyUnspecified.setPayerType("UNSPECIFIED");
        TripExpenseSummaryResponse res = expenseService.addExpense(tripA.getId(), legacyUnspecified, owner.getId());

        List<TripExpenseSummaryResponse.ExpenseItem> items = res.getDays().get(0).getItems();
        assertThat(items).hasSize(2);
        assertThat(items.get(0).getPayerType()).isEqualTo("SHARED");
        assertThat(items.get(1).getPayerType()).isEqualTo("SHARED");
        assertThat(res.getDays().get(0).getSharedAmount()).isEqualTo(8000L);
    }
}
