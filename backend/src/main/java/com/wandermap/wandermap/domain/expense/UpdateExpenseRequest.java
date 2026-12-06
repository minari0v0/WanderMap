package com.wandermap.wandermap.domain.expense;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.util.List;

@Getter
@Setter
@NoArgsConstructor
public class UpdateExpenseRequest {
    private String title;
    private Long amount;
    private String currency;
    private String payerType;
    private Long payerUserId;
    private String payerName;
    private Long itineraryPlaceId;
    private Boolean clearItineraryPlace;
    private List<Long> participantUserIds;
}
