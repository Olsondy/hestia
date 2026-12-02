import { createServer, type Server } from 'node:http';
import { chunk } from '../../model-validation/src/protocol-fixture';

// K06-2 test fixture: a local fake Chat Completions service that answers each request with the next scripted step —
// tool calls, a text reply or an HTTP error. Adapter level only; never a substitute for a real model.

export type ScriptStep = { text?: string; tools?: { name: string; args: unknown }[]; status?: number };
export type ScriptedModel = { server: Server; base: string; script: ScriptStep[]; requests: { messages: { role: string; content: unknown }[]; tools?: { function: { name: string } }[] }[];
  close: () => Promise<void> };

function sse(step: ScriptStep, n: number) {
  const parts: unknown[] = [chunk({ role: 'assistant', content: '' })];
  if (step.text) parts.push(chunk({ content: step.text }));
  (step.tools ?? []).forEach((call, index) => parts.push(chunk({ tool_calls: [{ index, id: `call-${n}-${index}`, type: 'function',
    function: { name: call.name, arguments: JSON.stringify(call.args) } }] })));
  parts.push(chunk({}, step.tools?.length ? 'tool_calls' : 'stop'),
    { id: `scripted-${n}`, object: 'chat.completion.chunk', created: 1, model: 'scripted-model', choices: [], usage: { prompt_tokens: 120, completion_tokens: 40, total_tokens: 160 } });
  return parts.map(part => `data: ${JSON.stringify(part)}\n\n`).join('') + 'data: [DONE]\n\n';
}

/** Requests beyond the script get a short text reply, so a loop always ends. */
export async function scriptedModel(): Promise<ScriptedModel> {
  const script: ScriptStep[] = [], requests: ScriptedModel['requests'] = [];
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    requests.push(JSON.parse(Buffer.concat(chunks).toString() || '{}'));
    const step = script.shift() ?? { text: '好的。' };
    if (step.status) { res.writeHead(step.status, { 'content-type': 'application/json' }); res.end('{"error":{"message":"scripted failure"}}'); return; }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.end(sse(step, requests.length));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, script, requests, base: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`,
    close: () => new Promise<void>(resolve => server.close(() => resolve())) };
}

/** The first user message of a request: the lead prompt (lead, baseScheme, recentTurns, userMessage). */
export const promptOf = (request: ScriptedModel['requests'][number]) => JSON.parse(String(request.messages.find(m => m.role === 'user')?.content ?? '{}'));
