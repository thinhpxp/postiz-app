/**
 * Custom fetch wrapper to support Gemini and other OpenAI-compatible LLM endpoints.
 *
 * Issue 1: Google Gemini's OpenAI-compatible endpoint (/v1beta/openai/chat/completions)
 * omits the `index` property on streaming delta tool calls (`choice.delta.tool_calls[0]`),
 * and sometimes omits `type: "function"`.
 * OpenAI spec requires `index: number`. When missing, Vercel AI SDK / Mastra throws
 * `AI_TypeValidationError: Invalid input: expected number, received undefined`.
 *
 * Issue 2: Gemini reasoning models require `thought_signature` on assistant tool_calls
 * in multi-turn tool loops. Standard OpenAI SDK / Mastra drops provider-specific `extra_content`.
 * Gemini then rejects the next turn with:
 * `Function call is missing a thought_signature in functionCall parts.`
 *
 * This wrapper:
 * 1. Caches `thought_signature` from Gemini's tool calls and re-injects `extra_content`
 *    into outgoing request payloads.
 * 2. Intercepts streaming SSE responses and non-streaming responses to inject `index` and `type`
 *    before chunks reach the Zod schema validator.
 */

const signatureCache = new Map<string, any>();
let lastThoughtSignature: any = null;

export async function geminiCompatFetch(input: any, init?: any): Promise<Response> {
  // Pre-process outgoing request: inject thought_signature if missing from assistant tool_calls
  if (init && init.body && typeof init.body === 'string') {
    try {
      const body = JSON.parse(init.body);
      if (body && Array.isArray(body.messages)) {
        let modified = false;
        for (const msg of body.messages) {
          if (msg && msg.role === 'assistant' && Array.isArray(msg.tool_calls)) {
            for (const tc of msg.tool_calls) {
              if (!tc.extra_content || !tc.extra_content.google?.thought_signature) {
                const sig =
                  (tc.id && signatureCache.get(tc.id)) ||
                  (tc.function?.name && signatureCache.get(tc.function.name)) ||
                  lastThoughtSignature;
                if (sig) {
                  tc.extra_content = sig;
                  if (!msg.extra_content) {
                    msg.extra_content = sig;
                  }
                  modified = true;
                }
              }
            }
          }
        }
        if (modified) {
          init.body = JSON.stringify(body);
        }
      }
    } catch {
      // ignore JSON parse error on outgoing body
    }
  }

  const response = await fetch(input, init);

  const contentType = response.headers.get('content-type') || '';
  if (!response.body) {
    return response;
  }

  // Non-streaming JSON response
  if (contentType.includes('application/json')) {
    try {
      const text = await response.text();
      const data = JSON.parse(text);
      if (data?.choices && Array.isArray(data.choices)) {
        for (const choice of data.choices) {
          const extra = choice?.delta?.extra_content || choice?.message?.extra_content;
          if (extra?.google?.thought_signature) {
            lastThoughtSignature = extra;
          }
          if (Array.isArray(choice?.delta?.tool_calls)) {
            choice.delta.tool_calls.forEach((tc: any, i: number) => {
              if (tc) {
                if (tc.index === undefined) tc.index = i;
                if (!tc.type) tc.type = 'function';
                const sig = tc.extra_content || extra;
                if (sig) {
                  if (tc.id) signatureCache.set(tc.id, sig);
                  if (tc.function?.name) signatureCache.set(tc.function.name, sig);
                  lastThoughtSignature = sig;
                }
              }
            });
          }
          if (Array.isArray(choice?.message?.tool_calls)) {
            choice.message.tool_calls.forEach((tc: any, i: number) => {
              if (tc) {
                if (tc.index === undefined) tc.index = i;
                if (!tc.type) tc.type = 'function';
                const sig = tc.extra_content || extra;
                if (sig) {
                  if (tc.id) signatureCache.set(tc.id, sig);
                  if (tc.function?.name) signatureCache.set(tc.function.name, sig);
                  lastThoughtSignature = sig;
                }
              }
            });
          }
        }
      }
      return new Response(JSON.stringify(data), {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    } catch {
      return response;
    }
  }

  // Streaming SSE response
  if (
    contentType.includes('text/event-stream') ||
    contentType.includes('text/plain')
  ) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();
    let buffer = '';

    const stream = new ReadableStream({
      async pull(controller) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) {
            if (buffer.length > 0) {
              controller.enqueue(encoder.encode(buffer));
              buffer = '';
            }
            controller.close();
            return;
          }

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() || '';

          for (const line of lines) {
            if (line.startsWith('data: ') && line.trim() !== 'data: [DONE]') {
              try {
                const jsonStr = line.slice(6);
                const chunk = JSON.parse(jsonStr);
                let modified = false;

                if (chunk?.choices && Array.isArray(chunk.choices)) {
                  for (const choice of chunk.choices) {
                    const extra = choice?.delta?.extra_content;
                    if (extra?.google?.thought_signature) {
                      lastThoughtSignature = extra;
                    }
                    if (Array.isArray(choice?.delta?.tool_calls)) {
                      choice.delta.tool_calls.forEach((tc: any, i: number) => {
                        if (tc) {
                          if (tc.index === undefined) {
                            tc.index = i;
                            modified = true;
                          }
                          if (!tc.type) {
                            tc.type = 'function';
                            modified = true;
                          }
                          const sig = tc.extra_content || extra;
                          if (sig) {
                            if (tc.id) signatureCache.set(tc.id, sig);
                            if (tc.function?.name) signatureCache.set(tc.function.name, sig);
                            lastThoughtSignature = sig;
                          }
                        }
                      });
                    }
                  }
                }

                if (modified) {
                  controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify(chunk)}\n`)
                  );
                  continue;
                }
              } catch {
                // pass through if not valid JSON
              }
            }
            controller.enqueue(encoder.encode(line + '\n'));
          }
        }
      },
    });

    return new Response(stream, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  return response;
}
