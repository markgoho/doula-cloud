# How can a GitHub Actions workflow call Claude after a push to keep Help up to date, and what does it cost?

Research question, from [#4299](https://github.com/markgoho/doula-cloud/issues/4299), on the map [#4298](https://github.com/markgoho/doula-cloud/issues/4298). Every web source below was read on **2026-12-23**, and so were the repository files and GitHub API answers. Web pages were read through a fetch tool that sometimes summarizes, so claims are paraphrased rather than quoted. Token counts are estimates: there is no Claude credential to measure them with.

## Recommendation

1. **A script that calls the Claude API, with no tools**, in the shape of `scripts/legislationSummaries.ts`: the script gathers the diff, pages and screenshots, the model returns structured data, and the script writes the files. Not the Claude Code GitHub Action.
2. **Credential: Anthropic Workload Identity Federation (WIF)** from GitHub's OIDC token, with the federation rule pinned to `trunk`. No Claude secret is stored, and neither an API key nor a subscription token is needed.
3. **Models:** Claude Haiku 5.5 for the yes/no pass, Claude Sonnet 5.6 for writing and for the fresh review the map requires.
4. **Cost: about $35 a month** (range about $15 to $110). If the founder holds a Max, Ultra or Team plan, its included API credits cover this.
5. **Publishing: a pull request opened by a custom GitHub App** with Contents and Pull requests write. Its private key is the one long-lived secret the design needs.

## 1. The routes

| Route | What it is for | Notes |
| - | - | - |
| Claude API through an SDK or `curl` | Your own program sends one request and reads one answer | Accepts WIF. No agent loop unless you write one. |
| Claude Code headless (`claude -p`) | An agent with file and shell tools, in a script | `--allowedTools`, `--permission-mode dontAsk`, `--json-schema`; the JSON output reports `total_cost_usd`. |
| Claude Code GitHub Action (`anthropics/claude-code-action@v1`) | The same agent, wired to GitHub events | Built for `@claude` mentions and automation prompts. |
| Claude through Google Cloud, Bedrock or Foundry | The same models billed by the cloud provider | Signs in through that cloud's OIDC federation. |

Sources: [WIF with GitHub Actions](https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions), [headless mode](https://code.claude.com/docs/en/headless), [Claude Code GitHub Actions](https://code.claude.com/docs/en/github-actions), [cloud providers](https://code.claude.com/docs/en/github-actions-cloud-providers).

Two facts narrow this:

- **The Action does not handle `push`.** Its [`context.ts` on `main`](https://github.com/anthropics/claude-code-action/blob/main/src/github/context.ts) handles issue and pull request events, `workflow_dispatch`, `repository_dispatch`, `schedule` and `workflow_run`, and throws on anything else. This was read from a summary of that file and not tried. A batched run would use `schedule` anyway.
- **Without `--bare`, `claude -p` loads the repository's `CLAUDE.md`, hooks and `.mcp.json`; with `--bare` it reads neither a subscription token nor the federation variables** ([headless](https://code.claude.com/docs/en/headless), [authentication](https://code.claude.com/docs/en/authentication)). So headless with WIF means loading this repository's whole agent setup on every run.

## 2. Credentials

| Route | Credential | Long-lived secret? |
| - | - | - |
| API or SDK | WIF, or `ANTHROPIC_API_KEY` | None with WIF |
| GitHub Action | WIF inputs (`anthropic_federation_rule_id`, `anthropic_organization_id`), API key, or `CLAUDE_CODE_OAUTH_TOKEN` | None with WIF |
| Google Cloud | The repository's existing WIF pool and a service account with `aiplatform.endpoints.predict` | None |

**WIF with Anthropic.** The workflow needs `id-token: write`. In the Claude Console the founder creates a service account, registers GitHub's issuer and writes a federation rule. The rule's subject for this repository would be `repo:markgoho/doula-cloud:ref:refs/heads/trunk`, which covers push and scheduled runs on `trunk` and not pull requests. A successful exchange returns a short-lived token; the SDKs do the exchange themselves. Source: [WIF with GitHub Actions](https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions).

**Subscription token.** `claude setup-token` makes a one-year token for Pro, Max, Ultra, Team or Enterprise, and the Action's setup page documents storing it as a repository secret ([authentication](https://code.claude.com/docs/en/authentication), [GitHub Actions](https://code.claude.com/docs/en/github-actions)). The [legal page](https://code.claude.com/docs/en/legal-and-compliance) says OAuth sign-in is meant for ordinary use of Claude Code and Anthropic's own apps, that developers building on Claude should use API keys or a cloud provider, and that advertised limits assume individual use. The [Consumer Terms](https://www.anthropic.com/legal/consumer-terms) bar automated access except with an API key or where Anthropic permits it. So it is documented for the Action, is not for a script calling the API, and whether an unattended publisher is ordinary use is not settled by these pages. It is also one person's token and a long-lived secret. **Do not use it.** An API key is not required either, because WIF replaces it.

**Google Cloud instead.** Model prices on the global endpoint match Anthropic's ([Google partner model pricing](https://cloud.google.com/model-garden/partner-models/pricing)). It would be one bill and a Terraform-managed identity (`docs/adr/0034`: a person or the merging session applies it, never CI). Against it: model access has to be enabled in the project, nothing in `terraform/` mentions the API today, the quota a new project gets was not found, and subscription API credits do not apply to cloud platforms. It is a sound second choice.

## 3. Cost

Prices per million tokens ([Anthropic pricing](https://platform.claude.com/docs/en/about-claude/pricing)):

| Model | Input | Cache write (5 min) | Cache read | Output |
| - | - | - | - | - |
| Haiku 5.5, prompt up to 100,000 tokens | $0.10 | $0.125 | $0.01 | $0.50 |
| Haiku 5.5, prompt over 100,000 tokens | $0.50 | $0.625 | $0.05 | $2.50 |
| Sonnet 5.6 | $2 | $2.50 | $0.10 | $10 |
| Opus 5.6 | $4 | $5 | $0.20 | $20 |

**Volume.** At most one run every 30 minutes is at most 48 a day, 1,440 in 30 days, whatever the commit count. A run with no new commit calls nothing.

**Diff size, measured.** The patches under `app/src/routes` and `app/src/lib`, specs left out, with commit messages: the last 40 commits touching those paths were 728,254 bytes, and the last 24 hours (116 commits) were 1,993,980 bytes. At about 4 bytes a token, plus about 30% for the newer tokenizer, that is about 240,000 and 650,000 tokens.

**Yes/no pass**, with 8,000 tokens a run of instructions and page index, and 500 out:

- Ordinary (1,200 runs): 1,200 × 8,000 = 9.6 M, plus 30 × 0.24 M = 7.2 M, so 16.8 M in and 0.6 M out.
  - Haiku 5.5: 16.8 × $0.10 + 0.6 × $0.50 = **$1.98**
  - Sonnet 5.6: 16.8 × $2 + 0.6 × $10 = $39.60
- Heavy (1,440 runs): 11.5 M + 19.5 M = 31 M in, 0.72 M out. Haiku 5.5: **$3.46**.

A batch over 100,000 tokens pays Haiku's higher price; cut or split the diff before that.

**Screenshots.** An image costs ⌈width/28⌉ × ⌈height/28⌉ tokens, at most 4,784 on these models ([vision](https://platform.claude.com/docs/en/build-with-claude/vision)). A 1280×800 shot is 46 × 29 = 1,334. Eight shots are 10,672.

**Writing pass**, one call: 30,000 text + 10,672 image ≈ 41,000 in and 3,000 out. Sonnet 5.6: 0.041 × $2 + 0.003 × $10 = **$0.112**. The review pass is taken to be the same size.

**How often a page needs writing is a guess** (the yes/no pass has never run): 60, 150 or 480 times a month.

| Month | Yes/no | Write | Review | Total |
| - | - | - | - | - |
| Quiet (60 writes) | $1.98 | $6.72 | $6.72 | **$15** |
| Middle (150) | $1.98 | $16.80 | $16.80 | **$36** |
| Heavy (480, big diffs) | $3.46 | $53.76 | $53.76 | **$111** |

**For comparison, an agent with tools** resends its context each turn. Taking 150,000 cache-write, 600,000 cache-read and 10,000 output tokens a writing pass: Sonnet 5.6 is 0.15 × $2.50 + 0.6 × $0.10 + 0.01 × $10 = $0.535 (**$80** for 150 passes); Opus 5.6 is $0.75 + $0.12 + $0.20 = $1.07 (**$161**). Review passes come on top.

**Included credits.** Max includes $100 of API credit a month, Ultra $200, Team up to $500. They cover the API and the Agent SDK, not Claude Code and not cloud platforms, and they do not roll over ([API credits for subscribers](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers)). With no plan, credit is bought in the Console, minimum $5 ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)).

**Spend cap.** A Console workspace can carry its own monthly spend limit and rate limits ([workspaces](https://platform.claude.com/docs/en/manage-claude/workspaces)).

**Actions minutes.** Free on standard runners while the repository is public, which it still is (`gh repo view`, 2026-12-23). Private on Pro: $18 of compute included, then $0.006 a Linux 2-core minute ([GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions)). Self-hosted runners (`docs/adr/0064`) cost no minutes, but jobs that use WIF stay GitHub-hosted under that ADR. Capturing screenshots, not the model, would be most of the minutes.

## 4. Permissions, and limits on a hostile diff

A commit message or diff is input to the model, and the model's output becomes a public page nobody reads first. Every trunk commit goes through a pull request the founder's side merges, so the likelier source is text copied from outside (a dependency bump's notes, a pasted issue) rather than a stranger.

**One finding decides the design.** `terraform/iam.tf` binds both the deploy and the plan service accounts to every workflow run of this repository (`attribute.repository`), and Anthropic's WIF also needs `id-token: write`. **An agent with a shell in a job holding `id-token: write` could request a Google token and act as the deploy account.** A script that gives the model no tools has no such path. The Action's [security page](https://github.com/anthropics/claude-code-action/blob/main/docs/security.md) says its own command review is not a security boundary and that commands can still reach the job's credentials.

Shape of the workflow:

| Job | Permissions | Holds |
| - | - | - |
| Screenshots | `contents: read` | Seeded demo data only |
| Model (yes/no, write, review) | `contents: read`, `id-token: write` | The Claude token; no GitHub write token; no tools for the model |
| Publish | `contents: read`, `id-token: write` | Runs no model; reads the App key and opens the pull request |

The limits:

- The model returns data against a schema, never Svelte or raw HTML. The site renders it, with links limited to `doula.cloud`.
- The publish step, outside the model, refuses any path outside the Help content folder under `site/` and any file type but text and the captured images. No source found scopes a GitHub token to paths, so this check is the limit; a CI check on the App's pull requests would repeat it.
- Commit text reaches scripts through files or environment variables, never `${{ }}` inside `run:` ([GitHub secure use](https://docs.github.com/en/actions/reference/security/secure-use)).
- Default `GITHUB_TOKEN` permission is already read (`gh api .../actions/permissions/workflow`). Pin third-party actions to a commit SHA ([same page](https://docs.github.com/en/actions/reference/security/secure-use)).
- A workspace spend limit and `timeout-minutes` cap a runaway.
- None of this stops the model from writing something false in allowed Markdown. The review pass, the copy checks and the founder's list of changed lines are what catch that.

If the Action is used anyway: give it no Bash, pass a custom App token rather than installing the Claude App (whose permission set includes Workflows, Administration read and more: [GitHub Actions page](https://code.claude.com/docs/en/github-actions)), and note that scheduled runs are attributed to a user and rejected if that actor is a bot.

## 5. Does a pull request opened with `GITHUB_TOKEN` get its checks?

**No, not unattended, for two reasons.**

1. The repository setting that lets Actions create pull requests is off (`can_approve_pull_request_reviews: false` from the API), and it is off by default on personal repositories ([Actions settings](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository)). So the workflow cannot open one today.
2. With it on, GitHub's page says `pull_request` runs from a `GITHUB_TOKEN` pull request are created but wait for a person with write access to approve them ([triggering a workflow](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)). The comment in `legislation.yml` says no workflow starts at all; either way nothing runs by itself. A push by that token starts no workflow.

The `Require PR on trunk` ruleset requires 12 checks and zero approvals (`gh api .../rulesets/21942772`).

Ways out:

- **A custom GitHub App token** (recommended). Its pull requests run checks normally ([same page](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)). Keep the private key in Secret Manager and read it through the existing Google WIF, as other workflows read their keys, so no Actions secret is added. Enable auto-merge with the same App token; by the rule above, a merge made with `GITHUB_TOKEN` would likely not start the trunk deploy (inference, not tested).
- **No pull request**, as `legislation.yml` does: commit the Help content to a data branch and `gh workflow run firebase-hosting-merge.yml`. No App and no new secret, and only Help files can be in the commit. The cost is that the trunk checks do not run; the workflow has to run the copy checks and the site build itself. This is the fallback if the App or the lag is unwanted.

**Lag.** Up to 30 minutes waiting for the batch, a few minutes of model calls and screenshots, 13 to 18 minutes of checks (the map's figure for `trunk`; a site-only change should skip jobs), then the deploy: close to the hour in the worst case. GitHub also delays and can drop scheduled runs under load, mostly at the start of an hour ([events](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)). A script, unlike the Action, can trigger on `push` with a concurrency group and batch that way.

## Where this differs from the map's notes

- "No model credential": there is none for Claude, but `legislation.yml` already calls a model (DeepSeek through OpenRouter) with a key in Secret Manager.
- "About 40 commits a day": 16 to 20 December had 20 to 41; 22 December had 94 and 23 December 92 by the time of reading (`git log`, author dates). Batching keeps the run count capped, and the heavy row prices the larger diffs.
- The ruleset now lists 12 required checks; `legislation.yml` and `docs/adr/0064` say eleven.
- `docs/adr/0064` planned the move to private for early December; the repository is still public.

## What stays unknown

- Which Claude plan the founder holds, and so whether the credits apply. Only the founder knows.
- How often a change really needs a page written, and real token counts. The first week's `usage` fields answer both.
- Whether Haiku 5.5 judges the yes/no question well enough. A test over past commits would tell; Sonnet 5.6 for that pass costs about $40 instead of $2.
- Google's quota and model access for Claude in the `doula-cloud` project.
- Nothing here was run: the federation exchange, the App pull request, the auto-merge deploy and the Action's `push` refusal are from documentation.
