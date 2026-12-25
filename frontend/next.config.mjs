/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        // 루트 랜딩 페이지('/')를 제외한 모든 경로에 검색엔진 수집 차단 헤더 부여
        source: "/((?!_next/|icon\\.svg|robots\\.txt).+)",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
    ]
  },
}

export default nextConfig
