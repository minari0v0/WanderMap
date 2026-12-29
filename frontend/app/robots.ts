import type { MetadataRoute } from "next"

/**
 * 페이지 경로의 검색 색인 차단은 X-Robots-Tag 헤더와 metadata robots(noindex)로 처리하므로
 * robots.txt에서는 크롤러가 noindex 지시를 읽을 수 있도록 API 경로만 차단한다.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      disallow: "/api",
    },
  }
}
