// One Claude client for every tool. Every analysis asks for JSON that matches a Zod schema,
// so responses are validated instead of pulled out of free text with a regex.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import type { z } from 'zod'

export const MODEL = process.env.CLAUDE_MODEL || 'claude-opus-5-5'
/** Cheaper model for small per-item jobs (ad scores, caption translations) */
export const FAST_MODEL = process.env.CLAUDE_FAST_MODEL || 'claude-haiku-5-5'

let client: Anthropic | null = null
function getClient() {
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error('ANTHROPIC_API_KEY is not set on the server. Add it in Railway variables.')
  }
  return (client ??= new Anthropic({ maxRetries: 3 }))
}

export interface AskOptions {
  system?: string
  model?: string
  maxTokens?: number
  effort?: 'low' | 'medium' | 'high'
}

/** Ask Claude for structured output and get back a validated object. */
export async function askJson<S extends z.ZodType>(schema: S, prompt: string, opts: AskOptions = {}): Promise<z.infer<S>> {
  const model = opts.model || MODEL
  // Haiku has no server-side fallback; the larger models fall back automatically if a request is declined.
  const supportsFallback = !model.includes('haiku')
  try {
    const res = await getClient().beta.messages.parse({
      model,
      max_tokens: opts.maxTokens ?? 16000,
      ...(opts.system ? { system: wellFormed(opts.system) } : {}),
      output_config: { effort: opts.effort ?? 'medium', format: betaZodOutputFormat(schema) },
      ...(supportsFallback ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      // Safety net: any text that skipped clean() still cannot break the request.
      messages: [{ role: 'user', content: wellFormed(prompt) }],
    })
    if (res.stop_reason === 'refusal') throw new Error('Claude declined to analyse this content. Try a different search.')
    if (res.stop_reason === 'max_tokens') throw new Error('The analysis was cut off because it ran too long. Try fewer results.')
    if (res.parsed_output == null) throw new Error('Claude returned an answer that did not match the expected format. Run it again.')
    return res.parsed_output as z.infer<S>
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new Error('Claude rejected the API key. Check ANTHROPIC_API_KEY in Railway variables.')
    if (err instanceof Anthropic.RateLimitError) throw new Error('Claude is rate limiting requests right now. Wait a minute and run again.')
    if (err instanceof Anthropic.APIError) throw new Error(`Claude API error ${err.status ?? ''}: ${err.message}`.trim())
    throw err
  }
}

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

/** Drop half-emoji (lone surrogates). Claude's API rejects request bodies that contain them. */
export function wellFormed(s: string): string {
  return s.replace(LONE_SURROGATE, '')
}

/** Trim to max length and remove characters that break JSON or prompts (lone surrogates, control chars). */
export function clean(s: string | undefined | null, max = 600): string {
  // Trim first, then clean: trimming can cut an emoji in half, which must be removed afterwards.
  return wellFormed(String(s ?? '').slice(0, max))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
}

export function contextBlock(context?: string) {
  const c = clean(context, 1000)
  return c ? `\nANALYSIS GOAL (from the user): ${c}\nShape the emphasis of your insights around this goal.\n` : ''
}
