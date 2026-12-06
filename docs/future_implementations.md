# WanderMap 향후 구현 로드맵 (미구현 항목 · 우선순위순)

> **최근 수정일**: 2026-12-06  
> **기준**: 완료된 기능(인증/OAuth, 일정·장소·투표 DB 직접 저장, 초대 링크 게스트 뷰, 계정 단위 여행 취향, 지출 장소 연결·통화별 정산)은 제외하고 **앞으로 구현할 항목만 우선순위대로** 정리한다.

---

## 📋 전체 우선순위 요약

| 순위 | 과제 | 핵심 목표 |
| :---: | --- | --- |
| **P1** | **기록 탭 — 여행 전체 마크다운 다이어리** | 여행 종료 후 사진·표·토글 포함 마크다운으로 여행 추억 꾸미기 |
| **P2** | **CI/CD 자동화 파이프라인 (GitHub Actions + Vercel + Render)** | PR 자동 빌드·테스트 검증(CI) 및 브랜치 선택형 운영 배포(CD) |
| **P3** | **여행 관리 `⋯` 메뉴** | 제목·날짜 수정, 초대 링크 재발급, 방장 자동 위임 나가기, 여행 삭제 |
| **P4** | **Flyway DB 마이그레이션 도입** | `ddl-auto: validate` 환경에서 수동 SQL 누락 방지 및 시드 자동화 |
| **P5** | **세계 여행지 기준 데이터 (`countries` · `destinations`)** | 나라/도시 검색 여행 생성, 초기 지도 이동, Google Places 좌표 바이어스 |
| **P6** | **위시리스트 & 마이페이지 내 발자취 지도** | 가고 싶은 곳 저장 → 여행 생성 시 불러오기, 다녀온 나라·도시 도장 지도 |
| **P7** | **기록 확장 & 여행 커뮤니티 (장기)** | 리캡 카드, 사진 동선, 베스트 투표, 취향 궁합, API 미사용 미니 일정 커뮤니티 |

```mermaid
flowchart LR
    P1["P1. 여행 마크다운 다이어리"] --> P2["P2. CI/CD 자동화"]
    P2 --> P3["P3. 여행 관리 메뉴"]
    P3 --> P4["P4. Flyway 도입"]
    P4 --> P5["P5. 세계 여행지 기준 DB"]
    P5 --> P6["P6. 위시리스트 & 발자취 지도"]
    P6 --> P7["P7. 리캡 카드 & 여행 커뮤니티"]
```

---

## P1. 기록 탭 — 여행 전체 마크다운 다이어리
- **목표**: 현재 기록 탭의 지출·정산 보드와 함께, 여행이 끝난 뒤 해당 여행을 한 편의 예쁜 기록으로 꾸밀 수 있는 **여행 전체 마크다운 다이어리** 영역 추가.
- **필요 작업**:
  - 백엔드: `trips`에 `diary_memo TEXT`(또는 별도 테이블) 컬럼 추가 + `schema.sql` 반영 + `PATCH /api/trips/{tripId}/diary` 멤버 전용 API.
  - 프론트엔드: 기록 탭 상단에 `[ 지출 · 정산 | 여행 기록 ]` 전환(또는 깔끔한 레이아웃) 배치, 기존 라이브 마크다운 에디터(제목·인용구·토글·체크리스트·표·사진 업로드) 재사용.
  - 게스트·비멤버 접근 차단 원칙 동일 적용 (`GuestLockNotice`).

---

## P2. CI/CD 자동화 파이프라인 구축 (GitHub Actions + Vercel + Render)
> **주의**: 실제 CD 구축 착수 전, Vercel(FE)·Render(BE) 계정 가입, 최초 수동 배포, 환경변수/시크릿 등록 절차를 **단계별 상세 가이드**로 먼저 안내한 뒤 진행한다.

- **CI (PR 자동 검증)**:
  - `main` 브랜치 대상 Pull Request 생성/푸시 시 GitHub Actions 자동 실행:
    - Frontend: `pnpm install --frozen-lockfile` → `pnpm exec tsc --noEmit` → `pnpm run build` (+ Vercel Preview Bot 자동 프리뷰 URL 생성)
    - Backend: `./gradlew test` (H2 테스트 프로파일)
- **CD (브랜치 지정 자동 배포)**:
  - Frontend(Vercel) / Backend(Render) 각각 배포 대상 브랜치(`main` 또는 `release` 등)를 선택해 GitHub Actions 워크플로우에서 Deploy Hook / CLI 트리거.
  - DB(Neon) 및 Redis(Upstash)는 현재 연동 중인 서버를 그대로 사용하며 시크릿은 GitHub/Render/Vercel 환경변수로만 주입.

---

## P3. 여행 관리 `⋯` 메뉴
상세 흐름도·정책은 [trip_management_and_record_plan.md](/docs/trip_management_and_record_plan.md) 참조.
- 사이드바 여행 목록 & 여행 상세 헤더 공용 `⋯` 메뉴:
  - **여행 설정 모달** (방장): 제목·목적지·날짜 수정(기간 축소 시 잘려나가는 일차에 장소 있으면 수정 차단), 초대 코드 재발급(`TripInviteCacheStore` 무효화), 멤버 내보내기.
  - **여행 나가기**: 본인 `place_votes` 삭제(2/3 찬성 정합성 유지), 지출·등록 장소 보존. 방장 이탈 시 가장 먼저 합류한 멤버에게 자동 위임(확인 모달에 새 방장 이름 안내), 혼자 남은 방장은 삭제만 노출.
  - **여행 삭제** (방장): 확인 모달 후 여행 및 하위 데이터 일괄 삭제.

---

## P4. Flyway DB 마이그레이션 도입
- 현재 운영 프로파일이 `ddl-auto: validate`이므로 테이블·시드 데이터 추가 시 수동 SQL 누락 위험을 원천 차단한다.
- `V1__init.sql`(현재 `schema.sql` 스냅샷), `V2__destinations.sql`(여행지 테이블), `V3__seed_destinations.sql`(기준 데이터) 순으로 버전 관리해 배포 시 자동 적용.

---

## P5. 세계 여행지 기준 데이터 (`countries` · `destinations` · `trip_destinations`)
- **구조**: 나라(상위) — 여행지/도시(하위), 한 여행에 여러 여행지 연결 가능(`trip_destinations` N:M). 기존 `trips.destination` 문자열은 화면 표시 및 목록 외 직접 입력 폴백용으로 유지.
- **데이터 소스**: 국가는 ISO 2자리 코드 + `Intl.DisplayNames('ko', { type: 'region' })`, 도시는 GeoNames 기반 한국인 주요 여행지 300~500곳 + 별칭(`aliases`: 한/영/원어/권역명) 시드 스크립트 생성 (GeoNames CC BY 출처 표기).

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

- **효과**:
  - 여행 생성 시 검색 선택("오사" → 일본 · 오사카) + 첫 화면 인기 여행지 추천 + 목록 외 직접 입력.
  - 새 여행 열면 선택 여행지 좌표로 지도 즉시 이동.
  - Google Places 검색 시 여행지 좌표를 `locationBias`로 넘겨 검색 품질 향상 및 재검색·API 비용 절감.

---

## P6. 위시리스트 & 마이페이지 내 발자취 지도
- **가고 싶은 곳 저장 (위시리스트 — 신규 페이지)**:
  - 여행 전에도 본 장소를 `place_id` + 좌표 중심으로 저장(Google 약관 부담 최소화).
  - 저장 장소 좌표를 반경(예: 50km) 내 가장 가까운 `destination`에 자동 배정 → `"오사카에 저장한 장소 5곳"` 자동 묶음.
  - 새 여행 생성 시 해당 여행지 위시리스트를 일정으로 바로 불러오는 제안 배너 연결.
- **내 발자취 지도 (마이페이지)**:
  - 다녀온 모든 여행의 `trip_destinations` 및 방문 장소 좌표를 한 지도 위에 모아 시각화하고, 나라·도시별 여권 도장 배지(`"3개국 7개 도시 · 도쿄 2회"`) 제공.

---

## P7. 기록 탭 확장 & 여행 커뮤니티 (장기 과제)
- **기록 탭 확장**:
  - **여행 리캡 카드**: 이동 거리, 방문 장소 수, 별점 1위, 사진 수, 동행자 아바타를 한 장의 공유 이미지(`next/og`)로 생성(외부 공유 시 지출·메모 기본 제외).
  - **사진으로 보는 동선**: 기록 지도에서 번호 핀 대신 방문 사진 썸네일 핀 표시(`AdvancedMarker`).
  - **베스트 장소 투표** & **동행 취향 궁합** (`user_travel_preferences` 비교 및 AI 추천 입력값 활용).
- **여행 커뮤니티 & API 미사용 미니 일정 카드 임베드**:
  - 닉네임 또는 익명 글쓰기, 댓글, 추천(좋아요), 자유게시판/일정공유 필터.
  - 초대 링크 직접 삽입 대신 **일정 삽입 모달/아코디언**에서 내 여행을 선택 → 민감 정보(이메일·지출·메모·투표자)를 제외한 **공개 일정 스냅샷**만 게시글에 저장.
  - 게시글 조회 시 Google Maps API 호출 **0회**로 **파스텔 단색 벡터 배경 + 장소 순번 핀·점선 동선 + 일자별 장소 목록** 미니 버전 렌더링.

```mermaid
flowchart LR
    W["글 작성 화면"] -->|"일정 삽입 모달/아코디언"| S["내 여행 선택"]
    S -->|"민감 정보 제외 공개 스냅샷 저장"| DB["게시글 + 일정 스냅샷"]
    DB --> V["글 상세 화면"]
    V --> M["미니 일정 카드 렌더링 (Google Maps API 0회: 파스텔 SVG 핀·점선 + 일자별 장소 목록)"]
```
