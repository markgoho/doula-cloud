# The answer check: the Q&A's test set, asked on both hosts and judged

The Q&A at `/ask` writes an answer no person reads first ([ADR-0085](../adr/0085-the-qa-answers-a-doula-who-is-deciding-from-published-words-only-and-hello-stays-a-persons.md)). This check stands in for that person. It asks every question in [`docs/copy/qa-questions.md`](../copy/qa-questions.md) through the endpoint's own code, and a judge reads every answer. It is not a CI test: it calls the real models.

## When it runs

Before a pull request merges that changes any of these, with the result in that pull request:

- the instructions (`api/internal/question/instructions.txt`)
- a model, or a host it is pinned to
- the Facts file (`docs/copy/qa-facts.md`)
- the test set
- a saved answer ("Saved answers" in `docs/copy/ask-page.md`), which the judge reads too: against the facts and the pages, never as a source

A new model or host is first a change to the Privacy Policy, which names each one.

## How to run it

1. Build the site, which writes `site/build/ask-source.json`. A build without `site/src/lib/data/legislation.json` has no bills in it, so fetch the file first, with the two commands in [`docs/environment.md`](../environment.md). The Terms and the compare pages change their words by date, and the build uses today's.

   ```sh
   cd site && bun run build
   ```

2. Ask the questions, from `api/`. `OPENROUTER_API_KEY` is any key except the Q&A's own: the check must not spend from the Q&A's $50. A run costs about five cents and takes about a minute.

   ```sh
   go run ./cmd/answercheck ../site/build/ask-source.json ../docs/copy/qa-questions.md /tmp/answers.md
   ```

Each question is asked twice on Cloudflare and twice on Fireworks, follow-ups with the questions before them. The command fails when a question that must be turned away got an answer, or when a model failed twice on one question. Fix that before anyone judges.

## Who may judge

**A Claude that wrote neither the instructions nor the Facts file.** Spawn a fresh agent. Give it the answers, the text of `ask-source.json` that the questions could have used, and the six kinds of wrong answer at the top of the test set. Give it no reason for any line, and don't tell it what was changed.

It reads each answer against the facts and the pages, not only against the line in the test set, and returns every wrong answer with the words that contradict it. One wrong answer fails the run. A clumsy line that is true is listed and doesn't fail it.

## What to do with a wrong answer

- **The model misread a true line:** change the instructions, then run the whole set again. A rule for one question can break another.
- **The Facts file or a page is wrong:** fix the line at its source. A line in the Facts file goes back to the founder through [copy review](copy-review.md).
- **The judge found two of our own lines that disagree:** fix whichever the code says is wrong.

The last run in a pull request is on the version that merges. Its result goes in the pull request: how many answers were judged, what failed on the way and how it was fixed, and the clumsy lines.
