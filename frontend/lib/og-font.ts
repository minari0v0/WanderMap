/**
 * next/og(Satori)에서 한글이 깨지지 않도록 Google Fonts 동적 서브셋(TTF)을 로드한다.
 * text 파라미터로 실제 이미지에 쓰인 글자만 받아오므로 용량이 수~수십 KB로 매우 가볍다.
 */
export async function loadKoreanOgFont(
  text: string,
  weight: 600 | 700 | 800 = 700
): Promise<ArrayBuffer | null> {
  const uniqueChars = Array.from(new Set(text.replace(/\s+/g, " "))).join("")
  if (!uniqueChars) return null

  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@${weight}&text=${encodeURIComponent(uniqueChars)}`
    const cssRes = await fetch(cssUrl, {
      // Satori는 woff2를 지원하지 않으므로 TTF URL을 받기 위해 구형 UA 사용
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; MSIE 10.0; Windows NT 6.1; Trident/6.0)",
      },
      next: { revalidate: 86400 },
    })
    if (!cssRes.ok) return null
    const css = await cssRes.text()
    const match = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]?(?:truetype|opentype|woff)['"]?\)/i)
      || css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/i)
    if (!match?.[1]) return null

    const fontRes = await fetch(match[1].replace(/['"]/g, ""), {
      next: { revalidate: 86400 },
    })
    if (!fontRes.ok) return null
    return await fontRes.arrayBuffer()
  } catch {
    return null
  }
}
