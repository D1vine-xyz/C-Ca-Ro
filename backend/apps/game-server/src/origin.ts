const nativeOrigins = ['https://localhost', 'capacitor://localhost']
if (process.env.NODE_ENV !== 'production') nativeOrigins.push('http://localhost')
export { nativeOrigins }

export function sameOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return true
  try {
    const url = new URL(origin)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.host === host
  } catch { return false }
}

export function allowedOrigin(origin: string | undefined, host: string | undefined): boolean {
  return sameOrigin(origin, host) || (origin !== undefined && nativeOrigins.includes(origin))
}
