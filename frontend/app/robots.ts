import type { MetadataRoute } from "next"

/**
 * 검색엔진은 로그인 전 랜딩 페이지('/')만 수집할 수 있고,
 * 여행 공유 링크·설정·로그인 등 나머지 모든 경로는 수집을 차단한다.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/$",
      disallow: [
        "/trips",
        "/join",
        "/settings",
        "/mypage",
        "/dashboard",
        "/login",
        "/reset-password",
        "/signup",
        "/auth",
        "/api",
      ],
    },
  }
}
