# WanderMap 향후 구현 로드맵 (미구현 항목 · 우선순위순)

> **최근 수정일**: 2026-12-20  
> **기준**: 완료된 기능(인증/OAuth, 일정·장소·투표 DB 직접 저장, 초대 링크 게스트 뷰, 계정 단위 여행 취향·여권 미니 프로필, 지출 장소 연결·정산, 기록 탭 여행 전체 마크다운 다이어리·자동 저장·충돌 감지, GitHub Actions CI/CD 워크플로, 여행 관리 `⋯` 메뉴·일차 간 장소 이동·여행 완료 전환)은 제외하고 **앞으로 구현할 항목만 우선순위대로** 정리한다.

---

## 결정 사항

- 기록 탭 지출은 "누가 얼마 썼는지"까지만 표시한다. 송금 결과·부담액·분담 편집은 제공하지 않는다.
- 환율 환산·합산은 하지 않는다. 통화별 금액을 `25,000원 · ¥250` 형식으로 나란히 표기한다.
- 멤버 내보내기는 차단이 아니다. 같은 초대 링크로 재참여 가능하며, 막으려면 초대 링크를 재발급한다.

---

## 📋 전체 우선순위 요약

| 순위 | 과제 | 핵심 목표 |
| :---: | --- | --- |
| **P1** | **Render · Vercel 최초 배포 연결** | 가입·환경변수·GitHub Secrets 등록 후 `Deploy` 버튼 첫 운영 배포 확인 |
| **P2** | **Flyway DB 마이그레이션 도입** | `ddl-auto: validate` 환경에서 수동 SQL 누락 방지 및 시드 자동화 |
| **P3** | **세계 여행지 기준 데이터 (`countries` · `destinations`)** | 나라/도시 검색 여행 생성, 초기 지도 이동, Google Places `locationBias` |
| **P4** | **위시리스트 & 마이페이지 내 발자취 지도** | 가고 싶은 곳 저장 → 여행 생성 시 불러오기, 다녀온 나라·도시 도장 지도 |
| **P5** | **기록 탭 확장 & 여행 커뮤니티 (장기)** | 리캡 카드, 사진 동선, 베스트 투표, 취향 궁합, API 미사용 미니 일정 커뮤니티 |

```mermaid
flowchart LR
    P1["P1. Render·Vercel 첫 배포"] --> P2["P2. Flyway 도입"]
    P2 --> P3["P3. 세계 여행지 기준 DB"]
    P3 --> P4["P4. 위시리스트 & 발자취 지도"]
    P4 --> P5["P5. 리캡 카드 & 여행 커뮤니티"]
```

---

## P1. Render · Vercel 최초 배포 연결
- GitHub Actions 자동 CI(`ci.yml`: FE·BE·Schema)와 수동 배포 워크플로(`deploy.yml`), `backend/Dockerfile`, `/api/health`, `frontend/vercel.json` 구축 완료.
- 남은 작업: [deployment_and_cicd_guide.md](/docs/deployment_and_cicd_guide.md) 3장 순서대로 Render·Vercel 계정 가입, 서비스 생성, GitHub Secrets 5개 + Variable 1개 등록 후 `Deploy` 첫 실행 확인.

---

## P2. Flyway DB 마이그레이션 도입
- 현재 운영 프로파일이 `ddl-auto: validate`이므로 테이블·시드 데이터 추가 시 수동 SQL 누락 위험을 원천 차단한다.
- 기존 Neon DB 무중단 호환을 위해 `baseline-on-migrate: true` 적용.
- `V1__init.sql`(현재 `schema.sql` 스냅샷), `V2__destinations.sql`(여행지 테이블), `V3__seed_destinations.sql`(기준 데이터) 순으로 버전 관리해 배포 시 자동 적용.

---

## P3. 세계 여행지 기준 데이터 (`countries` · `destinations` · `trip_destinations`)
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

## P4. 위시리스트 & 마이페이지 내 발자취 지도
- **가고 싶은 곳 저장 (위시리스트 — 신규 페이지)**:
  - 여행 전에도 본 장소를 `place_id` + 좌표 중심으로 저장(Google 약관 부담 최소화).
  - 저장 장소 좌표를 반경(예: 50km) 내 가장 가까운 `destination`에 자동 배정 → `"오사카에 저장한 장소 5곳"` 자동 묶음.
  - 새 여행 생성 시 해당 여행지 위시리스트를 일정으로 바로 불러오는 제안 배너 연결.
- **내 발자취 지도 (마이페이지)**:
  - 다녀온 모든 여행의 `trip_destinations` 및 방문 장소 좌표를 한 지도 위에 모아 시각화하고, 나라·도시별 여권 도장 배지(`"3개국 7개 도시 · 도쿄 2회"`) 제공.

---

## P5. 기록 탭 확장 & 여행 커뮤니티 (장기 과제)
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
