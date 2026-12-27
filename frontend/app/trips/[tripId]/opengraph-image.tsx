import { ImageResponse } from "next/og"
import { loadKoreanOgFont } from "@/lib/og-font"

export const alt = "WanderMap 여행 초대"
export const size = {
  width: 1200,
  height: 630,
}
export const contentType = "image/png"

function formatOgTitle(title: string, maxLen = 24): string {
  // Satori는 컬러 이모지를 두부(□)로 렌더링할 수 있어 OG 이미지에서는 텍스트만 깔끔하게 추출
  const clean = (title || "우리들의 여행")
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
  const safe = clean || "우리들의 여행"
  if (safe.length <= maxLen) return safe
  return `${safe.slice(0, maxLen)}…`
}

export default async function OpengraphImage({
  params,
}: {
  params: Promise<{ tripId: string }>
}) {
  const { tripId } = await params
  const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"
  const isNumeric = /^\d+$/.test(tripId)

  let tripTitle = "함께 만드는 여행"
  let destination = ""
  let dateLabel = "함께 동선과 기록을 만들어 보세요"

  if (!isNumeric) {
    try {
      const res = await fetch(`${apiBase}/api/trips/invite/${encodeURIComponent(tripId)}`, {
        next: { revalidate: 30 },
      })
      if (res.ok) {
        const trip = await res.json()
        if (trip?.title) tripTitle = trip.title
        if (trip?.destination) destination = trip.destination
        if (trip?.startDate && trip?.endDate) {
          dateLabel = `${trip.startDate} ~ ${trip.endDate}`
        }
      }
    } catch {}
  }

  const displayTitle = formatOgTitle(tripTitle, 24)
  const titleFontSize = displayTitle.length > 14 ? "38px" : "48px"
  const inviteSubline = "여행에 초대되었어요"
  const fontData = await loadKoreanOgFont(
    `WanderMap ${destination} ${displayTitle} ${inviteSubline} ${dateLabel}`,
    700
  )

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
          padding: "56px 72px",
          background: "linear-gradient(135deg, #F8FAF8 0%, #E7F7F0 55%, #F4F9F6 100%)",
          fontFamily: fontData ? "NotoSansKR, sans-serif" : "sans-serif",
          gap: "28px",
        }}
      >
        {/* 상단: 미니 WanderMap 브랜드 배지 */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "18px 18px 18px 5px",
              background: "#1A9E7A",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "19px",
              fontWeight: 800,
            }}
          >
            W
          </div>
          <span
            style={{
              fontSize: "24px",
              fontWeight: 800,
              color: "#18181B",
              letterSpacing: "-0.02em",
            }}
          >
            WanderMap
          </span>
        </div>

        {/* 정중앙: 초대 카드 */}
        <div
          style={{
            width: "100%",
            maxWidth: "980px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            background: "#FFFFFF",
            borderRadius: "36px",
            border: "2px solid #DCEAE4",
            padding: "56px 48px",
            boxShadow: "0 20px 48px rgba(20, 132, 102, 0.08)",
            gap: "18px",
          }}
        >
          {destination ? (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                padding: "8px 22px",
                borderRadius: "999px",
                background: "#EDFAF4",
                color: "#148466",
                fontSize: "22px",
                fontWeight: 700,
              }}
            >
              {destination}
            </div>
          ) : null}

          <div
            style={{
              fontSize: titleFontSize,
              fontWeight: 800,
              color: "#18181B",
              lineHeight: 1.25,
              letterSpacing: "-0.02em",
              maxWidth: "880px",
            }}
          >
            {displayTitle}
          </div>

          <div
            style={{
              fontSize: "28px",
              fontWeight: 700,
              color: "#148466",
              letterSpacing: "-0.01em",
            }}
          >
            {inviteSubline}
          </div>

          <div
            style={{
              marginTop: "4px",
              fontSize: "21px",
              fontWeight: 600,
              color: "#6B7280",
            }}
          >
            {dateLabel}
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
