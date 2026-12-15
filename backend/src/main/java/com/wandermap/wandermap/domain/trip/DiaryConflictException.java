package com.wandermap.wandermap.domain.trip;

import lombok.Getter;

import java.time.LocalDateTime;

@Getter
public class DiaryConflictException extends RuntimeException {
    private final String latestDiaryMemo;
    private final LocalDateTime latestDiaryUpdatedAt;

    public DiaryConflictException(String message, String latestDiaryMemo, LocalDateTime latestDiaryUpdatedAt) {
        super(message);
        this.latestDiaryMemo = latestDiaryMemo;
        this.latestDiaryUpdatedAt = latestDiaryUpdatedAt;
    }
}
