#!/usr/bin/env bun
// Scores how well a model reads a doula's own contract into sections, details
// and missing topics (#4593). README.md has the rules and the bar.
//
//   bun scripts/contract-evals/run.ts                      checks the set, free
//   bun scripts/contract-evals/run.ts --rules              scores the patterns in rules.ts, free
//   bun scripts/contract-evals/run.ts --answers run.json   scores a saved run again, free
//   bun scripts/contract-evals/run.ts --model NAME --spend DOLLARS --save run.json
//                                                          asks a model, and costs money
import path from 'node:path'; // node-import:ignore: Bun has no path helpers
import { parseArgs } from 'node:util'; // node-import:ignore: Bun has no flag parser of its own
import { parseJson } from '../parseJson.ts';
import { readAnnotated } from './annotated.ts';
import type { Contract } from './annotated.ts';
import { ask, ceiling } from './ask.ts';
import { gapCheck, printed, report } from './report.ts';
import type { Call, Report } from './report.ts';
import { readByRules } from './rules.ts';
import { rightAnswer } from './score.ts';

const HERE = import.meta.dir;

interface Run {
  readonly model: string;
  readonly calls: readonly Call[];
}

export async function readContracts(directory: string): Promise<Contract[]> {
  const names = await Array.fromAsync(new Bun.Glob('*.txt').scan(directory));
  const files = names.toSorted((a, b) => a.localeCompare(b));
  return Promise.all(
    files.map(async (name) => {
      const text = await Bun.file(path.join(directory, name)).text();
      return readAnnotated(path.basename(name, '.txt'), text);
    })
  );
}

const free = (contracts: readonly Contract[], read: typeof rightAnswer) =>
  contracts.map((contract) => ({
    contract: contract.id,
    answer: read(contract),
    seconds: 0,
    usd: 0,
  }));

/**
Asks one at a time, and stops before a call that could pass the limit.
*/
export async function askAll(
  contracts: readonly Contract[],
  limits: { readonly runs: number; readonly spend: number },
  instructions: string,
  askOne: (contract: Contract) => Promise<Call>
): Promise<{ calls: Call[]; stopped: boolean }> {
  const calls: Call[] = [];
  let spent = 0;
  for (let run = 0; run < limits.runs; run += 1) {
    for (const contract of contracts) {
      if (spent + ceiling(instructions, contract) > limits.spend) {
        return { calls, stopped: true };
      }
      const call = await askOne(contract);
      spent += call.usd;
      calls.push(call);
    }
  }
  return { calls, stopped: false };
}

function show(
  title: string,
  contracts: readonly Contract[],
  calls: readonly Call[]
): Report {
  const got = report(contracts, calls);
  console.log(printed(title, got.checks));
  return got;
}

/**
True when every line of the bar is met.
*/
export function isBarMet(contracts: readonly Contract[], run: Run): boolean {
  const heldIds = new Set(
    contracts.filter((each) => each.isHeldOut).map((each) => each.id)
  );
  const openCalls = run.calls.filter((call) => !heldIds.has(call.contract));
  const heldCalls = run.calls.filter((call) => heldIds.has(call.contract));
  const open = show(`${run.model}, open contracts`, contracts, openCalls);
  let checks = [...open.checks];
  if (heldCalls.length > 0) {
    // Totals only. Reading where a held-out contract went wrong and changing
    // the instructions for it would make it one more open contract.
    const held = show(`${run.model}, held out`, contracts, heldCalls);
    const gap = gapCheck(open, held);
    console.log(printed('Open against held out', [gap]));
    checks = [...checks, ...held.checks, gap];
  }
  if (open.went.length > 0) {
    console.log('\nWhere the open contracts went wrong:');
    for (const each of open.went) console.log(`  ${each}`);
  }
  return checks.every((check) => check.isMet);
}

async function wasBarMet(): Promise<boolean> {
  const { values } = parseArgs({
    options: {
      rules: { type: 'boolean', default: false },
      answers: { type: 'string' },
      model: { type: 'string' },
      host: { type: 'string' },
      effort: { type: 'string' },
      runs: { type: 'string', default: '5' },
      spend: { type: 'string' },
      save: { type: 'string' },
      also: { type: 'string' },
      'held-out': { type: 'boolean', default: false },
    },
  });
  const contracts = await readContracts(path.join(HERE, 'contracts'));
  if (values.also) contracts.push(...(await readContracts(values.also)));

  if (values.answers) {
    const text = await Bun.file(values.answers).text();
    return isBarMet(contracts, parseJson<Run>(text));
  }
  if (values.rules) {
    const calls = free(contracts, readByRules);
    return isBarMet(contracts, { model: 'Patterns, no model', calls });
  }
  if (!values.model) {
    console.log(`${contracts.length} contracts read.`);
    const calls = free(contracts, rightAnswer);
    return isBarMet(contracts, { model: 'The right answers', calls });
  }

  const limits = { runs: Number(values.runs), spend: Number(values.spend) };
  if (!(limits.spend > 0) || !(limits.runs > 0) || !values.save) {
    throw new Error(
      'A model costs money. Give --spend with the most it may cost in dollars, and --save with a file for its answers.'
    );
  }
  const instructions = await Bun.file(
    path.join(HERE, 'instructions.txt')
  ).text();
  const model = {
    name: values.model,
    host: values.host,
    effort: values.effort,
  };
  // A cloud thread's own proxy signs the calls, so there the key isn't set.
  const key = process.env['OPENROUTER_API_KEY'] ?? 'not-set';
  const { calls, stopped } = await askAll(
    contracts.filter((each) => values['held-out'] || !each.isHeldOut),
    limits,
    instructions,
    (contract) => ask(model, instructions, contract, key)
  );
  const run: Run = { model: values.model, calls };
  await Bun.write(values.save, JSON.stringify(run, null, 2));
  const isMet = isBarMet(contracts, run);
  if (stopped) console.log(`\nStopped early, to stay under $${limits.spend}.`);
  return isMet && !stopped;
}

if (import.meta.main) {
  process.exitCode = (await wasBarMet()) ? 0 : 1;
}
