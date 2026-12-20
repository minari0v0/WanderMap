package com.wandermap.wandermap.domain.trip;

import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

@Getter
@Setter
@NoArgsConstructor
public class TripDiaryUpdateRequest {
    private String diaryMemo;
    private String font;
    private LocalDateTime baseUpdatedAt;
    private boolean force;
}
