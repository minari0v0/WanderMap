import { ImageResponse } from "next/og"
import { loadKoreanOgFont } from "@/lib/og-font"

export const alt = "WanderMap — 여행 동선 플래너 & 다이어리"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"

export default async function OpengraphImage() {
  const subtitle = "함께 그리는 여행 동선 플래너 & 다이어리"
  const fontData = await loadKoreanOgFont(`WanderMap ${subtitle}`, 700)

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #F8FAF8 0%, #E7F7F0 55%, #F4F9F6 100%)",
          fontFamily: fontData ? "NotoSansKR, sans-serif" : "sans-serif",
          position: "relative",
        }}
      >
        {/* 은은한 배경 포인트 원 */}
        <div
          style={{
            position: "absolute",
            top: "-80px",
            right: "-60px",
            width: "360px",
            height: "360px",
            borderRadius: "999px",
            background: "rgba(26, 158, 122, 0.08)",
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: "-90px",
            left: "-60px",
            width: "320px",
            height: "320px",
            borderRadius: "999px",
            background: "rgba(26, 158, 122, 0.07)",
          }}
        />

        {/* 중앙 브랜드 마크 + 타이틀 */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "24px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "20px",
            }}
          >
            <div
              style={{
                width: "84px",
                height: "84px",
                borderRadius: "42px 42px 42px 12px",
                background: "#1A9E7A",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "44px",
                fontWeight: 800,
                boxShadow: "0 16px 36px rgba(26, 158, 122, 0.28)",
              }}
            >
              W
            </div>
            <span
              style={{
                fontSize: "76px",
                fontWeight: 800,
                color: "#18181B",
                letterSpacing: "-0.03em",
              }}
            >
              WanderMap
            </span>
          </div>

          <div
            style={{
              fontSize: "26px",
              fontWeight: 700,
              color: "#148466",
              letterSpacing: "-0.01em",
            }}
          >
            {subtitle}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      ...(fontData
        ? {
            fonts: [
              {
                name: "NotoSansKR",
                data: fontData,
                weight: 700,
                style: "normal" as const,
              },
            ],
          }
        : {}),
    }
  )
}
