package com.wandermap.wandermap.domain.trip;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class TripDiaryUpdateRequest {
    private String diaryMemo;
}
