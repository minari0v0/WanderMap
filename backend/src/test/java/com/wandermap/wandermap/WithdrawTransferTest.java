package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.AuthService;
import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.expense.CreateExpenseRequest;
import com.wandermap.wandermap.domain.expense.ExpenseService;
import com.wandermap.wandermap.domain.expense.TripExpenseRepository;
import com.wandermap.wandermap.domain.trip.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class WithdrawTransferTest {

    @Autowired
    private AuthService authService;

    @Autowired
    private TripService tripService;

    @Autowired
    private ExpenseService expenseService;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TripRepository tripRepository;

    @Autowired
    private TripMemberRepository tripMemberRepository;

    @Autowired
    private TripExpenseRepository tripExpenseRepository;

    @Test
    void hostWithdrawTransfersOwnershipAndPreservesCollaborativeData() {
        User userA = userRepository.save(User.builder()
                .email("withdraw-a@test.com")
                .password("encoded")
                .nickname("방장A")
                .emailVerified(true)
                .build());
        User userB = userRepository.save(User.builder()
                .email("withdraw-b@test.com")
                .password("encoded")
                .nickname("멤버B")
                .emailVerified(true)
                .build());
        User userC = userRepository.save(User.builder()
                .email("withdraw-c@test.com")
                .password("encoded")
                .nickname("멤버C")
                .emailVerified(true)
                .build());

        TripCreateRequest createReq = new TripCreateRequest();
        createReq.setTitle("공동 여행 Z");
        createReq.setDestination("오사카");
        createReq.setStartDate(LocalDate.of(2026, 12, 1));
        createReq.setEndDate(LocalDate.of(2026, 12, 3));
        createReq.setUserId(userA.getId());
        TripResponse tripRes = tripService.createTrip(createReq);

        tripService.joinTrip(tripRes.getInviteCode(), userB.getId());
        tripService.joinTrip(tripRes.getInviteCode(), userC.getId());

        // C를 결제자로 지정한 지출과 A의 공통 지출 등록
        CreateExpenseRequest expC = new CreateExpenseRequest();
        expC.setDayNumber(1);
        expC.setTitle("C가 결제한 라멘");
        expC.setAmount(12000L);
        expC.setCurrency("KRW");
        expC.setPayerType("MEMBER");
        expC.setPayerUserId(userC.getId());
        expenseService.addExpense(tripRes.getId(), expC, userC.getId());

        CreateExpenseRequest expA = new CreateExpenseRequest();
        expA.setDayNumber(1);
        expA.setTitle("A가 기록한 교통비");
        expA.setAmount(5000L);
        expA.setCurrency("KRW");
        expenseService.addExpense(tripRes.getId(), expA, userA.getId());

        // 1. 멤버 C 탈퇴 → 여행 Z와 C의 지출은 유지되고 결제자 표기는 '탈퇴한 계정'으로 변경
        authService.withdraw(userC.getId());
        assertThat(tripRepository.findById(tripRes.getId())).isPresent();
        assertThat(tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripRes.getId())).hasSize(2);
        var summaryAfterC = expenseService.getTripExpenses(tripRes.getId(), userB.getId());
        var cExpenseItem = summaryAfterC.getDays().get(0).getItems().stream()
                .filter(item -> "C가 결제한 라멘".equals(item.getTitle()))
                .findFirst()
                .orElseThrow();
        assertThat(cExpenseItem.getPayerUserId()).isNull();
        assertThat(cExpenseItem.getPayerLabel()).isEqualTo("탈퇴한 계정");

        // 2. 방장 A 탈퇴 → B가 방장으로 승격, 여행 Z 및 A·C의 지출 모두 유지
        authService.withdraw(userA.getId());
        Trip survivedTrip = tripRepository.findById(tripRes.getId()).orElseThrow();
        assertThat(survivedTrip.getCreatedBy().getId()).isEqualTo(userB.getId());
        TripMember memberB = tripMemberRepository.findByTripIdAndUserId(tripRes.getId(), userB.getId()).orElseThrow();
        assertThat(memberB.getRole()).isEqualTo(TripRole.OWNER);
        assertThat(tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripRes.getId())).hasSize(2);

        // 3. 혼자 남은 B까지 탈퇴 → 여행 Z 및 하위 데이터 완전 삭제
        authService.withdraw(userB.getId());
        assertThat(tripRepository.findById(tripRes.getId())).isEmpty();
        assertThat(tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripRes.getId())).isEmpty();
    }
}
