import { signedUploadUrl } from '../media'
import { ApiError, base64Url, hmacSha256, isProduction, sha256Hex } from '../util'
import type { UploadRow } from '../types'

// 本机临时域名会轮换，使用独立的回环控制端口获取当前连接，生产环境仅使用固定域名。
export async function wanOrigin(env: Env) {
  if (isProduction(env) || env.WAN_LOCAL_BRIDGE !== '1') return env.PUBLIC_MEDIA_URL || env.SITE_URL
  const nonce = crypto.randomUUID()
  const sign = async (value: string) => base64Url(await hmacSha256(env.SESSION_SECRET, value))
  const response = await fetch('http://127.0.0.1:48763/origin', {
    redirect: 'manual',
    signal: AbortSignal.timeout(30000),
    headers: { 'X-Media-Nonce': nonce, Authorization: await sign('request:' + nonce) },
  })
  if (!response.ok) throw Error('Bridge unavailable')
  const { origin, signature } = await response.json<{ origin: string; signature: string }>()
  if (
    !/^https:\/\/[a-z0-9-]+\.tunnelmole\.net$/.test(origin) ||
    signature !== (await sign('response:' + nonce + ':' + origin))
  )
    throw Error('Untrusted origin')
  return origin
}

export async function verifyWanImages(env: Env, uploads: UploadRow[], issuedAt = Date.now()) {
  try {
    const origin = await wanOrigin(env)
    if (!origin.startsWith('https://')) throw Error()
    const results = await Promise.allSettled(
      uploads.map(async (upload) => {
        const url = await signedUploadUrl(env, upload.id, issuedAt, 7200, origin)
        const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(35000) })
        if (
          !response.ok ||
          response.headers.get('content-type') !== upload.content_type ||
          Number(response.headers.get('content-length')) !== upload.size_bytes
        ) {
          await response.body?.cancel()
          throw Error()
        }
        const bytes = new Uint8Array(await response.arrayBuffer())
        if (bytes.length !== upload.size_bytes || (await sha256Hex(bytes)) !== upload.sha256) throw Error()
      }),
    )
    if (results.some((r) => r.status === "rejected")) throw Error()
    return origin
  } catch {
    throw new ApiError(503, 'wan_image_unavailable')
  }
}
