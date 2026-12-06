package com.wandermap.wandermap.domain.expense;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
public class CreateExpenseRequest {
    private Integer dayNumber;
    private Long itineraryPlaceId;
    private String title;
    private Long amount;
    private String currency;
    private String payerType;
    private Long payerUserId;
    private String payerName;
    private List<Long> participantUserIds;
}
