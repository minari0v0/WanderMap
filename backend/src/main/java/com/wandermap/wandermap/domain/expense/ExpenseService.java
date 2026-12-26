package com.wandermap.wandermap.domain.expense;

import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlace;
import com.wandermap.wandermap.domain.itinerary.ItineraryPlaceRepository;
import com.wandermap.wandermap.domain.trip.Trip;
import com.wandermap.wandermap.domain.trip.TripAccessGuard;
import com.wandermap.wandermap.domain.trip.TripMember;
import com.wandermap.wandermap.domain.trip.TripMemberRepository;
import com.wandermap.wandermap.domain.trip.TripRevisionService;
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

    private static final String PAYER_SHARED = "SHARED";
    private static final String PAYER_MEMBER = "MEMBER";
    private static final String DEFAULT_CURRENCY = "KRW";
    private static final long MAX_EXPENSE_AMOUNT = 1_000_000_000L;
    private static final Set<String> SUPPORTED_CURRENCIES = Set.of(
            "KRW", "JPY", "USD", "EUR", "TWD", "THB", "VND", "GBP", "CNY"
    );

    private final TripExpenseRepository tripExpenseRepository;
    private final TripAccessGuard tripAccessGuard;
    private final TripMemberRepository tripMemberRepository;
    private final ItineraryPlaceRepository itineraryPlaceRepository;
    private final UserRepository userRepository;
    private final TripRevisionService tripRevisionService;

    public TripExpenseSummaryResponse getTripExpenses(Long tripId, Long userId) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        List<TripExpense> expenses = tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripId);
        return buildSummaryResponse(trip, expenses);
    }

    public TripSettlementResponse getTripSettlement(Long tripId, Long userId) {
        Trip trip = tripAccessGuard.requireMember(tripId, userId);
        List<TripExpense> expenses = tripExpenseRepository.findByTripIdOrderByDayNumberAscCreatedAtAsc(tripId);
        List<TripMember> tripMembers = tripMemberRepository.findByTrip(trip);
        return calculateSettlement(tripMembers, expenses);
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
        if (req.getAmount() == null || req.getAmount() <= 0 || req.getAmount() > MAX_EXPENSE_AMOUNT) {
            throw new IllegalArgumentException("지출 금액은 1 이상 10억 이하로 입력해 주세요.");
        }

        ItineraryPlace linkedPlace = null;
        if (req.getItineraryPlaceId() != null) {
            linkedPlace = requireTripPlace(tripId, req.getItineraryPlaceId());
        }

        Integer resolvedDayNumber = (linkedPlace != null && linkedPlace.getDay() != null)
                ? linkedPlace.getDay().getDayNumber()
                : req.getDayNumber();
        int maxDays = computeTotalDays(trip);
        if (resolvedDayNumber < 1 || resolvedDayNumber > maxDays) {
            throw new IllegalArgumentException("여행 기간(1~" + maxDays + "일차) 내의 일차를 선택해 주세요.");
        }
        String resolvedTitle = resolveExpenseTitle(linkedPlace, req.getTitle());
        String currency = normalizeCurrency(req.getCurrency());
        PayerInfo payer = resolvePayer(trip, req.getPayerType(), req.getPayerUserId(), req.getPayerName());
        Set<Long> participants = resolveParticipants(trip, req.getParticipantUserIds(), true);

        TripExpense expense = TripExpense.builder()
                .trip(trip)
                .dayNumber(resolvedDayNumber)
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
        tripRevisionService.bump(tripId);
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
            if (linkedPlace.getDay() != null) {
                expense.updateDayNumber(linkedPlace.getDay().getDayNumber());
            }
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
            if (req.getAmount() <= 0 || req.getAmount() > MAX_EXPENSE_AMOUNT) {
                throw new IllegalArgumentException("지출 금액은 1 이상 10억 이하로 입력해 주세요.");
            }
            expense.updateAmount(req.getAmount());
        }

        if (req.getCurrency() != null && !req.getCurrency().isBlank()) {
            expense.updateCurrency(normalizeCurrency(req.getCurrency()));
        }

        if (req.getPayerType() != null || req.getPayerUserId() != null || req.getPayerName() != null) {
            String nextType = req.getPayerType() != null ? req.getPayerType() : expense.getPayerType();
            String fallbackName = (req.getPayerUserId() == null && req.getPayerName() == null)
                    ? expense.getPayerName()
                    : req.getPayerName();
            PayerInfo payer = resolvePayer(trip, nextType, req.getPayerUserId(), fallbackName);
            expense.updatePayer(payer.payerType, payer.payerUser, payer.payerName);
        }

        if (req.getParticipantUserIds() != null) {
            Set<Long> participants = resolveParticipants(trip, req.getParticipantUserIds(), false);
            expense.updateParticipants(participants);
        }

        tripExpenseRepository.flush();
        tripRevisionService.bump(tripId);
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
        tripRevisionService.bump(tripId);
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

    private PayerInfo resolvePayer(Trip trip, String rawPayerType, Long payerUserId, String rawPayerName) {
        String payerType = normalizePayerType(rawPayerType);
        User payerUser = null;
        String payerName = null;

        if (PAYER_MEMBER.equals(payerType)) {
            if (payerUserId != null) {
                if (!tripMemberRepository.existsByTripIdAndUserId(trip.getId(), payerUserId)) {
                    throw new IllegalArgumentException("해당 여행의 멤버만 결제자로 지정할 수 있습니다.");
                }
                payerUser = userRepository.findById(payerUserId)
                        .orElseThrow(() -> new IllegalArgumentException("해당 여행의 멤버만 결제자로 지정할 수 있습니다."));
                payerName = truncate(payerUser.getNickname(), 60);
            } else if (rawPayerName != null && !rawPayerName.isBlank()) {
                payerName = truncate(rawPayerName.trim(), 60);
            }
        } else if (rawPayerName != null && !rawPayerName.isBlank()) {
            payerName = truncate(rawPayerName.trim(), 60);
        }
        return new PayerInfo(payerType, payerUser, payerName);
    }

    private int computeTotalDays(Trip trip) {
        LocalDate start = trip.getStartDate() != null ? trip.getStartDate() : LocalDate.now();
        LocalDate end = trip.getEndDate() != null ? trip.getEndDate() : start;
        long rawDays = ChronoUnit.DAYS.between(start, end) + 1;
        return (int) Math.max(1, Math.min(30, rawDays));
    }

    private TripExpenseSummaryResponse buildSummaryResponse(Trip trip, List<TripExpense> expenses) {
        int totalDays = computeTotalDays(trip);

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

                if (PAYER_MEMBER.equals(payerType)) {
                    String key = payerUserId != null ? "U:" + payerUserId : "N:" + payerLabel;
                    MemberAccumulator acc = memberAccumulators.computeIfAbsent(
                            key,
                            k -> new MemberAccumulator(payerUserId, payerLabel)
                    );
                    acc.amount += amount;
                    acc.totalsByCurrency.merge(currency, amount, Long::sum);
                } else {
                    sharedTotal += amount;
                    sharedTotalsByCurrency.merge(currency, amount, Long::sum);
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
                : "공동 경비";
    }

    private static String normalizePayerType(String rawPayerType) {
        if (rawPayerType == null || rawPayerType.isBlank()) {
            return PAYER_SHARED;
        }
        String upper = rawPayerType.trim().toUpperCase(Locale.ROOT);
        if (PAYER_MEMBER.equals(upper)) {
            return PAYER_MEMBER;
        }
        return PAYER_SHARED;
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

    private TripSettlementResponse calculateSettlement(List<TripMember> tripMembers, List<TripExpense> expenses) {
        // 현재 멤버 프로필/순서 기준 맵 구성
        Map<Long, MemberIdentity> currentMemberMap = new LinkedHashMap<>();
        for (TripMember tm : tripMembers) {
            if (tm.getUser() != null && tm.getUser().getId() != null) {
                User u = tm.getUser();
                currentMemberMap.put(
                        u.getId(),
                        new MemberIdentity(u.getId(), u.getNickname() != null ? u.getNickname() : "멤버", u.getProfileImage())
                );
            }
        }
        List<Long> currentMemberIds = new ArrayList<>(currentMemberMap.keySet());
        int memberCount = Math.max(1, currentMemberIds.size());

        Map<String, List<TripExpense>> memberExpensesByCurrency = new LinkedHashMap<>();
        Map<String, Long> sharedTotals = new LinkedHashMap<>();

        for (TripExpense e : expenses) {
            long amount = e.getAmount() != null ? e.getAmount() : 0L;
            if (amount <= 0) continue;
            String currency = normalizeCurrency(e.getCurrency());
            String payerType = normalizePayerType(e.getPayerType());

            if (PAYER_MEMBER.equals(payerType)) {
                memberExpensesByCurrency
                        .computeIfAbsent(currency, k -> new ArrayList<>())
                        .add(e);
            } else {
                sharedTotals.merge(currency, amount, Long::sum);
            }
        }

        Map<String, Long> sharedPerPerson = new LinkedHashMap<>();
        for (Map.Entry<String, Long> entry : sharedTotals.entrySet()) {
            sharedPerPerson.put(entry.getKey(), entry.getValue() / memberCount);
        }

        List<TripSettlementResponse.CurrencySettlement> byCurrency = new ArrayList<>();
        for (Map.Entry<String, List<TripExpense>> entry : memberExpensesByCurrency.entrySet()) {
            String currency = entry.getKey();
            List<TripExpense> currencyExpenses = entry.getValue();

            // 통화별 참여자(현재 멤버 + 과거/탈퇴 결제자) 누적 맵
            Map<String, SettlementAccumulator> accMap = new LinkedHashMap<>();
            for (MemberIdentity mi : currentMemberMap.values()) {
                accMap.put("U:" + mi.userId, new SettlementAccumulator(mi.userId, mi.name, mi.profileImage));
            }

            long currencyTotal = 0L;
            for (TripExpense e : currencyExpenses) {
                long amount = e.getAmount();
                currencyTotal += amount;

                // 1) 결제자(paid) 반영 — 탈퇴/이탈 멤버는 payerName 스냅샷으로 보존
                Long payerUserId = e.getPayerUser() != null ? e.getPayerUser().getId() : null;
                String payerLabel = resolvePayerLabel(e, PAYER_MEMBER);
                String payerProfile = e.getPayerUser() != null ? e.getPayerUser().getProfileImage() : null;
                String payerKey = payerUserId != null ? "U:" + payerUserId : "N:" + payerLabel;
                SettlementAccumulator payerAcc = accMap.computeIfAbsent(
                        payerKey,
                        k -> new SettlementAccumulator(payerUserId, payerLabel, payerProfile)
                );
                payerAcc.paid += amount;

                // 2) 분담 대상(owed) 계산 — 비어 있으면 현재 전체 멤버로 간주
                List<Long> participantIds = (e.getParticipantUserIds() != null && !e.getParticipantUserIds().isEmpty())
                        ? new ArrayList<>(e.getParticipantUserIds())
                        : currentMemberIds;
                if (participantIds.isEmpty()) {
                    // 멤버가 모두 없는 예외 상황이면 결제자 본인 부담으로 처리해 Σnet = 0 유지
                    payerAcc.owed += amount;
                    continue;
                }

                int count = participantIds.size();
                long baseShare = amount / count;
                long remainder = amount % count;

                for (int i = 0; i < count; i++) {
                    Long pid = participantIds.get(i);
                    long share = baseShare + (i < remainder ? 1L : 0L);
                    MemberIdentity identity = currentMemberMap.get(pid);
                    String pKey = "U:" + pid;
                    SettlementAccumulator pAcc = accMap.computeIfAbsent(
                            pKey,
                            k -> new SettlementAccumulator(
                                    pid,
                                    identity != null ? identity.name : "이전 멤버",
                                    identity != null ? identity.profileImage : null
                            )
                    );
                    pAcc.owed += share;
                }
            }

            List<TripSettlementResponse.MemberBalance> memberBalances = new ArrayList<>();
            List<NetEntry> creditors = new ArrayList<>();
            List<NetEntry> debtors = new ArrayList<>();

            for (SettlementAccumulator acc : accMap.values()) {
                long net = acc.paid - acc.owed;
                memberBalances.add(TripSettlementResponse.MemberBalance.builder()
                        .userId(acc.userId)
                        .name(acc.name)
                        .profileImage(acc.profileImage)
                        .paid(acc.paid)
                        .owed(acc.owed)
                        .net(net)
                        .build());

                if (net > 0) {
                    creditors.add(new NetEntry(acc.userId, acc.name, net));
                } else if (net < 0) {
                    debtors.add(new NetEntry(acc.userId, acc.name, -net));
                }
            }

            // Greedy 최소 송금 매칭: 가장 많이 받을 사람 <-> 가장 많이 보낼 사람
            List<TripSettlementResponse.TransferItem> transfers = new ArrayList<>();
            while (!creditors.isEmpty() && !debtors.isEmpty()) {
                creditors.sort((a, b) -> Long.compare(b.remaining, a.remaining));
                debtors.sort((a, b) -> Long.compare(b.remaining, a.remaining));

                NetEntry creditor = creditors.get(0);
                NetEntry debtor = debtors.get(0);
                long transferAmount = Math.min(creditor.remaining, debtor.remaining);

                if (transferAmount > 0) {
                    transfers.add(TripSettlementResponse.TransferItem.builder()
                            .fromUserId(debtor.userId)
                            .fromName(debtor.name)
                            .toUserId(creditor.userId)
                            .toName(creditor.name)
                            .amount(transferAmount)
                            .currency(currency)
                            .build());
                }

                creditor.remaining -= transferAmount;
                debtor.remaining -= transferAmount;
                if (creditor.remaining == 0) creditors.remove(0);
                if (debtor.remaining == 0) debtors.remove(0);
            }

            byCurrency.add(TripSettlementResponse.CurrencySettlement.builder()
                    .currency(currency)
                    .totalAmount(currencyTotal)
                    .members(memberBalances)
                    .transfers(transfers)
                    .build());
        }

        return TripSettlementResponse.builder()
                .byCurrency(byCurrency)
                .sharedTotals(sharedTotals)
                .sharedPerPerson(sharedPerPerson)
                .build();
    }

    private record MemberIdentity(Long userId, String name, String profileImage) {}

    private static final class SettlementAccumulator {
        private final Long userId;
        private final String name;
        private final String profileImage;
        private long paid;
        private long owed;

        private SettlementAccumulator(Long userId, String name, String profileImage) {
            this.userId = userId;
            this.name = name;
            this.profileImage = profileImage;
        }
    }

    private static final class NetEntry {
        private final Long userId;
        private final String name;
        private long remaining;

        private NetEntry(Long userId, String name, long remaining) {
            this.userId = userId;
            this.name = name;
            this.remaining = remaining;
        }
    }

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
