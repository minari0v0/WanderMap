package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.expense.CreateExpenseRequest;
import com.wandermap.wandermap.domain.expense.ExpenseService;
import com.wandermap.wandermap.domain.expense.TripExpense;
import com.wandermap.wandermap.domain.expense.TripExpenseRepository;
import com.wandermap.wandermap.domain.expense.TripSettlementResponse;
import com.wandermap.wandermap.domain.trip.Trip;
import com.wandermap.wandermap.domain.trip.TripMember;
import com.wandermap.wandermap.domain.trip.TripMemberRepository;
import com.wandermap.wandermap.domain.trip.TripRepository;
import com.wandermap.wandermap.domain.trip.TripRole;
import com.wandermap.wandermap.global.exception.ForbiddenException;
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
class SettlementServiceTest {

    @Autowired private UserRepository userRepository;
    @Autowired private TripRepository tripRepository;
    @Autowired private TripMemberRepository tripMemberRepository;
    @Autowired private TripExpenseRepository tripExpenseRepository;
    @Autowired private ExpenseService expenseService;

    private User userA;
    private User userB;
    private User userC;
    private User outsider;
    private Trip trip;

    @BeforeEach
    void setUp() {
        userA = userRepository.save(User.builder().email("s-a@test.io").nickname("민준").provider("LOCAL").emailVerified(true).build());
        userB = userRepository.save(User.builder().email("s-b@test.io").nickname("서연").provider("LOCAL").emailVerified(true).build());
        userC = userRepository.save(User.builder().email("s-c@test.io").nickname("지우").provider("LOCAL").emailVerified(true).build());
        outsider = userRepository.save(User.builder().email("s-out@test.io").nickname("외부인").provider("LOCAL").emailVerified(true).build());

        trip = tripRepository.save(Trip.builder()
                .title("오사카 정산 테스트")
                .destination("오사카")
                .startDate(LocalDate.of(2026, 10, 1))
                .endDate(LocalDate.of(2026, 10, 3))
                .createdBy(userA)
                .build());

        tripMemberRepository.save(TripMember.builder().trip(trip).user(userA).role(TripRole.OWNER).build());
        tripMemberRepository.save(TripMember.builder().trip(trip).user(userB).role(TripRole.MEMBER).build());
        tripMemberRepository.save(TripMember.builder().trip(trip).user(userC).role(TripRole.MEMBER).build());
    }

    @Test
    void exactEqualSplitProducesZeroNetSumAndExpectedTransfers() {
        addMemberExpense("숙소", 90000L, "KRW", userA.getId(), null);

        TripSettlementResponse res = expenseService.getTripSettlement(trip.getId(), userA.getId());
        assertThat(res.getByCurrency()).hasSize(1);
        TripSettlementResponse.CurrencySettlement krw = res.getByCurrency().get(0);

        assertNetSumIsZero(krw);
        assertThat(krw.getTransfers()).hasSize(2);
        assertThat(krw.getTransfers()).allSatisfy(t -> {
            assertThat(t.getToUserId()).isEqualTo(userA.getId());
            assertThat(t.getAmount()).isEqualTo(30000L);
        });
    }

    @Test
    void remainderSplitDistributesExtraUnitsFromFrontAndKeepsNetSumZero() {
        addMemberExpense("카페", 10000L, "KRW", userA.getId(), List.of(userA.getId(), userB.getId(), userC.getId()));

        TripSettlementResponse res = expenseService.getTripSettlement(trip.getId(), userA.getId());
        TripSettlementResponse.CurrencySettlement krw = res.getByCurrency().get(0);

        assertNetSumIsZero(krw);
        long owedA = findBalance(krw, userA.getId()).getOwed();
        long owedB = findBalance(krw, userB.getId()).getOwed();
        long owedC = findBalance(krw, userC.getId()).getOwed();
        assertThat(owedA).isEqualTo(3334L);
        assertThat(owedB).isEqualTo(3333L);
        assertThat(owedC).isEqualTo(3333L);
        assertThat(owedA + owedB + owedC).isEqualTo(10000L);
    }

    @Test
    void partialParticipantExclusionOnlyChargesIncludedMembers() {
        // 지우(userC)는 불참 → 민준·서연만 50:50 분담
        addMemberExpense("이자카야", 40000L, "KRW", userA.getId(), List.of(userA.getId(), userB.getId()));

        TripSettlementResponse res = expenseService.getTripSettlement(trip.getId(), userA.getId());
        TripSettlementResponse.CurrencySettlement krw = res.getByCurrency().get(0);

        assertNetSumIsZero(krw);
        assertThat(findBalance(krw, userC.getId()).getOwed()).isZero();
        assertThat(findBalance(krw, userC.getId()).getNet()).isZero();
        assertThat(krw.getTransfers()).hasSize(1);
        assertThat(krw.getTransfers().get(0).getFromUserId()).isEqualTo(userB.getId());
        assertThat(krw.getTransfers().get(0).getToUserId()).isEqualTo(userA.getId());
        assertThat(krw.getTransfers().get(0).getAmount()).isEqualTo(20000L);
    }

    @Test
    void mixedCurrenciesAndSharedAndUnspecifiedHandledSeparately() {
        addMemberExpense("항공", 300000L, "KRW", userA.getId(), null);
        addMemberExpense("라멘", 3000L, "JPY", userB.getId(), null);

        CreateExpenseRequest sharedReq = new CreateExpenseRequest();
        sharedReq.setDayNumber(1);
        sharedReq.setTitle("공금 교통카드");
        sharedReq.setAmount(30000L);
        sharedReq.setCurrency("KRW");
        sharedReq.setPayerType("SHARED");
        expenseService.addExpense(trip.getId(), sharedReq, userA.getId());

        CreateExpenseRequest unspecReq = new CreateExpenseRequest();
        unspecReq.setDayNumber(1);
        unspecReq.setTitle("미지정 간식");
        unspecReq.setAmount(5000L);
        unspecReq.setCurrency("KRW");
        unspecReq.setPayerType("UNSPECIFIED");
        expenseService.addExpense(trip.getId(), unspecReq, userA.getId());

        TripSettlementResponse res = expenseService.getTripSettlement(trip.getId(), userA.getId());
        assertThat(res.getByCurrency()).hasSize(2);
        assertThat(res.getByCurrency()).allSatisfy(this::assertNetSumIsZero);
        assertThat(res.getSharedTotals()).containsEntry("KRW", 30000L);
        assertThat(res.getSharedPerPerson()).containsEntry("KRW", 10000L);
        assertThat(res.getUnspecifiedCount()).isEqualTo(1);
    }

    @Test
    void withdrawnOrFormerPayerPreservesPayerNameAndNetSumZero() {
        // 탈퇴한 사용자(payerUser = null, payerName = "떠난친구")가 결제한 지출
        tripExpenseRepository.saveAndFlush(TripExpense.builder()
                .trip(trip)
                .dayNumber(1)
                .title("렌터카 예약금")
                .amount(60000L)
                .currency("KRW")
                .payerType("MEMBER")
                .payerUser(null)
                .payerName("떠난친구")
                .participantUserIds(List.of(userA.getId(), userB.getId(), userC.getId()))
                .createdBy(userA)
                .build());

        TripSettlementResponse res = expenseService.getTripSettlement(trip.getId(), userA.getId());
        TripSettlementResponse.CurrencySettlement krw = res.getByCurrency().get(0);

        assertNetSumIsZero(krw);
        assertThat(krw.getMembers()).anyMatch(m -> "떠난친구".equals(m.getName()) && m.getPaid() == 60000L);
        assertThat(krw.getTransfers()).hasSize(3);
        assertThat(krw.getTransfers()).allSatisfy(t -> assertThat(t.getToName()).isEqualTo("떠난친구"));
    }

    @Test
    void nonMemberCannotAccessSettlement() {
        assertThatThrownBy(() -> expenseService.getTripSettlement(trip.getId(), outsider.getId()))
                .isInstanceOf(ForbiddenException.class);
    }

    private void addMemberExpense(String title, long amount, String currency, Long payerUserId, List<Long> participants) {
        CreateExpenseRequest req = new CreateExpenseRequest();
        req.setDayNumber(1);
        req.setTitle(title);
        req.setAmount(amount);
        req.setCurrency(currency);
        req.setPayerType("MEMBER");
        req.setPayerUserId(payerUserId);
        req.setParticipantUserIds(participants);
        expenseService.addExpense(trip.getId(), req, userA.getId());
    }

    private void assertNetSumIsZero(TripSettlementResponse.CurrencySettlement cs) {
        long netSum = cs.getMembers().stream().mapToLong(TripSettlementResponse.MemberBalance::getNet).sum();
        assertThat(netSum).isZero();
    }

    private TripSettlementResponse.MemberBalance findBalance(TripSettlementResponse.CurrencySettlement cs, Long userId) {
        return cs.getMembers().stream()
                .filter(m -> userId.equals(m.getUserId()))
                .findFirst()
                .orElseThrow();
    }
}
