# Which OpenRouter models the Q&A uses, what a question costs, and what they keep

Research for [#4423](https://github.com/markgoho/doula-cloud/issues/4423), on the map [#4422](https://github.com/markgoho/doula-cloud/issues/4422). The Q&A is a public page on doula.cloud where a doula who has not signed up asks a question. The founder named "gemini decision 2" to decide whether a question is about the product and "deepseek 4.1 1214" to write the answer, both through OpenRouter, on a dedicated key with a $50 total cap.

Researched **2026-12-23**. **Every figure here was read from documentation and model pages, not measured by a call.** No request was sent to OpenRouter. Several pages came back as stored copies; the retrieval date of each is given where it matters, because two of them (the ZDR endpoint list and Google's abuse-monitoring page) were read before either model was released.

## The answer in short

1. **Both names are real.** "gemini decision 2" is `google/gemini-decision-2` (released 2026-12-15). "deepseek 4.1 1214" is `deepseek/deepseek-v4.1-flash-1214` (released 2026-12-14). The founder's names were short for these; no substitution is needed.
2. **The classifier is not a chat model.** Gemini Decision 2 is served only on OpenRouter's **Decisions API**, `POST https://openrouter.ai/api/v1/decisions`, not on `/chat/completions`. The model page says chat-completions SDKs will not work with it. It returns a typed answer with a calibrated probability (for example a `noul` true/false question, or a `choice` question), not text. That suits "is this about DoulaCloud?" well, but the BFF needs a second, different request shape.
3. **A question costs about a tenth of a cent to a cent** with the site pages and facts file in context, so **$50 buys roughly 5,000 to 50,000 questions**, depending mostly on which DeepSeek provider serves the answer. The classifier is a rounding error.
4. **What is kept depends on the provider, not the model**, and is chosen per request. OpenRouter itself keeps metadata only, unless prompt logging is switched on. Google AI Studio keeps prompts 55 days for abuse monitoring; Vertex can be zero data retention. DeepSeek's own API stores in China and its privacy policy says inputs train its models. The Q&A should send `provider: { zdr: true }` (or `data_collection: "deny"`), and must never route to DeepSeek's first-party endpoint.
5. **A per-key credit limit exists and is the $50 cap.** Set `limit` to 50 with no reset (all-time). Once spent, every request on that key fails with **HTTP 402**, `error.metadata.limit_source: "openrouter_key_limit"`. `GET /api/v1/key` returns `limit_remaining`.
6. **`legislation.yml` already calls OpenRouter** from `scripts/legislationSummaries.ts` with a bare `fetch` to `/api/v1/chat/completions`, model `deepseek/deepseek-v4.1-flash-1017`, `provider: { require_parameters: true }`, a strict JSON schema, and the key from Secret Manager secret `doula-cloud-openrouter-api-key`. It sets no data policy, which is fine for public bill text and not for a stranger's question.

## 1. The model ids

| Founder's name | OpenRouter id | Released | Source |
| --- | --- | --- | --- |
| gemini decision 2 | `google/gemini-decision-2` (dated alias `google/gemini-decision-2-20261215`; `~google/gemini-decision-latest` also exists) | 2026-12-15 | [model page](https://openrouter.ai/google/gemini-decision-2), [llms.txt](https://openrouter.ai/google/gemini-decision-2/llms.txt) |
| deepseek 4.1 1214 | `deepseek/deepseek-v4.1-flash-1214` (dated alias `deepseek/deepseek-v4.1-flash-20261214`) | 2026-12-14 | [model page](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214) |

Pin the plain id the way `legislationSummaries.ts` pins `deepseek-v4.1-flash-1017`. Do not use a `-latest` alias for a page that has to stay on the facts file.

**Something to know about 1214.** OpenRouter's page describes it as an update "aimed at coding agents and computer use," with parallel tool calls and shorter completion times than Flash 1017 on multi-step coding tasks. Nothing on the page claims it writes better plain prose. The repo already chose **1017** in a blind test of seven for short plain summaries on 2026-12-12 (`docs/environment.md`, #3304). Whether 1214 or 1017 answers a doula better is a question for the quality check the map lists as "not yet specified," not one the docs settle.

## 2. Price, context, latency

### `google/gemini-decision-2` (classifier)

From the [model page](https://openrouter.ai/google/gemini-decision-2) and [providers page](https://openrouter.ai/google/gemini-decision-2/providers), read 2026-12-23:

| | Google AI Studio | Google Vertex |
| --- | --- | --- |
| Input | $0.10 / 1M tokens | $0.10 / 1M tokens |
| Output | $0 | $0 |
| P50 latency | 0.14 s | 0.26 s |
| Uptime | 100% | 100% |

- Context: 262K tokens. Max output: not stated (it returns typed answers, not prose).
- Question types it answers: true/false (`noul`), multiple choice up to 255 options, score up to 255 levels, plus extraction types. Each answer carries a confidence; `choice` and `score` carry `probabilities` ([API reference](https://openrouter.ai/docs/api/api-reference/decisions/submit-a-decisions-request), [Decisions guide](https://openrouter.ai/docs/guides/features/decisions-v1)).
- Not available through EU in-region routing (model page).
- The guide says a `refusal` answer, a missing key or an unexpected type is to be treated as "not answered" and fail closed. For the Q&A that means: no clear "about DoulaCloud" answer, so the Q&A points to `hello@`.
- The Decisions API status (GA or alpha) is ambiguous: the reference lists `/api/v1/decisions` and says its body is "the same as `/api/alpha/decisions`."

### `deepseek/deepseek-v4.1-flash-1214` (answer)

From the [model page](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214) and [providers page](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214/providers), read 2026-12-23:

- Context: about 1M tokens (1,048,576). Text and images in, text out. Supports `tools`, and structured output through `response_format` with a JSON schema.
- Headline price: **$0.02 in / $0.10 out / $0.018 cache read per 1M tokens**, which is the cheapest provider (Relace Prime and PrimaLabs), not a typical one.
- **46 providers**, priced from $0.02 to $0.90 per 1M in and $0.10 to $3.65 out. A sample:

| Provider | In / 1M | Out / 1M | Cache read / 1M | P50 latency | Tokens/s |
| --- | --- | --- | --- | --- | --- |
| Relace Prime | $0.02 | $0.10 | $0.014 | 0.44 s | 173 |
| PrimaLabs | $0.02 | $0.10 | $0.018 | 0.66 s | 120 |
| DeepInfra (51% off) | $0.098 | $0.294 | $0.00294 | 0.70 s | 109 |
| Fireworks | $0.15 | $0.60 | $0.003 | 0.72 s | 182 |
| Parasail | $0.15 | $0.60 | $0.003 | 0.68 s | 178 |
| **DeepSeek (first party)** | $0.15 | $0.60 | $0.003 | 0.83 s | 158 |
| Baseten | $0.25 | $1.00 | $0.005 | 0.61 s | 208 |
| Together (provisional) | $0.30 | $1.20 | $0.006 | 0.31 s | 194 |
| Baseten Fast | $0.50 | $2.00 | $0.01 | 0.55 s | 550 |

- Typical provider: 0.3 to 1.5 s to first token, 100 to 250 tokens a second. A 400-token answer arrives in about 2 to 4 seconds; streaming it is worth deciding on (the map lists that as open).
- Several providers are marked **Provisional**: OpenRouter has not finished its security review, and they are used only if the account's privacy settings allow it.
- Reasoning-token pricing is not listed; whether 1214 spends hidden reasoning tokens on a plain question is unknown until a call is made.

## 3. What one question costs

**Inputs to the estimate** (my arithmetic, from the repo and the prices above):

- **Site pages.** `site/src` on trunk holds 74 `.svelte`/`.md` files. Stripped of tags, scripts, styles and `{…}` expressions, they hold about 156,000 characters (27,000 words), which is **about 40,000 tokens** at four characters a token. This is an overestimate (some code survives the strip) and leaves out the legislation pages built from `data/legislation`.
- **Facts file:** not written yet; assume about 2,000 tokens.
- **System prompt with the Voice rules:** about 2,000 tokens.
- **Question:** about 50 tokens. **Answer:** about 400 tokens.
- **Classifier request:** question plus instructions, about 500 tokens; about 3,000 if it is given a short description of what DoulaCloud covers.

So the answer call is about **44,000 tokens in, 400 out**. The classifier is about 500 to 3,000 tokens in, 0 out, at $0.10 / 1M: **$0.00005 to $0.0003**.

| Answer provider | Input cost | Output cost | Per question (with classifier) | Questions per $50 |
| --- | --- | --- | --- | --- |
| Cheapest ($0.02 / $0.10) | $0.00088 | $0.00004 | about $0.001 | about 40,000 to 50,000 |
| DeepInfra ($0.098 / $0.294) | $0.0043 | $0.00012 | about $0.0045 | about 11,000 |
| Fireworks / DeepSeek ($0.15 / $0.60) | $0.0066 | $0.00024 | about $0.007 | about 7,000 |
| Baseten ($0.25 / $1.00) | $0.011 | $0.0004 | about $0.012 | about 4,000 |

**The input dominates**, because the whole site goes in every time. Two levers:

- **Prompt caching.** The site and facts file are the same prefix on every call. Cache reads are listed at $0.002 to $0.018 per 1M, a fifth to a fiftieth of the input price. OpenRouter's ZDR page says implicit in-memory caching is allowed under ZDR. With a cached prefix the answer call drops toward **$0.0005**, and the cap toward **100,000 questions**. Whether a given provider caches, and how long, is per provider and not stated on these pages.
- **Retrieval instead of the whole site.** Sending the five most relevant pages instead of all 48 cuts input by about ten. This is a design choice for the spec, not needed for the cap.

**Reading:** at any plausible provider, $50 lasts thousands of questions. The cap is a guard against abuse (a script hammering the endpoint), not a budget the real audience will reach in January. The per-visitor limit matters more than the per-question cost.

## 4. What is kept of a stranger's question

### OpenRouter itself

From [Data collection](https://www.openrouter.ai/docs/guides/privacy/data-collection.md) (stored copy, 2026-11-05) and [Privacy and logging](https://openrouter.ai/docs/guides/privacy/logging):

- OpenRouter "does store metadata (e.g. number of prompt and completion tokens, latency, etc) for each request" and does not store prompt or response content by default.
- **Private Input & Output Logging is off by default** (Observability settings). Leave it off on the Q&A key: the BFF already keeps each question and answer for Ops, so OpenRouter does not need a copy.
- A separate opt-in lets OpenRouter use inputs and outputs to improve the product, for a 1% discount. Leave it off.
- OpenRouter samples a few prompts for anonymous categorization, and keeps content flagged as potential CSAM.
- The account's training setting ("OpenRouter will not route to providers that train") governs providers, and "has no bearing on OpenRouter's own policies."

### The three provider tiers

From [Zero Data Retention](https://openrouter.ai/docs/guides/privacy/zero-data-retention):

- **ZDR:** no routine storage after processing, no training.
- **Safety Retention:** prompts may be kept "only to detect, investigate, and prevent abuse," not for training. Allowed under ZDR routing only if the account setting allows that tier.
- **Retention and Training:** stored and possibly trained on.
- An endpoint whose policy OpenRouter cannot confirm is assumed to retain and train.

### Gemini Decision 2's providers

- **Google AI Studio** (Gemini API): prompts, context and outputs are retained **55 days** for abuse monitoring, may be read by authorized Google staff when flagged, and are not used to train models other than policy-enforcement ones ([Abuse monitoring](https://ai.google.dev/gemini-api/docs/usage-policies), stored copy 2026-11-01). That is Safety Retention, not ZDR. OpenRouter's ZDR page says "Most Google models become unavailable" under ZDR-only.
- **Google Vertex:** no training without permission; caching deleted within 24 hours and can be turned off; abuse-monitoring logging under the Cloud terms; ZDR achievable with logging and caching off and no Search grounding ([Vertex ZDR](https://docs.cloud.google.com/gemini/platform/resources/zero-data-retention), 2026-12-23). OpenRouter's ZDR list includes a Vertex endpoint for an earlier DeepSeek model, so Vertex is a ZDR-eligible provider in principle.
- **Not confirmed:** whether OpenRouter lists `google/gemini-decision-2` on Vertex as ZDR. The only copy of the [ZDR endpoint list](https://openrouter.ai/api/v1/endpoints/zdr) reachable was from 2026-10-27, before the model existed, and had no Gemini Decision entry. If it is not ZDR-listed, a request with `zdr: true` would find no endpoint; `provider: { only: ["google-vertex"] }` with Safety Retention allowed is the fallback.

### DeepSeek V4.1 Flash 1214's providers

- **DeepSeek first party:** its [privacy policy](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html) (last updated 2026-02-10) says DeepSeek stores personal data in the People's Republic of China, keeps input data for as long as the account exists, and uses personal data to train its models; the opt-out is an email request. The [Open Platform terms](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html) (effective 2026-04-29) are silent on training on API inputs. **Exclude it** (`provider: { ignore: ["deepseek"] }`, or rely on `zdr: true`, which would exclude it by tier).
- **Third-party hosts:** 45 others. The 2026-10-27 copy of the ZDR list showed about 36 ZDR endpoints for earlier V4.1 Flash releases (Fireworks, Nebius, DeepInfra, Together, Baseten, Parasail, Google Vertex and others). It predates 1214, so the 1214 endpoints' tiers are **not confirmed**. The providers page does not show data policies.
- The two cheapest 1214 providers (Relace Prime, PrimaLabs) were not in the October ZDR list for earlier releases. If `zdr: true` excludes them, expect the DeepInfra-to-Fireworks rows of the cost table, not the $0.02 headline.

### Request settings this implies

From [Provider routing](https://openrouter.ai/docs/guides/routing/llms-full.txt):

```json
"provider": {
  "zdr": true,
  "data_collection": "deny",
  "require_parameters": true,
  "ignore": ["deepseek"]
}
```

- `zdr: true` restricts routing to ZDR endpoints and is OR'd with the account setting; it can switch ZDR on, never off.
- `data_collection: "deny"` uses "only providers which do not collect user data."
- Better still, set ZDR on the dedicated key's account or a guardrail, so a code change cannot drop it.
- The docs do not name the error returned when no provider satisfies the constraints.
- Whether the Decisions API honors `zdr` and `data_collection` is not stated: its request has an optional `provider` object, but the guide does not name either field.

## 5. The $50 cap on its own key

From [Limits](https://openrouter.ai/docs/api/reference/limits):

- An API key carries an optional spending cap: `limit`, `limit_reset` (`daily`, `weekly`, `monthly`, or `null` for all-time; windows in UTC, weeks from Monday) and `limit_remaining`. For "$50 total," set `limit` 50 and leave `limit_reset` null.
- When the cap is spent, requests on that key fail with **HTTP 402**, and `error.metadata.limit_source` is `"openrouter_key_limit"`. The exact message text is not quoted.
- `GET https://openrouter.ai/api/v1/key` with the key returns `limit`, `limit_remaining`, and usage totals (`usage`, `usage_daily`, `usage_weekly`, `usage_monthly`). Ops can show the remaining balance from it.
- The account's own balance is separate: "If your account has a negative credit balance, you may see `402` errors." The account needs at least $50 of credit for the key's cap to be the thing that stops it; a 402 for an empty account has a different `limit_source`.
- Paid models "have no platform-level request cap"; some new accounts get a temporary per-model requests-per-minute limit that fails with **429**.
- The Decisions API also returns 402 for insufficient credits, with the message "Insufficient credits. Add more using https://openrouter.ai/credits" ([API reference](https://openrouter.ai/docs/api/api-reference/decisions/submit-a-decisions-request)). It reports exact spend in `usage.cost`, as chat completions does.

**For the build:** treat any 402 from either call as "spent," show the `hello@` message, and stop calling until a person raises the cap. Whether the last request before the cap can overshoot it slightly is not documented.

## 6. How `legislation.yml` calls OpenRouter today

- `.github/workflows/legislation.yml` runs weekly. Its step "Fetch the OpenRouter key" reads **`doula-cloud/doula-cloud-openrouter-api-key`** from GCP Secret Manager with `google-github-actions/get-secretmanager-secrets@v3`, with `continue-on-error: true`, so a missing key skips the summaries. The step "Summarize new bill texts" passes it as `OPENROUTER_API_KEY` to `bun scripts/legislationSummaries.ts`.
- The secret is `google_secret_manager_secret.openrouter_api_key` in `terraform/secrets.tf`, with only the GitHub Actions service account as accessor. Its version is added by hand: `gcloud secrets versions add doula-cloud-openrouter-api-key --project doula-cloud --data-file=-` (`docs/environment.md`).
- `scripts/legislationSummaries.ts` posts to `https://openrouter.ai/api/v1/chat/completions` with a bare `fetch` (no SDK): `model: 'deepseek/deepseek-v4.1-flash-1017'`, `max_tokens: 4000`, `provider: { require_parameters: true }`, and `response_format` with a strict JSON schema. A non-OK response becomes the error string `OpenRouter HTTP <status>: <message>`.

**For the Q&A:** the founder's dedicated key should be a **new secret** (for example `doula-cloud-qa-openrouter-api-key`), mounted into the BFF on Cloud Run, not the legislation key, so the $50 cap and spend stay separate as the founder asked. The same bare-fetch pattern fits the answer call in Go; the classifier call goes to `/api/v1/decisions` with its own body.

## Unknowns, to settle with one real call before the spec is final

1. Whether `google/gemini-decision-2` and `deepseek/deepseek-v4.1-flash-1214` have ZDR endpoints today. Check `https://openrouter.ai/api/v1/endpoints/zdr` with the key, or send one request with `provider: { zdr: true }`.
2. Whether the Decisions API accepts `provider.zdr` and `data_collection`.
3. Which provider OpenRouter actually routes the answer to under those constraints, so the real per-question cost (`usage.cost`) can replace the estimates above.
4. Whether 1214 spends reasoning tokens on a plain question, and whether 1214 or 1017 writes the better answer for a doula.
5. Whether that provider caches the shared prefix, and for how long.
6. The exact 402 message text, and whether a request can overshoot the key's cap.
7. The error OpenRouter returns when no provider satisfies the routing constraints.
