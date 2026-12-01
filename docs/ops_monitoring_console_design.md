# WanderMap 서버 모니터링 · 운영 콘솔 (`/ops`) 설계서

> 상태: **설계 완료 (추후 구현 예정)**  
> 전제: 현재 Vercel/Render 배포 및 CI/CD 구축 전 단계이며, 로컬(`localhost:3000` ↔ `localhost:8080`)에서 즉시 동작·테스트 가능하고 배포 시 환경변수 주입만으로 운영 전환할 수 있도록 설계한다.

---

## 1. 전체 아키텍처 & 3겹 보안 흐름

```mermaid
flowchart LR
    subgraph Browser ["브라우저 (내 기기만)"]
        UI["/ops 다크 콘솔 UI\n(로그 · 메트릭 · 에러 그룹)"]
    end

    subgraph NextServer ["Next.js 16 서버 (로컬 / 추후 Vercel)"]
        Proxy["proxy.ts (1차 세션 차단)"]
        RH["/api/ops/** Route Handlers\n(2차 세션 검증 + HMAC 서명)"]
        WA["SimpleWebAuthn\n(패스키 등록 · 로그인)"]
    end

    subgraph Spring ["Spring Boot 4.1.1 (로컬 / 추후 Render)"]
        OpsChain["SecurityFilterChain @Order(1)\n/internal/ops/** HMAC + 60초 검증\n(CORS 미허용)"]
        ReqFilter["RequestIdMdcFilter\n(MDC requestId + X-Request-Id)"]
        Ring["Logback 링버퍼 Appender\n(최근 2,000줄 + 민감정보 마스킹)"]
        Act["Actuator + Health\n(JVM · HikariCP · Redis · DB)"]
        OpsStore["Upstash Redis\n(패스키 공개키 · 챌린지 · 세션)"]
    end

    UI -->|"httpOnly Secure Cookie"| Proxy
    Proxy --> RH
    UI -->|"WebAuthn (Windows Hello / 지문)"| WA
    RH -->|"X-Ops-Timestamp + X-Ops-Signature"| OpsChain
    WA -->|"HMAC 내부 호출"| OpsChain
    OpsChain --> Ring
    OpsChain --> Act
    OpsChain --> OpsStore
    ReqFilter -.->|"모든 요청 추적"| Ring
```

### 핵심 설계 결정

1. **로컬 우선 + 운영 전환 무수정 설계**
   - `localhost`는 브라우저가 WebAuthn Secure Context로 인정하므로 패스키(Windows Hello / PIN / 스마트폰 패스키)까지 로컬에서 검증 가능하다.
   - 추후 Render 배포 시 `RENDER_GIT_COMMIT` / `RENDER_SERVICE_ID` / `RENDER_API_KEY` 환경변수만 주입하면 배포 커밋 SHA·배포 마커·플랫폼 상태가 자동 활성화된다.
2. **패스키 저장소 단순화**
   - Next.js에 `@upstash/redis` REST 키를 별도 추가하지 않고, Spring에 이미 연결된 Upstash `StringRedisTemplate`(+ 인메모리 폴백)을 HMAC 보호 경로 `/internal/ops/webauthn/**`로 재사용한다.
   - 프론트엔드 서버 환경변수는 `OPS_HMAC_SECRET`, `OPS_SESSION_SECRET`, `OPS_SETUP_TOKEN` 3개만 필요하다.
3. **3겹 보안 구조**
   - **1겹 (브라우저 ↔ Next.js)**: `SimpleWebAuthn` 패스키 인증 + 최초 1회 셋업 토큰(`OPS_SETUP_TOKEN`) + `httpOnly · SameSite=Strict` 세션 쿠키(8시간 절대 만료, 30분 무활동 만료) + `proxy.ts` 및 각 Route Handler **이중 검증** (CVE-2025-29927 대응).
   - **2겹 (Next.js ↔ Spring)**: `X-Ops-Timestamp` + `HMAC-SHA256(secret, timestamp + "\n" + method + "\n" + path)` 서명, 60초 초과 시 리플레이 차단, `/internal/ops/**` 전용 `@Order(1)` `SecurityFilterChain` (CORS 미허용).
   - **3겹 (로그 데이터 마스킹)**: Logback 링버퍼 적재 전 `Authorization: Bearer ...`, JWT 문자열, `refreshToken`, 6자리 `OTP` 코드, 비밀번호 재설정 `token`, 이메일 일부를 정규식으로 자동 마스킹.

---

## 2. 패스키 인증 및 로그 조회 시퀀스

```mermaid
sequenceDiagram
    participant Dev as 개발자 브라우저
    participant Next as Next.js (/ops & /api/ops)
    participant Spring as Spring (/internal/ops)
    participant Redis as Upstash Redis

    Note over Dev,Redis: 최초 1회 기기 등록 (셋업 토큰)
    Dev->>Next: POST /api/ops/auth/register/options (setupToken)
    Next->>Spring: HMAC 검증 + 챌린지 저장 요청
    Spring->>Redis: ops:webauthn:challenge:{id} (TTL 5분)
    Next-->>Dev: WebAuthn 등록 옵션
    Dev->>Dev: Windows Hello / 지문 서명
    Dev->>Next: POST /api/ops/auth/register/verify
    Next->>Spring: 공개키 저장 요청 (HMAC)
    Spring->>Redis: ops:webauthn:cred:{credId} 저장
    Next-->>Dev: httpOnly 세션 쿠키 발급

    Note over Dev,Redis: 실시간 로그 폴링 (2~3초 주기)
    Dev->>Next: GET /api/ops/logs?after=120&level=ERROR
    Next->>Next: 세션 쿠키 검증 (proxy.ts + Route Handler)
    Next->>Spring: GET /internal/ops/logs?after=120 (HMAC 서명)
    Spring-->>Next: 마스킹된 구조화 로그 + lastSeq
    Next-->>Dev: 콘솔 렌더링 + 에러 그룹 집계
```

---

## 3. 단계별 구현 계획 (Phase 1 → 2 → 3)

### Phase 1: 백엔드 관측 기반 + HMAC 보안 + `/ops` 로그 콘솔 MVP
> 목표: 로컬 `/ops`에서 실시간 로그·서버 상태·JVM/DB/Redis 메트릭 확인

#### Backend (`backend/`)
- `backend/build.gradle`: `org.springframework.boot:spring-boot-starter-actuator` 추가
- `application.yml`, `application-local.yml`, `application-prod.yml`:
  - `management.endpoints.web.base-path=/internal/ops/actuator` 및 `health`, `metrics`, `info`만 노출
  - `app.ops.hmac-secret`, `app.ops.git-commit` 설정
  - 운영(`application-prod.yml`)에는 `logging.structured.format.console: ecs` 적용
- `global/ops/RequestIdMdcFilter.java`: 매 요청마다 짧은 `requestId`를 `MDC`에 넣고 응답 헤더 `X-Request-Id`로 반환 (`finally`에서 `MDC.clear()`)
- `global/ops/LogMaskingUtils.java`: `Bearer <jwt>`, `eyJ...`, `refreshToken`, 6자리 OTP, 비밀번호 재설정 `token`, 이메일 주소 부분 마스킹
- `global/ops/InMemoryLogRingBuffer.java` & `OpsRingBufferAppender.java` & `logback-spring.xml`:
  - 최근 `2,000`줄 고정 크기 링버퍼 (`AtomicLong seq` 단조 증가, Render 512MB RAM 고려)
  - 구조화 필드: `{ seq, timestamp, level, logger, thread, requestId, message, exceptionClass, stackFrames[] }`
- `global/ops/OpsHmacAuthFilter.java`: `/internal/ops/**` 전용 `OncePerRequestFilter` (`X-Ops-Timestamp` 60초 검증 + `HmacSHA256` 상수시간 비교 `MessageDigest.isEqual`)
- `global/config/SecurityConfig.java`:
  - `@Bean @Order(1) SecurityFilterChain opsFilterChain(...)`: `securityMatcher("/internal/ops/**")`, CORS 비활성화, `OpsHmacAuthFilter` 등록, 미인증 시 401
  - 기존 `securityFilterChain`에 `@Order(2)` 부여
- `global/ops/OpsController.java` & `OpsMetricsService.java`:
  - `GET /internal/ops/logs?after={seq}&limit=200&level=&logger=&requestId=&q=`
  - `GET /internal/ops/status`: 업타임, 프로파일, `gitCommit`, JVM 힙, HikariCP 커넥션, Neon DB `SELECT 1` 지연(ms), Upstash Redis `PING` 지연(ms), 최근 에러 카운트

#### Frontend (`frontend/`)
- `lib/ops-hmac.ts` (`server-only`): HMAC 헤더 생성 및 `/internal/ops/**` 호출 헬퍼 (Render 슬립/타임아웃 시 `WAKING` 반환)
- `app/api/ops/status/route.ts`, `app/api/ops/logs/route.ts`: 서버 사이드 프록시 Route Handler
- `app/ops/page.tsx`, `components/ops/ops-console.tsx`:
  - 다크 모드 전용 개발자 콘솔 (`WorkspaceAppShell` 사이드바 미노출)
  - 상단 상태 바(`RUNNING`/`WAKING`/`OFFLINE`, 프로파일·커밋, JVM 힙, DB/Redis 지연)
  - 실시간 로그 뷰어(2~3초 `?after=seq` 폴링, 레벨 필터, 로거/텍스트/`requestId` 필터, 스크롤 업 시 자동 스크롤 일시정지 + `"새 로그 N줄 ↓"`, 스택트레이스 `com.wandermap` 프레임 강조)

---

### Phase 2: 패스키(WebAuthn) 1겹 보안 & 기기 화이트리스트
> 목표: 등록된 내 기기(Windows Hello / 지문 / Face ID)로만 `/ops` 접근 허용

#### Backend (`backend/`)
- `global/ops/OpsWebAuthnStore.java` & `/internal/ops/webauthn/**`:
  - `ops:webauthn:creds` (Hash: `credentialId` → `{ publicKey, counter, transports, deviceName, createdAt, lastUsedAt }`)
  - `ops:webauthn:challenge:{id}` (TTL 5분)
  - `ops:session:{sessionId}` (TTL 30분 슬라이딩, 절대 만료 8시간)

#### Frontend (`frontend/`)
- 패키지: `@simplewebauthn/server`, `@simplewebauthn/browser`
- `lib/ops-session.ts`: `httpOnly`, `Secure`(운영), `SameSite=Strict` 쿠키 서명/검증 + Redis 세션 확인
- `frontend/proxy.ts` (Next.js 16 미들웨어 규약): `/ops`, `/api/ops/**` 1차 세션 차단
- `app/api/ops/auth/**`: `register/options`, `register/verify`, `login/options`, `login/verify`, `logout`, `devices`
  - 등록 기기 0개일 때만 `OPS_SETUP_TOKEN`으로 최초 기기 등록 허용
  - 이후 기기 추가·삭제는 로그인된 패스키 세션에서만 허용
- `app/ops/login/page.tsx`: 패스키 로그인 + 최초 기기 등록 화면

---

### Phase 3: 개발자 UX 고도화
- **에러 그룹 패널**: `(exceptionClass + 첫 com.wandermap 프레임)` 지문별 그룹핑(발생 횟수, 최초/최근 시각)
- **실시간 스파크라인**: 힙 메모리, HTTP p95 지연, 5xx 비율, HikariCP 활성 커넥션 추이(최근 30분 인메모리 시계열)
- **키보드 단축키**: `/` 검색 포커스, `Space` 폴링 일시정지/재개, `⌘K`/`Ctrl+K` 빠른 필터 팔레트
- **추후 배포 확장**: `RENDER_API_KEY` 설정 시 Render 배포 이벤트/플랫폼 로그를 타임라인 마커로 자동 표시

---

## 4. 검증 체크리스트 (구현 시 수행)

- `cd backend; ./gradlew compileJava` 및 `cd frontend; pnpm exec tsc --noEmit` 통과
- 브라우저에서 `http://localhost:8080/internal/ops/logs` 직접 호출 시 `401 Unauthorized` 확인
- `/ops`에서 실시간 로그, `X-Request-Id` 추적, 민감정보(JWT/OTP/이메일) 마스킹 확인
- 미로그인 상태에서 `/ops` → `/ops/login` 리다이렉트 및 `/api/ops/logs` `401` 확인
- `localhost`에서 Windows Hello/PIN으로 최초 패스키 등록 → 로그아웃 → 패스키 재로그인 확인
