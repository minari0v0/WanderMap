# 🚀 WanderMap 배포 및 CI/CD 가이드

> **최근 수정일**: 2026-12-14
> **구성**: GitHub Actions 자동 CI + CI 통과 커밋만 버튼으로 배포(Render · Vercel)

---

## 📌 1. 전체 구조 (무료 티어)

```mermaid
graph TD
    subgraph "자동 CI (모든 브랜치 push)"
        Push[git push] --> CI_FE[Frontend: 타입 체크 + 빌드]
        Push --> CI_BE[Backend: Gradle 테스트]
        Push --> CI_SC[Schema: schema.sql ↔ 엔티티 검증]
    end

    subgraph "수동 배포 (Actions > Deploy > Run workflow)"
        Btn[버튼 클릭] --> Verify{main 최신 커밋의<br/>CI 통과?}
        Verify -- 아니오 --> Stop[배포 중단]
        Verify -- 예 --> BE[Render 배포 → live 대기 → /api/health]
        BE --> FE[Vercel 빌드 → 운영 배포]
    end

    subgraph "데이터 인프라 (모두 싱가포르 리전 권장)"
        Render --> Neon[(Neon PostgreSQL)]
        Render -.-> Upstash[(Upstash Redis)]
    end
```

| 영역 | 서비스 | 비고 |
| :--- | :--- | :--- |
| Database | Neon | Serverless PostgreSQL. 리전 `ap-southeast-1 (Singapore)` |
| Cache | Upstash Redis | 가능하면 Neon과 같은 리전 |
| Backend | Render (Docker) | `backend/Dockerfile`을 Render가 서버에서 빌드. **로컬에 Docker 설치 불필요** |
| Frontend | Vercel | GitHub Actions에서 Vercel CLI로 빌드·배포 |
| CI/CD | GitHub Actions | `.github/workflows/ci.yml`, `.github/workflows/deploy.yml` |

> [!IMPORTANT]
> 리전을 맞추지 않으면 API 요청마다 쿼리가 대륙을 오가며 느려진다. Render 서비스, Neon, Upstash를 모두 싱가포르로 생성한다.

---

## 📌 2. 워크플로 동작

### CI (`.github/workflows/ci.yml`)
- **언제**: 모든 브랜치에 push할 때 자동 실행 (같은 저장소 브랜치의 PR에도 결과가 체크로 표시됨)
- **작업 3개**
  1. **Frontend**: `pnpm install --frozen-lockfile` → `tsc --noEmit` → `pnpm build`
  2. **Backend**: `./gradlew test` (H2 인메모리, Redis 없이 실행)
  3. **Schema**: 빈 PostgreSQL 18에 `schema.sql` 적용 → 운영과 같은 `ddl-auto=validate`로 컨텍스트 기동 (`SchemaValidationTest`)
     - 엔티티에 컬럼을 추가하고 `schema.sql`을 빠뜨리면 여기서 실패한다. 운영 기동 실패를 배포 전에 잡는 장치

### Deploy (`.github/workflows/deploy.yml`)
- **언제**: GitHub → **Actions** → **Deploy** → **Run workflow** (브랜치는 `main`, 대상은 `all` / `backend` / `frontend`)
- **순서**
  1. `main` 브랜치가 아니면 중단
  2. main 최신 커밋의 CI 결과를 조회해서 **성공이 아니면 중단** (실행 중, 실패, 취소, 기록 없음 모두 중단)
  3. **Backend**: Render API로 그 커밋을 배포 → 상태가 `live`가 될 때까지 대기 → `/api/health` 확인
  4. **Frontend**: 백엔드가 성공(또는 이번에 건너뜀)한 경우에만 Vercel CLI로 같은 커밋을 빌드해 운영 배포
- 결과는 실행 화면의 Summary에 커밋 해시와 배포 URL로 남는다

---

## 📌 3. 최초 1회 설정

### Step 1. Neon (DB)
1. 프로젝트 생성: 리전 `ap-southeast-1 (Singapore)`
2. **SQL Editor**에서 `backend/src/main/resources/schema.sql`을 실행한다
   > [!WARNING]
   > `schema.sql` 맨 아래 **"초기 데모용 데이터 적재"** 블록(테스트 사용자 `test@wandermap.io`, 초대코드 `demo-invite-code-1`인 데모 여행)은 로컬 개발용이다. **운영에서는 그 블록을 빼고 실행한다.**
3. 접속 정보(JDBC URL, 사용자, 비밀번호)는 Render 환경변수에만 넣는다. **`application.yml`에 직접 적지 않는다.**

### Step 2. Render (Backend)
1. **New → Web Service** → GitHub 저장소 연결
2. 설정
   - **Language**: Docker
   - **Root Directory**: `backend`
   - **Dockerfile Path**: `./Dockerfile`
   - **Region**: Singapore
   - **Health Check Path**: `/api/health`
   - **Auto-Deploy**: **Off** (배포는 GitHub Actions 버튼으로만 한다)
3. 환경변수 (Environment)

| 키 | 값 / 설명 |
| --- | --- |
| `SPRING_PROFILES_ACTIVE` | `prod` |
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://<neon-host>/neondb?sslmode=require` |
| `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | Neon 접속 정보 |
| `SPRING_DATA_REDIS_HOST` / `_PORT` / `_USERNAME` / `_PASSWORD` | Upstash 접속 정보 |
| `SPRING_DATA_REDIS_SSL_ENABLED` | `true` (Upstash) |
| `JWT_SECRET_KEY` | 32바이트 이상. `openssl rand -base64 48`로 생성 |
| `APP_FRONTEND_URL` | Vercel 운영 도메인 (예: `https://wandermap.vercel.app`) |
| `APP_BACKEND_URL` | Render 서비스 주소 (예: `https://wandermap-api.onrender.com`) |
| `OAUTH_GOOGLE_CLIENT_ID` / `_SECRET` | Google OAuth |
| `OAUTH_KAKAO_CLIENT_ID` / `_SECRET` | 카카오 OAuth |
| `OAUTH_NAVER_CLIENT_ID` / `_SECRET` | 네이버 OAuth |
| `MAIL_HOST` / `MAIL_PORT` / `MAIL_USERNAME` / `MAIL_PASSWORD` / `MAIL_FROM` | SMTP |
| `GOOGLE_MAPS_API_KEY` | **서버용** 키 (Places API (New)만 허용) |
| `QUOTA_*` | 선택. 기본값 있음 |

4. **Service ID**를 복사해 둔다: 서비스 대시보드 주소(`dashboard.render.com/web/srv-...`)의 `srv-...` 부분
5. **Account Settings → API Keys**에서 API 키를 발급해 둔다

> [!NOTE]
> Render 무료 인스턴스는 일정 시간 요청이 없으면 잠들고, 첫 요청 때 Spring Boot가 다시 뜨느라 수십 초가 걸린다. 알려진 제약으로 두고, 불편해지면 유료 인스턴스나 다른 방법을 검토한다.

### Step 3. Vercel (Frontend)
1. **Add New → Project** → GitHub 저장소 Import
2. 설정
   - **Root Directory**: `frontend`
   - Framework: Next.js (자동 인식)
3. 환경변수 (Production)

| 키 | 값 / 설명 |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Render 서비스 주소 |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | **브라우저용** 키 (리퍼러를 Vercel 도메인으로 제한, Maps JavaScript API만 허용) |
| `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` | Cloudinary |
| `NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET` | Cloudinary |

4. `frontend/vercel.json`이 **main 브랜치 자동 배포를 꺼 둔다** (`git.deploymentEnabled.main = false`). 다른 브랜치 push 시 미리보기 배포는 그대로 생성된다
5. 값 3개를 확보한다
   - **VERCEL_TOKEN**: Account Settings → Tokens에서 발급
   - **VERCEL_ORG_ID**, **VERCEL_PROJECT_ID**: Project Settings → General 하단, 또는 로컬에서 `npx vercel link` 후 생성되는 `.vercel/project.json`

### Step 4. GitHub 저장소 설정
**Settings → Secrets and variables → Actions**

| 종류 | 이름 | 값 |
| --- | --- | --- |
| Secret | `RENDER_API_KEY` | Step 2-5 |
| Secret | `RENDER_SERVICE_ID` | Step 2-4 (`srv-...`) |
| Secret | `VERCEL_TOKEN` | Step 3-5 |
| Secret | `VERCEL_ORG_ID` | Step 3-5 |
| Secret | `VERCEL_PROJECT_ID` | Step 3-5 |
| Variable | `BACKEND_URL` | Render 서비스 주소 (헬스 체크용) |

선택: **Settings → Environments → production**에서 "Required reviewers"를 켜면 배포 직전에 한 번 더 승인 버튼이 생긴다.

### Step 5. 외부 콘솔
- **Google / 카카오 / 네이버 개발자 콘솔**: 운영 OAuth 콜백 주소 등록 (`{APP_BACKEND_URL}/api/auth/oauth/{provider}/callback`)
- **Google Cloud**: 브라우저 키와 서버 키 분리, API별 일일 할당량과 예산 알림 설정

---

## 📌 4. 평소 배포 흐름

1. 작업 후 `git push` → Actions 탭에서 **CI**가 자동 실행
2. CI가 초록불인지 확인
3. **Actions → Deploy → Run workflow** (브랜치 `main`, 대상 선택) 클릭
4. Summary에서 배포된 커밋과 URL 확인

### 스키마를 바꿀 때
`ddl-auto: validate` 환경이므로 엔티티를 바꾸면:
1. `schema.sql`에도 반영한다 (빠뜨리면 CI의 Schema 작업이 실패한다)
2. **배포 전에** 운영 Neon에서 `ALTER TABLE` 등 변경 SQL을 직접 실행한다
3. 그다음 Deploy를 실행한다

> 2번을 자동화하려면 Flyway를 도입한다 (`future_implementations.md` P4).
