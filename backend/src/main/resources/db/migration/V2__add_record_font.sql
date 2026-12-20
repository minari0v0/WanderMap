-- V2: 기록 폰트 컬럼 추가 (유저 기본 폰트 + 여행 기록별 폰트)
ALTER TABLE users ADD COLUMN IF NOT EXISTS record_font VARCHAR(10) NOT NULL DEFAULT 'batang';
ALTER TABLE trips ADD COLUMN IF NOT EXISTS diary_font VARCHAR(10);
