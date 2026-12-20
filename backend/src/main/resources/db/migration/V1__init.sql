-- V1: WanderMap 초기 스키마 기준선 (기존 Neon DB와 동일한 구조)
-- 기존 DB는 baseline-on-migrate=true(baseline-version=1)로 건너뛰고,
-- 신규/CI PostgreSQL에서는 이 파일부터 순서대로 적용된다.

-- 회원
CREATE TABLE IF NOT EXISTS users (
    id             BIGSERIAL PRIMARY KEY,
    email          VARCHAR(255) UNIQUE NOT NULL,
    password       VARCHAR(255),
    nickname       VARCHAR(50)  NOT NULL,
    profile_image  TEXT,
    bio            VARCHAR(255) DEFAULT '나만의 특별한 무드를 담은 취향 저장소를 만들고 있습니다.',
    email_verified BOOLEAN      DEFAULT FALSE NOT NULL,
    provider       VARCHAR(20)  DEFAULT 'LOCAL',
    oauth_id       VARCHAR(255),
    created_at     TIMESTAMP    DEFAULT NOW()
);

-- 소셜 계정 연동 (1:N 매핑)
CREATE TABLE IF NOT EXISTS user_social_accounts (
    id             BIGSERIAL PRIMARY KEY,
    user_id        BIGINT REFERENCES users(id) ON DELETE CASCADE,
    provider       VARCHAR(20) NOT NULL,
    oauth_id       VARCHAR(255) NOT NULL,
    linked_at      TIMESTAMP DEFAULT NOW(),
    UNIQUE (provider, oauth_id)
);

-- 이메일 인증 기록
CREATE TABLE IF NOT EXISTS email_verifications (
    id                  BIGSERIAL PRIMARY KEY,
    email               VARCHAR(255) UNIQUE NOT NULL,
    code                VARCHAR(6)   NOT NULL,
    resend_count        INT          DEFAULT 0 NOT NULL,
    expires_at          TIMESTAMP    NOT NULL,
    resend_available_at TIMESTAMP    NOT NULL,
    created_at          TIMESTAMP    DEFAULT NOW()
);

-- 여행 방
CREATE TABLE IF NOT EXISTS trips (
    id               BIGSERIAL PRIMARY KEY,
    invite_code      VARCHAR(36)  UNIQUE NOT NULL,
    title            VARCHAR(100) NOT NULL,
    destination      VARCHAR(50)  NOT NULL,
    start_date       DATE         NOT NULL,
    end_date         DATE         NOT NULL,
    status           VARCHAR(20)  DEFAULT 'PLANNING',
    diary_memo       TEXT,
    diary_updated_at TIMESTAMP,
    created_by       BIGINT       REFERENCES users(id) ON DELETE CASCADE,
    created_at       TIMESTAMP    DEFAULT NOW()
);

-- 여행 멤버
CREATE TABLE IF NOT EXISTS trip_members (
    id        BIGSERIAL PRIMARY KEY,
    trip_id   BIGINT REFERENCES trips(id) ON DELETE CASCADE,
    user_id   BIGINT REFERENCES users(id) ON DELETE CASCADE,
    role      VARCHAR(10) DEFAULT 'MEMBER',
    joined_at TIMESTAMP   DEFAULT NOW(),
    UNIQUE (trip_id, user_id)
);

-- 계정 단위 여행 취향 프로필
CREATE TABLE IF NOT EXISTS user_travel_preferences (
    id                BIGSERIAL PRIMARY KEY,
    user_id           BIGINT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    travel_pace       VARCHAR(30),
    food_categories   JSONB,
    activity_types    JSONB,
    excluded_keywords VARCHAR(200),
    summary_note      VARCHAR(120),
    updated_at        TIMESTAMP
);

-- Google Maps 장소 캐시
CREATE TABLE IF NOT EXISTS places (
    id              BIGSERIAL PRIMARY KEY,
    google_place_id VARCHAR(100) UNIQUE,
    name            VARCHAR(200) NOT NULL,
    category        VARCHAR(100),
    address         VARCHAR(300),
    latitude        DECIMAL(10,7),
    longitude       DECIMAL(10,7),
    cached_at       TIMESTAMP DEFAULT NOW()
);

-- 일자별 일정
CREATE TABLE IF NOT EXISTS itinerary_days (
    id         BIGSERIAL PRIMARY KEY,
    trip_id    BIGINT REFERENCES trips(id) ON DELETE CASCADE,
    day_number INT  NOT NULL,
    date       DATE NOT NULL,
    memo       TEXT,
    UNIQUE (trip_id, day_number)
);

-- 일정 내 장소
CREATE TABLE IF NOT EXISTS itinerary_places (
    id                       BIGSERIAL PRIMARY KEY,
    day_id                   BIGINT REFERENCES itinerary_days(id) ON DELETE CASCADE,
    place_id                 BIGINT REFERENCES places(id),
    visit_order              INT  NOT NULL,
    expected_visit_time      TIME,
    duration_minutes         INT  DEFAULT 60,
    travel_minutes_from_prev INT  DEFAULT 0,
    memo                     TEXT,
    rating                   INT,
    review                   TEXT,
    photos                   JSONB DEFAULT '[]'::jsonb,
    status                   VARCHAR(20) DEFAULT 'VOTING',
    created_at               TIMESTAMP DEFAULT NOW()
);

-- 장소 투표
CREATE TABLE IF NOT EXISTS place_votes (
    id                 BIGSERIAL PRIMARY KEY,
    itinerary_place_id BIGINT REFERENCES itinerary_places(id) ON DELETE CASCADE,
    user_id            BIGINT REFERENCES users(id) ON DELETE CASCADE,
    vote_type          VARCHAR(10) NOT NULL,
    voted_at           TIMESTAMP DEFAULT NOW(),
    UNIQUE (itinerary_place_id, user_id)
);

-- 일차별 지출 내역
CREATE TABLE IF NOT EXISTS trip_expenses (
    id                 BIGSERIAL PRIMARY KEY,
    trip_id            BIGINT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
    day_number         INTEGER NOT NULL,
    itinerary_place_id BIGINT REFERENCES itinerary_places(id) ON DELETE SET NULL,
    title              VARCHAR(120) NOT NULL,
    amount             BIGINT NOT NULL,
    currency           VARCHAR(10) NOT NULL DEFAULT 'KRW',
    payer_type         VARCHAR(20) NOT NULL DEFAULT 'SHARED',
    payer_user_id      BIGINT REFERENCES users(id) ON DELETE SET NULL,
    payer_name         VARCHAR(60),
    created_by         BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at         TIMESTAMP DEFAULT NOW()
);

-- 지출별 분담 멤버
CREATE TABLE IF NOT EXISTS expense_participants (
    expense_id BIGINT NOT NULL REFERENCES trip_expenses(id) ON DELETE CASCADE,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (expense_id, user_id)
);

-- 인덱스
CREATE INDEX IF NOT EXISTS idx_users_email                    ON users(email);
CREATE INDEX IF NOT EXISTS idx_social_user_id                 ON user_social_accounts(user_id);
CREATE INDEX IF NOT EXISTS idx_trip_members_trip_id           ON trip_members(trip_id);
CREATE INDEX IF NOT EXISTS idx_itinerary_days_trip_id         ON itinerary_days(trip_id);
CREATE INDEX IF NOT EXISTS idx_itinerary_places_day_id        ON itinerary_places(day_id);
CREATE INDEX IF NOT EXISTS idx_place_votes_itinerary_place_id ON place_votes(itinerary_place_id);
CREATE INDEX IF NOT EXISTS idx_trips_invite_code              ON trips(invite_code);
CREATE INDEX IF NOT EXISTS idx_trip_expenses_trip_day         ON trip_expenses(trip_id, day_number);
CREATE INDEX IF NOT EXISTS idx_trip_expenses_itinerary_place  ON trip_expenses(itinerary_place_id);
