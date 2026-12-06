package com.wandermap.wandermap.domain.expense;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlace;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlaceRepository;
import com.wandermap.wandermap.domain.trip.Trip;
import com.wandermap.wandermap.domain.trip.TripAccessGuard;
import com.wandermap.wandermap.domain.trip.TripMember;
import com.wandermap.wandermap.domain.trip.TripMemberRepository;
import com.wandermap.wandermap.global.exception.NotFoundException;
import com.wandermap.wandermap.global.exception.UnauthorizedException;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class ExpenseService {

    private static final String PAYER_UNSPECIFIED = "UNSPECIFIED";
    private static final String PAYER_SHARED = "SHARED";
    private static final String PAYER_MEMBER = "MEMBER";
    private static final String DEFAULT_CURRENCY = "KRW";
    private static final Set<String> SUPPORTED_CURRENCIES = Set.of(
            "KRW", "JPY", "USD", "EUR", "TWD", "THB", "VND", "GBP", "CNY"
    );

    private final TripExpenseRepository tripExpenseRepository;
    private final TripAccessGuard tripAccessGuard;
    private final TripMemberRepository tripMemberRepository;
    private final ItineraryPlaceRepository itineraryPlaceRepository;
    private final UserRepository userRepository;

    public TripExpenseSummaryResponse getTripExpenses(Long tripId, Long userId) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        List<TripExpense> expenses = tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripId);
        return buildSummaryResponse(trip, expenses);
    }

    @Transactional
    public TripExpenseSummaryResponse addExpense(Long tripId, CreateExpenseRequest req, Long userId) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        User creator = requireAuthenticatedUser(userId);

        if (req == null) {
            throw new IllegalArgumentException("지출 정보를 입력해 주세요.");
        }
        if (req.getDayNumber() == null || req.getDayNumber() < 1) {
            throw new IllegalArgumentException("유효한 일차(Day)를 입력해 주세요.");
        }
        if (req.getAmount() == null || req.getAmount() <= 0) {
            throw new IllegalArgumentException("지출 금액은 1원 이상이어야 합니다.");
        }

        ItineraryPlace linkedPlace = null;
        if (req.getItineraryPlaceId() != null) {
            linkedPlace = requireTripPlace(tripId, req.getItineraryPlaceId());
        }

        String resolvedTitle = resolveExpenseTitle(linkedPlace, req.getTitle());
        String currency = normalizeCurrency(req.getCurrency());
        PayerInfo payer = resolvePayer(req.getPayerType(), req.getPayerUserId(), req.getPayerName());
        Set<Long> participants = resolveParticipants(trip, req.getParticipantUserIds(), true);

        TripExpense expense = TripExpense.builder()
                .trip(trip)
                .dayNumber(req.getDayNumber())
                .itineraryPlace(linkedPlace)
                .title(resolvedTitle)
                .amount(req.getAmount())
                .currency(currency)
                .payerType(payer.payerType)
                .payerUser(payer.payerUser)
                .payerName(payer.payerName)
                .participantUserIds(participants)
                .createdBy(creator)
                .build();

        tripExpenseRepository.saveAndFlush(expense);
        return buildSummaryResponse(trip, tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripId));
    }

    @Transactional
    public TripExpenseSummaryResponse updateExpense(
            Long tripId,
            Long expenseId,
            UpdateExpenseRequest req,
            Long userId
    ) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        if (req == null) {
            throw new IllegalArgumentException("수정할 지출 정보를 입력해 주세요.");
        }

        TripExpense expense = tripExpenseRepository.findById(expenseId)
                .orElseThrow(() -> new NotFoundException("존재하지 않는 지출 내역입니다. ID: " + expenseId));

        if (expense.getTrip() == null || !tripId.equals(expense.getTrip().getId())) {
            throw new NotFoundException("해당 여행 방의 지출 내역이 아닙니다.");
        }

        if (Boolean.TRUE.equals(req.getClearItineraryPlace())) {
            expense.updateItineraryPlace(null);
        } else if (req.getItineraryPlaceId() != null) {
            ItineraryPlace linkedPlace = requireTripPlace(tripId, req.getItineraryPlaceId());
            expense.updateItineraryPlace(linkedPlace);
        }

        if (req.getTitle() != null) {
            String trimmed = req.getTitle().trim();
            if (trimmed.isEmpty()) {
                throw new IllegalArgumentException("지출 항목명을 입력해 주세요.");
            }
            if (trimmed.length() > 120) {
                throw new IllegalArgumentException("지출 항목명은 120자 이하로 입력해 주세요.");
            }
            expense.updateTitle(trimmed);
        }

        if (req.getAmount() != null) {
            if (req.getAmount() <= 0) {
                throw new IllegalArgumentException("지출 금액은 1원 이상이어야 합니다.");
            }
            expense.updateAmount(req.getAmount());
        }

        if (req.getCurrency() != null && !req.getCurrency().isBlank()) {
            expense.updateCurrency(normalizeCurrency(req.getCurrency()));
        }

        if (req.getPayerType() != null || req.getPayerUserId() != null || req.getPayerName() != null) {
            String nextType = req.getPayerType() != null ? req.getPayerType() : expense.getPayerType();
            PayerInfo payer = resolvePayer(nextType, req.getPayerUserId(), req.getPayerName());
            expense.updatePayer(payer.payerType, payer.payerUser, payer.payerName);
        }

        if (req.getParticipantUserIds() != null) {
            Set<Long> participants = resolveParticipants(trip, req.getParticipantUserIds(), false);
            expense.updateParticipants(participants);
        }

        tripExpenseRepository.flush();
        return buildSummaryResponse(trip, tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripId));
    }

    @Transactional
    public TripExpenseSummaryResponse deleteExpense(Long tripId, Long expenseId, Long userId) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);

        TripExpense expense = tripExpenseRepository.findById(expenseId)
                .orElseThrow(() -> new NotFoundException("존재하지 않는 지출 내역입니다. ID: " + expenseId));

        if (expense.getTrip() == null || !tripId.equals(expense.getTrip().getId())) {
            throw new NotFoundException("해당 여행 방의 지출 내역이 아닙니다.");
        }

        tripExpenseRepository.delete(expense);
        tripExpenseRepository.flush();
        return buildSummaryResponse(trip, tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripId));
    }

    private ItineraryPlace requireTripPlace(Long tripId, Long itineraryPlaceId) {
        ItineraryPlace item = itineraryPlaceRepository.findById(itineraryPlaceId)
                .orElseThrow(() -> new NotFoundException("존재하지 않는 일정 장소입니다."));
        if (item.getDay() == null || item.getDay().getTrip() == null
                || !tripId.equals(item.getDay().getTrip().getId())) {
            throw new NotFoundException("해당 여행 방에 속하지 않는 일정 장소입니다.");
        }
        return item;
    }

    private String resolveExpenseTitle(ItineraryPlace linkedPlace, String rawTitle) {
        String trimmedMemo = rawTitle != null ? rawTitle.trim() : "";
        if (linkedPlace != null) {
            String placeName = (linkedPlace.getPlace() != null
                    && linkedPlace.getPlace().getName() != null
                    && !linkedPlace.getPlace().getName().isBlank())
                    ? linkedPlace.getPlace().getName().trim()
                    : "장소";
            String combined = trimmedMemo.isEmpty() ? placeName : placeName + " · " + trimmedMemo;
            return truncate(combined, 120);
        }
        if (trimmedMemo.isEmpty()) {
            throw new IllegalArgumentException("지출 항목명을 입력해 주세요.");
        }
        if (trimmedMemo.length() > 120) {
            throw new IllegalArgumentException("지출 항목명은 120자 이하로 입력해 주세요.");
        }
        return trimmedMemo;
    }

    private Set<Long> resolveParticipants(Trip trip, List<Long> requestedIds, boolean defaultToAllWhenEmpty) {
        Set<Long> memberUserIds = tripMemberRepository.findByTrip(trip).stream()
                .map(TripMember::getUser)
                .filter(Objects::nonNull)
                .map(User::getId)
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(LinkedHashSet::new));

        if (requestedIds == null || (requestedIds.isEmpty() && defaultToAllWhenEmpty)) {
            return memberUserIds;
        }
        if (requestedIds.isEmpty()) {
            throw new IllegalArgumentException("분담 멤버를 1명 이상 선택해 주세요.");
        }

        Set<Long> resolved = new LinkedHashSet<>();
        for (Long uid : requestedIds) {
            if (uid == null || !memberUserIds.contains(uid)) {
                throw new IllegalArgumentException("해당 여행의 멤버만 분담 대상으로 지정할 수 있습니다. userId=" + uid);
            }
            resolved.add(uid);
        }
        return resolved;
    }

    private PayerInfo resolvePayer(String rawPayerType, Long payerUserId, String rawPayerName) {
        String payerType = normalizePayerType(rawPayerType);
        User payerUser = null;
        String payerName = null;

        if (PAYER_MEMBER.equals(payerType)) {
            if (payerUserId != null) {
                payerUser = userRepository.findById(payerUserId)
                        .orElseThrow(() -> new IllegalArgumentException("존재하지 않는 결제자입니다. ID: " + payerUserId));
                payerName = truncate(payerUser.getNickname(), 60);
            } else if (rawPayerName != null && !rawPayerName.isBlank()) {
                payerName = truncate(rawPayerName.trim(), 60);
            }
        } else if (rawPayerName != null && !rawPayerName.isBlank()) {
            payerName = truncate(rawPayerName.trim(), 60);
        }
        return new PayerInfo(payerType, payerUser, payerName);
    }

    private TripExpenseSummaryResponse buildSummaryResponse(Trip trip, List<TripExpense> expenses) {
        LocalDate start = trip.getStartDate() != null ? trip.getStartDate() : LocalDate.now();
        LocalDate end = trip.getEndDate() != null ? trip.getEndDate() : start;
        long rawDays = ChronoUnit.DAYS.between(start, end) + 1;
        int totalDays = (int) Math.max(1, Math.min(30, rawDays));

        Set<Integer> dayNumbers = new TreeSet<>();
        for (int i = 1; i <= totalDays; i++) {
            dayNumbers.add(i);
        }
        for (TripExpense e : expenses) {
            if (e.getDayNumber() != null && e.getDayNumber() >= 1) {
                dayNumbers.add(e.getDayNumber());
            }
        }

        Map<Integer, List<TripExpense>> expensesByDay = expenses.stream()
                .collect(Collectors.groupingBy(
                        TripExpense::getDayNumber,
                        LinkedHashMap::new,
                        Collectors.toList()
                ));

        long tripTotalAmount = 0L;
        Map<String, Long> tripTotalsByCurrency = new LinkedHashMap<>();
        List<TripExpenseSummaryResponse.DaySummary> daySummaries = new ArrayList<>(dayNumbers.size());

        for (Integer dayNumber : dayNumbers) {
            List<TripExpense> dayExpenses = expensesByDay.getOrDefault(dayNumber, Collections.emptyList());

            long dayTotal = 0L;
            long sharedTotal = 0L;
            long unspecifiedTotal = 0L;
            Map<String, Long> dayTotalsByCurrency = new LinkedHashMap<>();
            Map<String, Long> sharedTotalsByCurrency = new LinkedHashMap<>();
            Map<String, MemberAccumulator> memberAccumulators = new LinkedHashMap<>();
            List<TripExpenseSummaryResponse.ExpenseItem> items = new ArrayList<>(dayExpenses.size());

            for (TripExpense e : dayExpenses) {
                long amount = e.getAmount() != null ? e.getAmount() : 0L;
                String currency = normalizeCurrency(e.getCurrency());
                String payerType = normalizePayerType(e.getPayerType());
                Long payerUserId = e.getPayerUser() != null ? e.getPayerUser().getId() : null;
                String payerLabel = resolvePayerLabel(e, payerType);
                Long linkedPlaceId = e.getItineraryPlace() != null ? e.getItineraryPlace().getId() : null;
                Integer linkedVisitOrder = e.getItineraryPlace() != null ? e.getItineraryPlace().getVisitOrder() : null;
                List<Long> participantIds = e.getParticipantUserIds() != null
                        ? new ArrayList<>(e.getParticipantUserIds())
                        : Collections.emptyList();

                dayTotal += amount;
                dayTotalsByCurrency.merge(currency, amount, Long::sum);
                tripTotalsByCurrency.merge(currency, amount, Long::sum);

                if (PAYER_SHARED.equals(payerType)) {
                    sharedTotal += amount;
                    sharedTotalsByCurrency.merge(currency, amount, Long::sum);
                } else if (PAYER_MEMBER.equals(payerType)) {
                    String key = payerUserId != null ? "U:" + payerUserId : "N:" + payerLabel;
                    MemberAccumulator acc = memberAccumulators.computeIfAbsent(
                            key,
                            k -> new MemberAccumulator(payerUserId, payerLabel)
                    );
                    acc.amount += amount;
                    acc.totalsByCurrency.merge(currency, amount, Long::sum);
                } else {
                    unspecifiedTotal += amount;
                }

                items.add(TripExpenseSummaryResponse.ExpenseItem.builder()
                        .id(e.getId())
                        .dayNumber(e.getDayNumber())
                        .itineraryPlaceId(linkedPlaceId)
                        .placeVisitOrder(linkedVisitOrder)
                        .title(e.getTitle())
                        .amount(amount)
                        .currency(currency)
                        .payerType(payerType)
                        .payerUserId(payerUserId)
                        .payerLabel(payerLabel)
                        .participantUserIds(participantIds)
                        .createdById(e.getCreatedBy() != null ? e.getCreatedBy().getId() : null)
                        .createdAt(e.getCreatedAt())
                        .build());
            }

            tripTotalAmount += dayTotal;

            List<TripExpenseSummaryResponse.MemberTotal> memberTotals = memberAccumulators.values().stream()
                    .map(acc -> TripExpenseSummaryResponse.MemberTotal.builder()
                            .userId(acc.userId)
                            .label(acc.label)
                            .amount(acc.amount)
                            .totalsByCurrency(acc.totalsByCurrency)
                            .build())
                    .toList();

            daySummaries.add(TripExpenseSummaryResponse.DaySummary.builder()
                    .dayNumber(dayNumber)
                    .totalAmount(dayTotal)
                    .sharedAmount(sharedTotal)
                    .unspecifiedAmount(unspecifiedTotal)
                    .totalsByCurrency(dayTotalsByCurrency)
                    .sharedTotalsByCurrency(sharedTotalsByCurrency)
                    .memberTotals(memberTotals)
                    .items(items)
                    .build());
        }

        return TripExpenseSummaryResponse.builder()
                .tripId(trip.getId())
                .tripTotalAmount(tripTotalAmount)
                .tripTotalsByCurrency(tripTotalsByCurrency)
                .days(daySummaries)
                .build();
    }

    private String resolvePayerLabel(TripExpense expense, String normalizedPayerType) {
        if (PAYER_SHARED.equals(normalizedPayerType)) {
            return (expense.getPayerName() != null && !expense.getPayerName().isBlank())
                    ? expense.getPayerName()
                    : "공동 경비";
        }
        if (PAYER_MEMBER.equals(normalizedPayerType)) {
            if (expense.getPayerUser() != null
                    && expense.getPayerUser().getNickname() != null
                    && !expense.getPayerUser().getNickname().isBlank()) {
                return expense.getPayerUser().getNickname();
            }
            if (expense.getPayerName() != null && !expense.getPayerName().isBlank()) {
                return expense.getPayerName();
            }
            return "멤버";
        }
        return (expense.getPayerName() != null && !expense.getPayerName().isBlank())
                ? expense.getPayerName()
                : "미지정";
    }

    private static String normalizePayerType(String rawPayerType) {
        if (rawPayerType == null || rawPayerType.isBlank()) {
            return PAYER_UNSPECIFIED;
        }
        String upper = rawPayerType.trim().toUpperCase(Locale.ROOT);
        if (PAYER_SHARED.equals(upper)) {
            return PAYER_SHARED;
        }
        if (PAYER_MEMBER.equals(upper)) {
            return PAYER_MEMBER;
        }
        return PAYER_UNSPECIFIED;
    }

    private static String normalizeCurrency(String rawCurrency) {
        if (rawCurrency == null || rawCurrency.isBlank()) {
            return DEFAULT_CURRENCY;
        }
        String upper = rawCurrency.trim().toUpperCase(Locale.ROOT);
        return SUPPORTED_CURRENCIES.contains(upper) ? upper : DEFAULT_CURRENCY;
    }

    private static String truncate(String value, int maxLength) {
        if (value == null) {
            return null;
        }
        return value.length() > maxLength ? value.substring(0, maxLength) : value;
    }

    private User requireAuthenticatedUser(Long userId) {
        if (userId == null) {
            throw new UnauthorizedException("로그인이 필요한 기능입니다.");
        }
        return userRepository.findById(userId)
                .orElseThrow(() -> new UnauthorizedException("로그인이 필요한 기능입니다."));
    }

    private record PayerInfo(String payerType, User payerUser, String payerName) {}

    private static final class MemberAccumulator {
        private final Long userId;
        private final String label;
        private long amount;
        private final Map<String, Long> totalsByCurrency = new LinkedHashMap<>();

        private MemberAccumulator(Long userId, String label) {
            this.userId = userId;
            this.label = label;
        }
    }
}
