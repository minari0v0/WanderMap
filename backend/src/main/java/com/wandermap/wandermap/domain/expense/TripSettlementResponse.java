package com.wandermap.wandermap.domain.expense;

import lombok.Builder;
import lombok.Getter;

import java.util.List;
import java.util.Map;

@Getter
@Builder
public class TripSettlementResponse {

    private List<CurrencySettlement> byCurrency;
    private Map<String, Long> sharedTotals;
    private Map<String, Long> sharedPerPerson;
    private int unspecifiedCount;

    @Getter
    @Builder
    public static class CurrencySettlement {
        private String currency;
        private long totalAmount;
        private List<MemberBalance> members;
        private List<TransferItem> transfers;
    }

    @Getter
    @Builder
    public static class MemberBalance {
        private Long userId;
        private String name;
        private String profileImage;
        private long paid;
        private long owed;
        private long net;
    }

    @Getter
    @Builder
    public static class TransferItem {
        private Long fromUserId;
        private String fromName;
        private Long toUserId;
        private String toName;
        private long amount;
        private String currency;
    }
}
