const placeholderPattern = /your[-_ ]|placeholder|example\.com|example\.supabase/i

export function isValidSupabaseBrowserConfig(urlValue: string | undefined, keyValue: string | undefined) {
  const url = urlValue?.trim() ?? ''
  const key = keyValue?.trim() ?? ''
  if (!url || !key || placeholderPattern.test(url) || placeholderPattern.test(key)) return false

  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) return false
    if (!parsed.hostname || parsed.hostname.includes('your-project')) return false
  } catch {
    return false
  }

  const looksLikeJwt = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(key)
  const looksLikePublishableKey = /^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key)
  return key.length >= 30 && (looksLikeJwt || looksLikePublishableKey)
}
