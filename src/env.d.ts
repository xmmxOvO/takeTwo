// 可选 secret：没写进 .dev.vars 时 `npm run cf:types` 不会生成它们，这里补上类型
interface Env {
  WAN_LOCAL_BRIDGE?: string
  PUBLIC_MEDIA_URL?: string
  LYROUTER_API_KEY?: string
  WAN_CENTS_PER_SECOND?: string
  LICENSED_MUX_URL?: string
  LICENSED_MUX_TOKEN?: string
  TURNSTILE_SECRET_KEY?: string
  OPENAI_API_KEY?: string
  YIR_API_KEY?: string
  NANOAPI_API_KEY?: string
  STRIPE_SECRET_KEY?: string
  STRIPE_WEBHOOK_SECRET?: string
  PAYMENT_NOTIFY_WEBHOOK_URL?: string
  RESEND_API_KEY?: string
  POSTPROCESS_URL?: string
  POSTPROCESS_AUTH_TOKEN?: string
  POSTPROCESS_EXPIRES_AT?: string
  // Media Transformations 绑定（wrangler.jsonc 的 "media"）：只有 OUTPUT_MODERATION=frames 时需要，模板默认不声明
  MEDIA_TRANSFORM?: MediaBinding
}
