# WanderMap OAuth 3사(구글·네이버·카카오) & 메일(SMTP) 발급 및 설정 가이드

로컬(`local`)과 운영(`prod`) 모두 동일한 코드로 동작하며, **백엔드 프로파일 및 환경변수만으로 자동 분기**됩니다.  
프론트엔드에는 별도의 OAuth/SMTP 시크릿 환경변수가 필요하지 않습니다(기존 `NEXT_PUBLIC_API_URL`만 사용).

---

## 1. Redirect URI(콜백 URL) 한눈에 보기

각 제공자 콘솔에 아래 Redirect URI를 등록합니다.  
로컬에서 쓰던 앱 키를 운영에서도 그대로 쓰려면 **로컬 URI와 운영 URI를 둘 다 등록**해 두면 됩니다.

| 제공자 | 로컬 Redirect URI | 운영 Redirect URI |
|---|---|---|
| **Google** | `http://localhost:8080/api/auth/oauth/google/callback` | `https://<백엔드-도메인>/api/auth/oauth/google/callback` |
| **Kakao** | `http://localhost:8080/api/auth/oauth/kakao/callback` | `https://<백엔드-도메인>/api/auth/oauth/kakao/callback` |
| **Naver** | `http://localhost:8080/api/auth/oauth/naver/callback` | `https://<백엔드-도메인>/api/auth/oauth/naver/callback` |

---

## 2. 제공자별 API 키 발급 방법 (단계별)

### ① Google OAuth 2.0 발급 방법

1. **Google Cloud Console 접속**: https://console.cloud.google.com/
2. 상단 프로젝트 선택 드롭다운 → **새 프로젝트** 생성 (예: `WanderMap`) 후 해당 프로젝트 선택
3. 좌측 메뉴 **API 및 서비스 → OAuth 동의 화면** (또는 **Google Auth Platform → 시작하기**) 이동
   - 앱 이름: `WanderMap`
   - 사용자 지원 이메일 / 개발자 연락처 이메일 입력
   - 대상(User Type): **외부(External)** 선택 후 생성
4. **대상(Audience)** 메뉴에서 **테스트 사용자(Test users)** 에 본인 Google 계정 추가
   - *(앱이 "테스트" 상태일 때는 여기에 등록된 구글 계정만 로그인 가능. 추후 운영 공개 시 "프로덕션 게시" 버튼 클릭)*
5. 좌측 메뉴 **클라이언트(Clients)** (또는 **사용자 인증 정보 → + 사용자 인증 정보 만들기 → OAuth 클라이언트 ID**) 클릭
   - 애플리케이션 유형: **웹 애플리케이션**
   - 이름: `WanderMap Web`
   - **승인된 자바스크립트 원본(Authorized JavaScript origins)**:
     - `http://localhost:3000`
     - *(운영 추가 시)* `https://<프론트엔드-도메인>`
   - **승인된 리디렉션 URI(Authorized redirect URIs)**:
     - `http://localhost:8080/api/auth/oauth/google/callback`
     - *(운영 추가 시)* `https://<백엔드-도메인>/api/auth/oauth/google/callback`
6. **만들기** 클릭 후 팝업에 표시되는 값 복사:
   - **클라이언트 ID** → `app.oauth.google.client-id` (`OAUTH_GOOGLE_CLIENT_ID`)
   - **클라이언트 보안 비밀번호** → `app.oauth.google.client-secret` (`OAUTH_GOOGLE_CLIENT_SECRET`)

---

### ② Kakao OAuth 2.0 발급 방법

1. **Kakao Developers 접속**: https://developers.kakao.com/ → 카카오 계정 로그인
2. 상단 **내 애플리케이션 → 애플리케이션 추가하기**
   - 앱 이름: `WanderMap`, 회사명: 개인/팀명 입력 후 저장
3. 생성된 앱 클릭 → 좌측 **앱 설정 → 앱 키** 메뉴 이동
   - **REST API 키** 복사 → `app.oauth.kakao.client-id` (`OAUTH_KAKAO_CLIENT_ID`)
   - *(주의: JavaScript 키나 Admin 키가 아니라 **REST API 키**를 사용합니다)*
4. 좌측 **제품 설정 → 카카오 로그인** 이동
   - **활성화 설정** 상태: **ON**으로 변경
   - 하단 **Redirect URI** → **Redirect URI 등록**:
     - `http://localhost:8080/api/auth/oauth/kakao/callback`
     - *(운영 추가 시)* `https://<백엔드-도메인>/api/auth/oauth/kakao/callback`
5. 좌측 **제품 설정 → 카카오 로그인 → 동의항목** 이동
   - **닉네임**: 필수 동의 또는 선택 동의 설정
   - **프로필 사진**: 선택 동의 설정
   - **카카오계정(이메일)**:
     - 일반 앱에서는 비활성화되어 있으며, 좌측 **앱 설정 → 비즈니스 → 개인 개발자 비즈 앱 전환**을 하면 사업자등록번호 없이도 이메일 동의항목을 활성화할 수 있습니다.
     - *(이메일을 활성화하지 않아도 WanderMap은 `/signup/social` 화면에서 사용자가 이메일을 직접 입력해 가입할 수 있도록 폴백을 지원합니다.)*
6. *(선택)* 좌측 **제품 설정 → 카카오 로그인 → 보안** 이동
   - **Client Secret** 코드 생성 및 **활성화 상태: 사용함**으로 설정한 경우에만 해당 코드를 `app.oauth.kakao.client-secret` (`OAUTH_KAKAO_CLIENT_SECRET`)에 입력합니다.
   - 사용하지 않음 상태라면 `client-secret`은 빈 값(`""`)으로 두면 됩니다.

---

### ③ Naver OAuth 2.0 발급 방법

1. **Naver Developers 접속**: https://developers.naver.com/ → 네이버 로그인
2. 상단 **Application → 애플리케이션 등록** 클릭
3. **애플리케이션 이름**: `WanderMap` 입력
4. **사용 API**: **네이버 로그인** 선택
   - 제공 정보 선택(필수/추가 체크):
     - **이메일 주소** (필수 권장)
     - **별명** (필수 권장)
     - **프로필 사진** (선택)
5. **로그인 오픈 API 서비스 환경** → **PC 웹** 추가
   - **서비스 URL**: `http://localhost:3000`
   - **네이버 로그인 Callback URL**: `http://localhost:8080/api/auth/oauth/naver/callback`
   - *(운영 추가 시 Callback URL 항목에 `+` 버튼으로 운영 콜백 URL 추가 가능)*
6. **등록하기** 클릭 후 **내 애플리케이션 → 개요**에서 값 복사:
   - **Client ID** → `app.oauth.naver.client-id` (`OAUTH_NAVER_CLIENT_ID`)
   - **Client Secret** → `app.oauth.naver.client-secret` (`OAUTH_NAVER_CLIENT_SECRET`)
7. **테스트 계정 확인**:
   - 검수 승인 전("개발 중" 상태)에는 애플리케이션을 등록한 관리자 계정과 **멤버관리** 탭에 추가한 네이버 아이디만 로그인할 수 있습니다.
   - 실제 일반 사용자에게 공개할 때 **네아로 검수 요청**을 진행합니다.

---

## 3. 메일 발송(SMTP) 설정 방법 (비밀번호 재설정 링크 · 이메일 인증번호)

표준 SMTP를 사용하므로 **네이버 메일 / Gmail 등 원하는 메일 계정** 중 편한 곳을 선택해 사용하면 됩니다.  
`username`을 비워두면 SMTP 없이 서버 콘솔에 재설정 링크/인증번호가 출력되는 로컬 폴백 모드로 동작합니다.

### 옵션 A. Gmail 사용 시
1. https://myaccount.google.com/security 접속
2. **2단계 인증** 활성화
3. 보안 페이지 상단 검색창에 **`앱 비밀번호`** 검색 후 진입
4. 앱 이름 입력(예: `WanderMap`) → **만들기** 클릭 → 생성된 **16자리 비밀번호**(공백 제거) 복사
5. 설정값:
   - `host`: `smtp.gmail.com`
   - `port`: `587`
   - `username`: 본인 Gmail 주소 (`example@gmail.com`)
   - `password`: 16자리 앱 비밀번호

### 옵션 B. 네이버 메일 사용 시
1. 네이버 메일 접속 → 좌측 하단 **환경설정 → POP3/IMAP 설정**
2. **IMAP/SMTP 설정** 탭 → **IMAP/SMTP 사용함** 선택 후 저장
3. 네이버 계정 **내정보 → 보안설정 → 2단계 인증** 사용 중이라면 **애플리케이션 비밀번호 관리**에서 앱 비밀번호 생성
4. 설정값:
   - `host`: `smtp.naver.com`
   - `port`: `587`
   - `username`: 본인 네이버 메일 주소 (`example@naver.com`)
   - `password`: 네이버 비밀번호 (2단계 인증 사용 시 앱 비밀번호)

---

## 4. `application-local.yml` 입력 예시 (로컬 개발용)

`.gitignore`에 포함된 `backend/src/main/resources/application-local.yml` 하단에 발급받은 값을 넣으면 `./gradlew bootRun` 시 별도 인자 없이 바로 적용됩니다.

```yaml
spring:
  mail:
    host: smtp.gmail.com # 네이버 메일은 smtp.naver.com
    port: 587
    username: your-email@gmail.com
    password: your-16-digit-app-password

app:
  frontend-url: http://localhost:3000
  backend-url: http://localhost:8080
  oauth:
    google:
      client-id: "1234567890-xxxx.apps.googleusercontent.com"
      client-secret: "GOCSPX-xxxxxxxxxxxx"
    kakao:
      client-id: "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx" # REST API 키
      client-secret: "" # 보안 Client Secret 미사용 시 빈 문자열
    naver:
      client-id: "xxxxxxxxxxxxxxxxxxxx"
      client-secret: "xxxxxxxxxx"
```

---

## 5. 운영(`prod`) 배포 시 환경변수

추후 Render(백엔드)에 배포할 때는 `SPRING_PROFILES_ACTIVE=prod`와 함께 아래 환경변수를 입력합니다.

- `SPRING_PROFILES_ACTIVE=prod`
- `APP_FRONTEND_URL=https://<vercel-도메인>`
- `APP_BACKEND_URL=https://<render-도메인>`
- `CORS_ALLOWED_ORIGINS=https://<vercel-도메인>`
- `OAUTH_GOOGLE_CLIENT_ID`, `OAUTH_GOOGLE_CLIENT_SECRET`
- `OAUTH_KAKAO_CLIENT_ID`, `OAUTH_KAKAO_CLIENT_SECRET`
- `OAUTH_NAVER_CLIENT_ID`, `OAUTH_NAVER_CLIENT_SECRET`
- `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`

---

## 6. 인증용 Redis 키 구조

| 키 패턴 | TTL | 용도 |
|---|---|---|
| `auth:oauth:state:{state}` | 5분 | OAuth CSRF 방지 state (`LOGIN` / `LINK` 모드 및 `redirect` 저장) |
| `auth:oauth:pending:{ticket}` | 10분 | 미가입 소셜 유저 온보딩(`/signup/social`) 임시 티켓 |
| `auth:oauth:exchange:{code}` | 2분 | URL 노출 방지용 1회성 JWT 교환 코드 (`/auth/callback`) |
| `auth:pw-reset:{token}` | 15분 | 비밀번호 재설정 1회용 토큰 (사용 즉시 삭제 + 전체 Refresh Token 폐기) |
| `auth:pw-reset:cooldown:{email}` | 60초 | 비밀번호 재설정 메일 스팸 방지 쿨다운 |
