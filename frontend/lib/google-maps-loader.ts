let googleMapsPromise: Promise<any> | null = null

export function loadGoogleMapsScript(apiKey: string): Promise<any> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Browser environment required"))
  }

  const win = window as any
  if (win.google?.maps) {
    return Promise.resolve(win.google.maps)
  }

  if (googleMapsPromise) {
    return googleMapsPromise
  }

  googleMapsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-wandermap-gmaps="true"]'
    )
    if (existing) {
      existing.addEventListener("load", () => resolve((window as any).google?.maps))
      existing.addEventListener("error", () => {
        googleMapsPromise = null
        reject(new Error("Google Maps SDK 로드 실패"))
      })
      return
    }

    const script = document.createElement("script")
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&language=ko&v=weekly`
    script.async = true
    script.defer = true
    script.dataset.wandermapGmaps = "true"

    script.onload = () => {
      if ((window as any).google?.maps) {
        resolve((window as any).google.maps)
      } else {
        googleMapsPromise = null
        reject(new Error("Google Maps 객체 초기화 실패"))
      }
    }
    script.onerror = () => {
      googleMapsPromise = null
      reject(new Error("Google Maps SDK 로드 실패"))
    }
    document.head.appendChild(script)
  })

  return googleMapsPromise
}
