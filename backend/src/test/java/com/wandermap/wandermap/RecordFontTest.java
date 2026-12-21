package com.wandermap.wandermap;

import com.wandermap.wandermap.domain.auth.RecordFont;
import com.wandermap.wandermap.domain.auth.User;
import com.wandermap.wandermap.domain.auth.UserRepository;
import com.wandermap.wandermap.domain.trip.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
@ActiveProfiles("test")
@Transactional
class RecordFontTest {

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TripService tripService;

    @Test
    void validatesAllowedFontsAndRejectsUnknown() {
        assertThat(RecordFont.parseOrThrow("batang")).isEqualTo(RecordFont.BATANG);
        assertThat(RecordFont.parseOrThrow("MARU")).isEqualTo(RecordFont.MARU);
        assertThat(RecordFont.parseOrThrow("dodum")).isEqualTo(RecordFont.DODUM);
        assertThat(RecordFont.normalizeOrDefault(null)).isEqualTo("batang");

        assertThatThrownBy(() -> RecordFont.parseOrThrow("comic-sans"))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void diaryFontSavedOnTripAndRejectsInvalidFont() {
        User owner = userRepository.save(User.builder()
                .email("font-owner@test.com")
                .password("encoded")
                .nickname("폰트테스터")
                .emailVerified(true)
                .build());
        assertThat(owner.getRecordFont()).isEqualTo("batang");

        TripCreateRequest createReq = new TripCreateRequest();
        createReq.setTitle("교토 기록 테스트");
        createReq.setDestination("교토");
        createReq.setStartDate(LocalDate.of(2026, 11, 1));
        createReq.setEndDate(LocalDate.of(2026, 11, 3));
        createReq.setUserId(owner.getId());
        TripResponse trip = tripService.createTrip(createReq);

        TripDiaryUpdateRequest updateReq = new TripDiaryUpdateRequest();
        updateReq.setDiaryMemo("비 갠 아침, 돌계단이 반짝였다.");
        TripResponse savedDiary = tripService.updateTripDiary(trip.getId(), owner.getId(), updateReq);

        TripResponse fontUpdated = tripService.updateTripDiaryFont(trip.getId(), owner.getId(), "maru");
        assertThat(fontUpdated.getDiaryFont()).isEqualTo("maru");
        // 폰트 변경 API는 본문과 diaryUpdatedAt을 건드리지 않는다
        assertThat(fontUpdated.getDiaryMemo()).isEqualTo(savedDiary.getDiaryMemo());
        assertThat(fontUpdated.getDiaryUpdatedAt()).isEqualTo(savedDiary.getDiaryUpdatedAt());

        assertThatThrownBy(() -> tripService.updateTripDiaryFont(trip.getId(), owner.getId(), "invalid"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
