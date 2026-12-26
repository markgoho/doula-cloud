import { OPENROUTER_URL } from '../legislationSummaries.ts';
import { parseJson } from '../parseJson.ts';
import { numbered } from './annotated.ts';
import type { Contract } from './annotated.ts';
import { ANSWER_SCHEMA } from './answer.ts';
import type { Call } from './report.ts';

const MAX_TOKENS = 9000;
const TIMEOUT_MS = 100_000;
/**
Dollars for a million tokens. OpenRouter refuses a host that charges more.
*/
const MAX_PRICE = { prompt: 3, completion: 15 };

export interface Model {
  readonly name: string;
  readonly host?: string | undefined;
  readonly effort?: string | undefined;
}

interface Completion {
  readonly choices?: readonly {
    readonly finish_reason?: string;
    readonly message?: { readonly content?: string | null };
  }[];
  readonly usage?: { readonly cost?: number };
  readonly error?: { readonly message?: string };
}

export function request(
  model: Model,
  instructions: string,
  contract: Contract
) {
  return {
    model: model.name,
    messages: [
      { role: 'system', content: instructions },
      { role: 'user', content: `CONTRACT\n${numbered(contract)}` },
    ],
    max_tokens: MAX_TOKENS,
    temperature: 0,
    reasoning: model.effort ? { effort: model.effort } : { enabled: false },
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'reading', strict: true, schema: ANSWER_SCHEMA },
    },
    provider: {
      ...(model.host && { only: [model.host] }),
      zdr: true,
      data_collection: 'deny',
      require_parameters: true,
      max_price: MAX_PRICE,
    },
  };
}

/**
The most one call can cost, at two characters to a token.
*/
export function ceiling(instructions: string, contract: Contract): number {
  const prompt = (instructions.length + numbered(contract).length) / 2;
  return (
    (prompt * MAX_PRICE.prompt + MAX_TOKENS * MAX_PRICE.completion) / 1_000_000
  );
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export async function ask(
  model: Model,
  instructions: string,
  contract: Contract,
  key: string,
  send: Fetch = fetch
): Promise<Call> {
  const start = performance.now();
  const done = (rest: Partial<Call>): Call => ({
    contract: contract.id,
    seconds: (performance.now() - start) / 1000,
    // A call that fails without saying what it cost is counted at the most.
    usd: ceiling(instructions, contract),
    ...rest,
  });
  try {
    const response = await send(OPENROUTER_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        authorization: `Bearer ${key}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(request(model, instructions, contract)),
    });
    const body = parseJson<Completion>(await response.text());
    const spent =
      body.usage?.cost === undefined ? {} : { usd: body.usage.cost };
    const choice = body.choices?.[0];
    if (!choice || !response.ok) {
      const why = body.error?.message ?? 'no message';
      return done({ ...spent, error: `HTTP ${response.status}: ${why}` });
    }
    if (choice.finish_reason === 'length') {
      return done({ ...spent, error: `cut off at ${MAX_TOKENS} tokens` });
    }
    return done({ ...spent, answer: parseJson(choice.message?.content ?? '') });
  } catch (error) {
    return done({ error: String(error) });
  }
}
