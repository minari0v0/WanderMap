# WanderMap 향후 구현 로드맵 및 계획서

> **최근 수정일**: 2026-12-06  
> **버전**: v2.0 (정산 후속 로드맵: Flyway · 여행지 기준 데이터 · 위시리스트 · 발자취 지도 · 리캡 카드 반영)

본 문서는 WanderMap 프로젝트 기획서([product_vision_and_spec.md](/docs/product_vision_and_spec.md))를 기반으로 현재 진행 상황을 점검하고, 앞으로 구현해야 할 핵심 도메인들의 상세 설계와 개발 계획을 기술합니다.

---

## 📊 1. 현재 진행 상황 및 완료된 작업
* **인프라 & DB**: Docker Compose 로컬 환경(PostgreSQL 16 & Redis 7.2) 및 Neon Serverless PostgreSQL 스키마(`schema.sql`) 구축 완료, Upstash Redis 연동 사양([redis_architecture_and_use_cases.md](/docs/redis_architecture_and_use_cases.md)) 수립 완료.
* **백엔드**:
  - 회원 및 인증 도메인(`User`, `UserSocialAccount`, `EmailVerification`, `AuthService`) 구현 완료 (일반 이메일 회원가입/로그인, 6자리 이메일 인증, 프로필/비밀번호 변경, 소셜 계정 연동, 회원 탈퇴 및 연관 데이터 일괄 정리).
  - 여행 방(`Trip`, `TripMember`) 생성/초대코드 조회/참여 및 선호도 설문(`Preference`) 등록/조회 REST API 구현 완료.
  - PostgreSQL `JSONB` 매핑 및 환경변수 기반(`CORS_ALLOWED_ORIGINS`) Spring Security CORS 설정 완료.
* **프론트엔드**:
  - Next.js 16 + Tailwind v4 + Axios 기반 API 연동 완료.
  - SPA 영구 고정 사이드바(`WorkspaceAppShell`) + 플래너 홈(`/`) + 설정 및 내 여정 통합 워크스페이스(`/settings`) 구축 완료.
  - 이메일 회원가입/로그인 스플릿 뷰(`/login`), 이모지 아바타 & 사진 크롭 프로필 설정 모달, 개인별 선호도 설문 페이지(`/trips/[tripId]/preferences`), 여행 상세 뷰어(`/trips/[tripId]`) 구현 완료.

---

## 🛠️ 2. 향후 단계별 구현 기능 명세

### 📌 [Next 1: 일정 및 여행 다이어리 핵심 도메인 백엔드 구현 (`Itinerary` & `Place`)]
프론트엔드에 구현된 일정 타임라인 및 여행 다이어리 뷰를 실제 DB와 연동합니다.
* **백엔드**:
  - `Place`, `ItineraryDay`, `ItineraryPlace`, `PlaceVote` JPA 엔티티 및 Repository/Service/Controller 구현.
  - 일자별/장소별 마크다운 메모(`memo`), 별점(`rating`), 한줄평(`review`), 사진(`photos` JSONB) CRUD API 구현.
* **프론트엔드**: `trip-service.ts`에 일정/다이어리 API 연동 및 실시간 저장 연결.

---

### 📌 [Next 2: 공유 링크 게스트 뷰어 및 메신저 동적 OG 미리보기]
유저가 생성한 여행 일정 공유 링크(`/trips/[inviteCode]`)를 전달받았을 때의 URI 구조, 비로그인 게스트 열람·상호작용 경험 및 메신저 썸네일 사양입니다.
* **URI 구조 분리 (`/` vs `/trips/[inviteCode]`)**:
  - **내 워크스페이스 (`/`)**: 로그인한 유저가 좌측 사이드바와 함께 본인 여정들을 전환하며 작업하는 메인 쉘.
  - **공유 링크 (`/trips/[inviteCode]`)**: 카카오톡 등으로 공유하는 고유 링크(UUID `inviteCode` 기반).
* **비로그인 게스트 뷰 (좌측 사이드바 숨김 & 지연 로그인)**:
  - `WorkspaceAppShell`에서 비로그인 상태로 `/trips/[inviteCode]`에 진입했을 때는 **좌측 개인 사이드바를 렌더링하지 않고**, 상단 얇은 게스트 바(`WanderMap` 로고 + `로그인하고 함께 편집하기` 버튼)와 메인 일정·다이어리·지도 영역만 풀폭으로 노출.
  - 장소 추가, 투표(좋아요), 댓글 등 쓰기 액션 클릭 시 토스트/모달로 안내 후 `/login?redirect=/trips/[inviteCode]`로 이동하며, 로그인 완료 즉시 보던 일정 페이지로 복귀.
* **카카오톡 등 메신저 공유 미리보기 (`next/og` 동적 썸네일)**:
  - Next.js의 `generateMetadata` + `opengraph-image.tsx`(`ImageResponse`)를 활용하여 카카오톡 등에 링크 첨부 시 해당 여행의 제목을 조회해 동적 카드 이미지 생성.
  - 상단 원더맵 로고 + 정중앙 **여행 일정 제목**(길어질 경우 `...` 말줄임 처리) + 여행지/날짜가 박힌 미리보기 카드를 실시간 렌더링.

---

### 📌 [Next 3: WebSocket 기반 실시간 그룹 투표 시스템]
멤버들이 추천된 장소 후보에 대해 투표를 진행하고 실시간으로 의견을 조율하는 핵심 기능입니다.
* **백엔드**: `WebSocketConfig` (STOMP `/ws`), `PlaceVote` 집계 로직, 과반수(2/3) 찬성 시 `itinerary_places`의 status를 `CONFIRMED`로 변경 후 실시간 브로드캐스트.
* **프론트엔드**: `useWebSocket.ts` 훅, STOMP.js 연동, `itinerary-panel.tsx` 실시간 찬반 소켓 동기화.

---

### 📌 [Next 4: AI 기반 동선 자동 생성 및 Google Maps 연동 (Gemini + Google Maps Platform)]
상세 설계는 [main_service_and_ai_architecture.md](/docs/main_service_and_ai_architecture.md) 참조.
* **백엔드**: Gemini API 취향 정제, Google Places API 장소 탐색(`google_place_id` 캐싱), Google Routes API 이동시간 계산 및 최적 동선 정렬.
* **프론트엔드**: Google Maps JavaScript SDK 연동, 카테고리별 커스텀 마커 핀 렌더링, 이동 경로 폴리라인(Polyline) 시각화.

---

### 📌 [Next 5: OAuth 2.0 공식 연동 및 배포 파이프라인 구축]
상세 설계는 [oauth_and_auth_architecture.md](/docs/oauth_and_auth_architecture.md) 및 [deployment_and_cicd_guide.md](/docs/deployment_and_cicd_guide.md) 참조.
* **OAuth 3사 연동**: 카카오/네이버/구글 OAuth 2.0 공식 클라이언트 연동 및 JWT 발급 체계 고도화.
* **CI/CD 파이프라인**: Vercel(프론트엔드) + Render(백엔드 Docker) 배포 환경 구성 및 `.github/workflows` 자동화 워크플로우 생성.

---

## 🚀 3. 정산·기록 탭 이후 후속 로드맵 (2026-12-06 확정)

현재 진행 중인 **정산 1·2단계 및 `[ 일정 | 기록 ]` 전환** 완료 이후, 기존에 축적되는 데이터(장소·좌표·사진·별점·지출·계정 취향)를 재활용해 메인 기능으로 자연스럽게 돌아오게 만드는 순환 로드맵입니다.

### 전체 기능 순환 흐름

```mermaid
flowchart LR
    W["위시리스트 장소 저장"] --> C["여행 생성 시 저장 장소 불러오기"]
    C --> P["지도·일정 계획 & 투표 (메인)"]
    P --> D["여행 중 기록 & 지출 (메인)"]
    D --> R["여행 후 정산 & 리캡 카드 (기록 탭)"]
    R -->|"카드 공유 → 친구 유입"| F["내 발자취 지도 도장 추가 (마이페이지)"]
```

### 권장 구현 순서
1. **Flyway 마이그레이션 도입**
2. **세계 여행지 기준 데이터 (`countries` → `destinations` → `trip_destinations`)**
3. **여행 생성 검색 UI & Places 검색 좌표 바이어스**
4. **위시리스트(가고 싶은 곳 저장) 페이지**
5. **내 발자취 지도 (마이페이지)**
6. **여행 리캡 카드 · 사진 동선 · 베스트 장소 투표 · 동행 취향 궁합**
7. **일정 템플릿 갤러리 (장기 과제)**

---

### 📌 3-1. Flyway DB 마이그레이션 도입
- 현재 운영 프로파일이 `ddl-auto: validate`이므로 테이블·시드 데이터 추가 시 수동 SQL 누락 위험이 크다.
- `V1__init.sql`(현재 스키마), `V2__destinations.sql`(여행지 테이블), `V3__seed_destinations.sql`(기준 데이터) 순으로 버전 관리해 배포 시 자동 적용되도록 전환한다.

### 📌 3-2. 세계 여행지 기준 데이터 (`countries` · `destinations` · `trip_destinations`)
- **구조 원칙**:
  - 나라(상위) — 여행지/도시(하위) 구조 (수도만이 아니라 오사카·후쿠오카·다낭·제주 등 실제 여행 도시 중심).
  - 한 여행에 여러 여행지 연결 가능(`trip_destinations` N:M). 기존 `trips.destination` 문자열은 화면 표시 및 목록 외 직접 입력 폴백용으로 유지.
  - 데이터 소스: 국가는 ISO 2자리 코드 + `Intl.DisplayNames('ko', { type: 'region' })`, 도시는 GeoNames 기반 한국인 주요 여행지 300~500곳 + 별칭(`aliases`: 한/영/원어/권역명) 시드 스크립트 생성 (GeoNames CC BY 출처 표기 포함).

```mermaid
erDiagram
    countries ||--o{ destinations : has
    trips ||--o{ trip_destinations : visits
    destinations ||--o{ trip_destinations : referenced_by

    countries {
        char_2 code PK
        varchar name_ko
        varchar name_en
        varchar continent
        numeric latitude
        numeric longitude
    }
    destinations {
        bigint id PK
        char_2 country_code FK
        varchar name_ko
        varchar name_en
        text_array aliases
        numeric latitude
        numeric longitude
        boolean is_popular
        int sort_order
    }
    trip_destinations {
        bigint trip_id PK,FK
        bigint destination_id PK,FK
        int sort_order
    }
```

- **이 기준 데이터로 해결되는 기능**:
  - **여행 생성**: 문자열 입력 대신 검색("오사" → 일본 · 오사카) + 첫 화면 인기 여행지 추천 + 목록 외 직접 입력 허용.
  - **메인 지도 초기 위치**: 새 여행 오픈 시 선택 여행지 좌표로 즉시 이동.
  - **Google Places 검색 품질**: 여행지 좌표를 기준점(`locationBias`)으로 전달해 현지 지점 우선 노출 및 재검색/API 비용 절감.

### 📌 3-3. 가고 싶은 곳 저장 (위시리스트 — 신규 페이지)
- 여행 계획 전에도 평소에 본 장소를 `place_id` + 좌표 중심으로 저장(Google 약관 부담 최소화).
- 저장된 장소 좌표를 기준으로 반경(예: 50km) 내 가장 가까운 `destination`에 자동 배정 → 추가 API 호출 없이 `"오사카에 저장한 장소 5곳"` 묶음 제공.
- 새 여행 생성 시 해당 여행지의 저장 장소를 일정으로 바로 불러오는 제안 배너 연결.

### 📌 3-4. 내 발자취 지도 (마이페이지)
- 다녀온 모든 여행의 `trip_destinations` 및 장소 좌표를 한 지도 위에 집계해 시각화.
- 나라/도시별 여권 도장 배지(`"3개국 7개 도시 · 도쿄 2회, 제주 1회"`) 제공.

### 📌 3-5. 기록 탭 확장 & 소셜 기능
- **여행 리캡 카드**: 이동 거리(좌표 직선거리 합산), 방문 장소 수, 별점 1위, 사진 수, 동행자 아바타를 한 장의 공유 카드로 생성(`next/og` 방식 재사용). 외부 공유용 카드는 지출·메모를 기본 제외하고 선택한 항목만 포함.
- **사진으로 보는 동선**: 기록 탭 지도에서 번호 핀 대신 방문 사진 썸네일 핀 표시(`AdvancedMarker` 활용).
- **이번 여행 베스트 장소 투표**: 여행 후 "다시 가고 싶은 곳" 투표 → 리캡 카드 반영.
- **동행 취향 궁합**: 계정 단위 취향 프로필(`user_travel_preferences`) 비교 요약 및 향후 AI 일정 추천 입력값 연동.
- **일정 템플릿 갤러리 (장기)**: 민감 정보 제외 공유 일정 복제 기능 (신고/검수 체계 필요하므로 사용자 확보 후 추진).
