import type { LanguageModelMiddleware } from 'ai';

// Output cap held by Hestia (ADR-0023). Some gateways drop max_tokens (subscription routes reached through a local
// gateway answer in full and report "stop"), so a call's maxOutputTokens is enforced here as well as sent:
// - reported usage above the cap turns the finish into "length", which every runner already treats as incomplete;
// - while streaming, output clearly past the cap is cut off and finished as "length", so a gateway that ignores the
//   cap cannot run on. The estimate counts a CJK character as one token and anything else as a quarter, and only
//   cuts at twice the cap, so a service that honours the cap is never cut early by a rough estimate.
// A service that honours the cap stops at it and never trips either rule.

type Middleware = Required<Pick<LanguageModelMiddleware, 'wrapGenerate' | 'wrapStream'>>;
type StreamResult = Awaited<ReturnType<Middleware['wrapStream']>>;
type Part = StreamResult['stream'] extends ReadableStream<infer P> ? P : never;
type Finish = Extract<Part, { type: 'finish' }>;

export const OUTPUT_CAP_RAW_REASON = 'hestia-output-cap';
const STREAM_MARGIN = 2;
const wide = /[⺀-鿿가-힯豈-﫿＀-￯]/;

/** Rough token count of streamed output; see the margin above. */
export function estimateTokens(text: string) {
  let total = 0;
  for (const char of text) total += wide.test(char) ? 1 : 0.25;
  return total;
}

const complete = (reason: Finish['finishReason']) => reason.unified === 'stop' || reason.unified === 'tool-calls';
const over = (usage: Finish['usage'], cap: number) => (usage.outputTokens.total ?? 0) > cap;
const truncated = (raw: string | undefined): Finish['finishReason'] => ({ unified: 'length', raw: raw ?? OUTPUT_CAP_RAW_REASON });
const noUsage: Finish['usage'] = {
  inputTokens: { total: undefined, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: undefined, text: undefined, reasoning: undefined },
};

export const outputCap: LanguageModelMiddleware = {
  wrapGenerate: async ({ doGenerate, params }) => {
    const result = await doGenerate(), cap = params.maxOutputTokens;
    if (cap === undefined || !complete(result.finishReason) || !over(result.usage, cap)) return result;
    return { ...result, finishReason: truncated(result.finishReason.raw) };
  },

  wrapStream: async ({ doStream, params }) => {
    const result = await doStream(), cap = params.maxOutputTokens;
    if (cap === undefined) return result;
    const reader = result.stream.getReader(), open = new Map<string, 'text-end' | 'reasoning-end'>();
    let spent = 0, cut = false;
    const stream = new ReadableStream<Part>({
      async pull(controller) {
        let next: ReadableStreamReadResult<Part>;
        try { next = await reader.read(); } catch (error) { controller.error(error); return; }
        if (next.done) { controller.close(); return; }
        const part = next.value;
        if (part.type === 'finish') {
          controller.enqueue(complete(part.finishReason) && over(part.usage, cap) ? { ...part, finishReason: truncated(part.finishReason.raw) } : part);
          return;
        }
        if (part.type === 'text-start') open.set(part.id, 'text-end');
        if (part.type === 'reasoning-start') open.set(part.id, 'reasoning-end');
        if (part.type === 'text-end' || part.type === 'reasoning-end') open.delete(part.id);
        if (part.type === 'text-delta' || part.type === 'reasoning-delta' || part.type === 'tool-input-delta') spent += estimateTokens(part.delta);
        if (spent <= cap * STREAM_MARGIN) { controller.enqueue(part); return; }
        // Past the cap: close what is open, report a cut and stop reading. Nothing after this point reaches the caller,
        // so a half-streamed tool call never becomes a tool-call part.
        cut = true;
        for (const [id, type] of open) controller.enqueue({ type, id } as Part);
        controller.enqueue({ type: 'finish', finishReason: truncated(undefined), usage: noUsage });
        controller.close();
        await reader.cancel().catch(() => {});
      },
      async cancel(reason) { if (!cut) await reader.cancel(reason).catch(() => {}); },
    });
    return { ...result, stream };
  },
};
