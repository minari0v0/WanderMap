export interface GeoPointLike {
  latitude?: number | null
  longitude?: number | null
}

const EARTH_RADIUS_METERS = 6_371_000

function isValidCoord(value?: number | null): value is number {
  return typeof value === "number" && Number.isFinite(value)
}

/**
 * 두 위경도 좌표 사이의 하버사인 직선거리(m)를 계산한다.
 * 어느 한쪽이라도 좌표가 없으면 null을 반환한다.
 */
export function haversineDistanceMeters(
  a?: GeoPointLike | null,
  b?: GeoPointLike | null
): number | null {
  if (
    !a ||
    !b ||
    !isValidCoord(a.latitude) ||
    !isValidCoord(a.longitude) ||
    !isValidCoord(b.latitude) ||
    !isValidCoord(b.longitude)
  ) {
    return null
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.latitude - a.latitude)
  const dLng = toRad(b.longitude - a.longitude)
  const lat1 = toRad(a.latitude)
  const lat2 = toRad(b.latitude)

  const sinLat = Math.sin(dLat / 2)
  const sinLng = Math.sin(dLng / 2)
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)))
  return EARTH_RADIUS_METERS * c
}

/**
 * 직선거리 포맷: 1km 미만은 m(정수), 1km 이상은 km(소수 1자리).
 */
export function formatStraightDistance(meters: number | null): string | null {
  if (meters === null || !Number.isFinite(meters) || meters < 0) return null
  if (meters < 1000) {
    return `${Math.round(meters)}m`
  }
  return `${(meters / 1000).toFixed(1)}km`
}

/**
 * 장소 목록의 각 항목에 대해 직전 장소로부터의 포맷된 직선거리 배열을 반환한다.
 * 첫 장소이거나 인접 좌표 중 하나라도 없으면 해당 위치는 null.
 */
export function computeLegDistances(places: GeoPointLike[]): (string | null)[] {
  return places.map((place, idx) => {
    if (idx === 0) return null
    const meters = haversineDistanceMeters(places[idx - 1], place)
    return formatStraightDistance(meters)
  })
}

/**
 * 하루 전체 유효 구간 직선거리 합계를 포맷해 반환한다. 유효 구간이 없으면 null.
 */
export function computeTotalDistanceLabel(places: GeoPointLike[]): string | null {
  let sum = 0
  let validCount = 0
  for (let i = 1; i < places.length; i++) {
    const meters = haversineDistanceMeters(places[i - 1], places[i])
    if (meters !== null) {
      sum += meters
      validCount++
    }
  }
  if (validCount === 0) return null
  return formatStraightDistance(sum)
}
