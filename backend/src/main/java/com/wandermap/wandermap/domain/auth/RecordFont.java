package com.wandermap.wandermap.domain.auth;

import java.util.Locale;

/**
 * 여행 기록(다이어리)·일정 메모용 허용 폰트 3종.
 * DB에는 소문자 코드("batang" | "maru" | "dodum")로 저장한다.
 */
public enum RecordFont {
    BATANG("batang"),
    MARU("maru"),
    DODUM("dodum");

    private final String code;

    RecordFont(String code) {
        this.code = code;
    }

    public String getCode() {
        return code;
    }

    public static RecordFont parseOrThrow(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("기록 폰트를 선택해 주세요. (batang, maru, dodum)");
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        for (RecordFont value : values()) {
            if (value.code.equals(normalized)) {
                return value;
            }
        }
        throw new IllegalArgumentException("지원하지 않는 기록 폰트입니다: " + raw);
    }

    public static String normalizeOrDefault(String raw) {
        if (raw == null || raw.isBlank()) {
            return BATANG.code;
        }
        String normalized = raw.trim().toLowerCase(Locale.ROOT);
        for (RecordFont value : values()) {
            if (value.code.equals(normalized)) {
                return value.code;
            }
        }
        return BATANG.code;
    }
}
