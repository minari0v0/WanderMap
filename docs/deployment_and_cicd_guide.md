# WanderMap 배포 · CI/CD 가이드

- 최근 수정: 2026-12-17

## 목표

**모든 인프라를 무료 티어로 써서 WanderMap을 인터넷에 띄우고, 누구나 주소만으로 접속할 수 있게 한다.**

- 비용 0원이 우선이다. 유료 플랜이 필요해지면 그때 다시 판단한다.
- 운영 DB를 따로 두지 않는다. 로컬 개발과 운영이 같은 Neon, 같은 Upstash를 쓴다 (2장).
- push하면 CI가 자동으로 돌고, 배포는 CI를 통과한 main 커밋만 GitHub Actions 버튼으로 한다.

## 목차

1. 구성
2. 로컬과 운영이 DB·Redis를 같이 쓴다
3. 키는 어디에 넣나
4. 처음 한 번 설정
5. 평소 배포
6. 스키마를 바꿀 때
7. 무료 티어라서 생기는 제약

---

## 1. 구성

| 역할 | 서비스 | 메모 |
| --- | --- | --- |
| DB | Neon (PostgreSQL) | 싱가포르 리전 |
| 캐시 | Upstash Redis | 싱가포르 리전 |
| 백엔드 | Render (Docker) | `backend/Dockerfile`을 Render가 빌드한다. 로컬에 Docker는 필요 없다 |
| 프론트 | Vercel | GitHub Actions에서 Vercel CLI로 빌드·배포 |
| CI/CD | GitHub Actions | `.github/workflows/ci.yml`, `.github/workflows/deploy.yml` |

Render, Neon, Upstash는 모두 싱가포르로 맞춘다. 리전이 다르면 요청마다 대륙을 오가서 느려진다.

```mermaid
graph TD
    subgraph "CI: 모든 브랜치 push 시 자동"
        Push[git push] --> FE[프론트: 타입 체크 + 빌드]
        Push --> BE[백엔드: Gradle 테스트]
        Push --> SC[스키마: Flyway 마이그레이션과 엔티티 일치 확인]
    end

    subgraph "Deploy: 버튼으로 수동"
        Btn[Run workflow] --> Check{main 최신 커밋이<br/>CI 통과?}
        Check -- 아니오 --> Stop[중단]
        Check -- 예 --> R[Render 배포 → live 대기 → /api/health]
        R --> V[Vercel 운영 배포]
    end

    subgraph "데이터 (로컬과 공용)"
        Render --> Neon[(Neon)]
        Render -.-> Upstash[(Upstash)]
    end
```

### CI (`ci.yml`)

모든 브랜치 push 때 자동으로 실행된다. 작업은 세 개다.

1. 프론트: `pnpm install --frozen-lockfile` → `tsc --noEmit` → `pnpm build`
2. 백엔드: `./gradlew test` (H2 인메모리, Redis 없이)
3. 스키마: 빈 PostgreSQL 18에 Flyway 마이그레이션(`db/migration/V*.sql`)을 자동 적용한 뒤, 운영과 같은 `ddl-auto=validate`로 앱을 띄워 본다 (`SchemaValidationTest`). 엔티티를 바꾸고 마이그레이션 SQL을 빠뜨리면 여기서 실패한다.

### Deploy (`deploy.yml`)

GitHub → Actions → Deploy → Run workflow. 브랜치는 `main`, 대상은 `all` / `backend` / `frontend` 중 선택.

1. `main`이 아니면 중단
2. main 최신 커밋의 CI가 성공이 아니면 중단 (실행 중, 실패, 취소, 기록 없음 전부)
3. 백엔드: Render API로 그 커밋을 배포 → `live`가 될 때까지 대기 → `/api/health` 확인
4. 프론트: 백엔드가 성공했거나 이번에 건너뛴 경우에만, 같은 커밋을 Vercel로 운영 배포

결과는 실행 화면 Summary에 커밋 해시와 URL로 남는다.

---

## 2. 로컬과 운영이 DB·Redis를 같이 쓴다

개인 프로젝트라서 운영 DB를 따로 두지 않는다. 로컬 개발 서버와 Render 운영 서버가 같은 Neon, 같은 Upstash에 붙는다. 그래서 Render에 넣는 Neon·Upstash 값은 로컬 `application-local.yml`과 같다.

알고 있어야 할 것:

- **스키마**: 로컬·운영 모두 `ddl-auto: validate`이며, Flyway(`db/migration/V*.sql`)가 서버 기동 시 새 마이그레이션을 자동 적용한다. 자세한 건 6장.
- **데이터**: 로컬에서 만든 여행·계정이 운영에도 보인다. 로컬에서 지우면 운영에서도 지워진다. 실제로 쓰는 여행으로 삭제·강퇴 테스트를 하지 않는다.
- **Redis**: 로그인 상태, OAuth state, API 일일 할당량(`QUOTA_*`)이 공유된다. 로컬에서 장소 검색을 많이 하면 운영 할당량도 같이 줄어든다.
- **JWT**: 운영 `JWT_SECRET_KEY`는 로컬 값과 다르게 둔다. 그러면 로컬 토큰은 운영에서 통하지 않는다.

---

## 3. 키는 어디에 넣나

| 넣는 곳 | 넣는 것 | 읽는 쪽 |
| --- | --- | --- |
| GitHub Secrets / Variables | Render·Vercel 배포 토큰만 | GitHub Actions |
| Render 환경변수 | DB, Redis, JWT, OAuth, 메일, 서버용 지도 키 | 실행 중인 백엔드 |
| Vercel 환경변수 | `NEXT_PUBLIC_*` 공개 값만 | 프론트 빌드 |

규칙:

- DB 주소, OAuth Client Secret, JWT 키는 GitHub Secrets에 넣지 않는다. 배포 워크플로가 쓰지 않는 값이라 넣어도 앱에 전달되지 않는다.
- `NEXT_PUBLIC_`로 시작하는 값은 브라우저에 그대로 보인다. 비밀값은 절대 여기에 넣지 않는다.

---

## 4. 처음 한 번 설정

### 4-1. Neon

로컬에서 이미 쓰고 있는 Neon 프로젝트를 그대로 쓴다. 새로 만들지 않는다.

새로 만들어야 하는 경우에만:

1. 리전 `ap-southeast-1 (Singapore)`로 생성
2. 서버를 처음 띄우면 Flyway(`V1__init.sql`~최신)가 테이블과 인덱스를 자동으로 생성한다. 별도 수동 초기화 SQL 실행은 필요 없다.

### 4-2. Render (백엔드)

1. New → Web Service → GitHub 저장소 연결
2. 설정

   | 항목 | 값 |
   | --- | --- |
   | Language | Docker |
   | Root Directory | `backend` |
   | Dockerfile Path | `./Dockerfile` |
   | Region | Singapore |
   | Health Check Path | `/api/health` |
   | Auto-Deploy | Off (배포는 Actions 버튼으로만) |

3. 환경변수

   | 키 | 값 |
   | --- | --- |
   | `SPRING_PROFILES_ACTIVE` | `prod` |
   | `SPRING_DATASOURCE_URL` | `jdbc:postgresql://<neon-host>/<db>?sslmode=require` |
   | `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | Neon 계정 (로컬과 같음) |
   | `SPRING_DATA_REDIS_HOST`, `_PORT`, `_USERNAME`, `_PASSWORD` | Upstash (로컬과 같음) |
   | `SPRING_DATA_REDIS_SSL_ENABLED` | `true` |
   | `JWT_SECRET_KEY` | 로컬과 다른 값. `openssl rand -base64 48` |
   | `APP_FRONTEND_URL` | Vercel 주소 (예: `https://wandermap.vercel.app`) |
   | `APP_BACKEND_URL` | Render 주소 (예: `https://wandermap-api.onrender.com`) |
   | `CORS_ALLOWED_ORIGINS` | Vercel 주소 (예: `https://wandermap.vercel.app`, 로컬 포함 시 쉼표로 구분) |
   | `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET` | Google |
   | `OAUTH_KAKAO_CLIENT_ID`, `OAUTH_KAKAO_CLIENT_SECRET` | 카카오 |
   | `OAUTH_NAVER_CLIENT_ID`, `OAUTH_NAVER_CLIENT_SECRET` | 네이버 |
   | `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_FROM` | SMTP |
   | `GOOGLE_MAPS_API_KEY` | 서버용 키 (Places API (New)만 허용) |
   | `QUOTA_*` | 선택. 기본값 있음 |

   - Neon 화면에 나오는 `postgresql://user:pw@host/db` 문자열을 그대로 넣지 않는다. 앞에 `jdbc:`를 붙이고, 사용자와 비밀번호는 빼서 아래 두 변수에 따로 넣는다.
   - `SQL_INIT_MODE`는 넣지 않는다 (기본 `never`). `always`면 데모 데이터가 공용 DB에 들어간다.

4. 서비스 ID 복사: 대시보드 주소 `dashboard.render.com/web/srv-...`의 `srv-...`
5. Account Settings → API Keys에서 API 키 발급

참고: Render 무료 인스턴스는 잠들 수 있다 (7장).

### 4-3. Vercel (프론트)

1. Add New → Project → GitHub 저장소 Import
2. Root Directory `frontend`, Framework는 Next.js (자동 인식)
3. 환경변수 (Production)

   | 키 | 값 |
   | --- | --- |
   | `NEXT_PUBLIC_API_URL` | Render 주소 |
   | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | 브라우저용 키 (리퍼러를 Vercel 도메인으로 제한, Maps JavaScript API만 허용) |
   | `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Cloudinary |
   | `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Cloudinary |

4. `frontend/vercel.json`이 main 자동 배포를 꺼 둔다 (`git.deploymentEnabled.main = false`). 다른 브랜치의 미리보기 배포는 그대로 생긴다.
5. 값 세 개 확보
   - `VERCEL_TOKEN`: Account Settings → Tokens
   - `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID`: Project Settings → General 하단, 또는 `npx vercel link` 후 생기는 `.vercel/project.json`

### 4-4. GitHub

Settings → Secrets and variables → Actions

| 종류 | 이름 | 값 |
| --- | --- | --- |
| Secret | `RENDER_API_KEY` | 4-2의 5 |
| Secret | `RENDER_SERVICE_ID` | 4-2의 4 (`srv-...`) |
| Secret | `VERCEL_TOKEN` | 4-3의 5 |
| Secret | `VERCEL_ORG_ID` | 4-3의 5 |
| Secret | `VERCEL_PROJECT_ID` | 4-3의 5 |
| Variable | `BACKEND_URL` | Render 주소 (헬스 체크용) |

선택: Settings → Environments → production에서 Required reviewers를 켜면 배포 직전에 승인 단계가 하나 더 생긴다.

### 4-5. 외부 콘솔

- Google / 카카오 / 네이버: 운영 콜백 주소 등록 `{APP_BACKEND_URL}/api/auth/oauth/{provider}/callback` (자세한 건 `oauth_and_mail_setup_guide.md`)
- Google Cloud: 브라우저 키와 서버 키를 분리하고, API별 일일 할당량과 예산 알림을 건다

---

## 5. 평소 배포

1. 작업 후 `git push` → CI 자동 실행
2. Actions 탭에서 CI가 초록색인지 확인
3. Actions → Deploy → Run workflow (브랜치 `main`, 대상 선택)
4. Summary에서 커밋과 URL 확인

---

## 6. 스키마를 바꿀 때

로컬·운영 모두 `ddl-auto: validate`이고, **Flyway**(`backend/src/main/resources/db/migration/`)가 스키마 버전을 관리한다. 기존 Neon DB에는 `baseline-on-migrate: true` (`baseline-version: 1`)가 켜져 있어 `V1__init.sql`은 건너뛰고 `V2`부터 자동 적용된다.

순서는 이렇다.

1. 엔티티를 바꾸고 `db/migration/V{다음번호}__{설명}.sql` 파일을 추가한다. (예: `V3__destinations.sql`)
   - 이미 적용된 `V1`, `V2` 파일은 수정하지 않는다 (체크섬 불일치 오류 발생).
2. 로컬 서버를 띄우면 Flyway가 새 마이그레이션을 공용 Neon에 자동 적용하고, Hibernate `validate`가 엔티티 일치를 확인한다.
3. `git push` → CI의 `Schema` 작업이 빈 PostgreSQL 18에 `V1`부터 최신까지 전부 적용해 보고 엔티티와 대조한다.
4. Deploy를 실행한다. 이미 공용 Neon에 적용된 버전은 Flyway가 건너뛰고, 미적용 버전이 있다면 Render 기동 시 자동 적용된다.

주의:
- 새 컬럼에는 가능하면 `DEFAULT`를 준다. 로컬에서 마이그레이션이 먼저 적용되고 운영엔 아직 옛 코드가 도는 동안에도 운영 INSERT가 깨지지 않는다.
- 컬럼 삭제·이름 변경은 옛 운영 코드가 그 컬럼을 참조할 수 있으므로, 코드를 먼저 배포한 뒤 다음 버전 마이그레이션에서 지운다.
- 로컬에서 실험 브랜치용 마이그레이션을 띄우면 공용 Neon의 `flyway_schema_history`에도 남는다. 실험 브랜치에서는 마이그레이션을 함부로 실행하지 않는다.

---

## 7. 무료 티어라서 생기는 제약

구체적인 한도 숫자는 플랜 정책에 따라 바뀌므로 각 서비스 대시보드에서 확인한다. 여기서는 WanderMap에 영향을 주는 것만 적는다.

| 서비스 | 제약 | WanderMap에서 보이는 모습 / 대응 |
| --- | --- | --- |
| Render | 한동안 요청이 없으면 인스턴스가 잠든다 | 오랜만의 첫 접속이 수십 초 걸린다. 알려진 제약으로 둔다 |
| Neon | 쉬면 컴퓨트가 멈추고, 저장 용량 한도가 있다 | 첫 쿼리가 약간 느리다. 사진은 DB가 아니라 Cloudinary에 둔다 |
| Upstash | 월간 명령 수 한도가 있다 | 실시간 반영 폴링(`/revision`, 5초 간격)이 Redis를 가장 많이 쓴다. 탭이 보일 때만 폴링하는 규칙을 지킨다. 한도에 가까워지면 간격을 늘린다 |
| Vercel | Hobby 플랜은 비상업 용도 | 개인 프로젝트라 해당 없음 |
| Google Maps / Places | 무료 크레딧을 넘으면 과금 | 서버 `QUOTA_*`로 일일 호출 수를 막고, Google Cloud에 예산 알림을 건다 |
| Cloudinary | 저장·전송량 한도 | 업로드 시 이미지 크기를 줄여서 올린다 |

누구나 접속할 수 있으므로 비용이 생길 수 있는 곳(Google API)은 반드시 일일 한도와 예산 알림을 걸어 둔다. 다른 서비스는 결제 수단을 등록하지 않았다면 대부분 한도에서 멈출 뿐 과금되지 않는다. 결제 수단을 등록한 서비스가 있으면 그 서비스도 예산 알림을 건다.
