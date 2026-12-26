import { DETAILS, REASONS, TOPICS } from './details.ts';
import type { Detail, Reason, Topic } from './details.ts';

export interface Answer {
  readonly starts: readonly number[];
  readonly remove: readonly {
    readonly first: number;
    readonly last: number;
    readonly why: Reason;
  }[];
  readonly sections: readonly {
    readonly title: string;
    readonly first: number;
    readonly last: number;
    readonly heading_lines: number;
  }[];
  readonly spots: readonly {
    readonly line: number;
    readonly text: string;
    readonly detail: Detail;
    readonly ask: string;
  }[];
  readonly covers: Readonly<Record<Topic, boolean>>;
}

const integer = { type: 'integer' };
const string = { type: 'string' };
const oneOf = (values: readonly string[]) => ({ type: 'string', enum: values });
const list = (items: object) => ({ type: 'array', items });
const shape = (properties: Record<string, object>) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

const removal = shape({ first: integer, last: integer, why: oneOf(REASONS) });
const section = shape({
  title: string,
  first: integer,
  last: integer,
  heading_lines: integer,
});
const spot = shape({
  line: integer,
  text: string,
  detail: oneOf(DETAILS),
  ask: string,
});
const covered = Object.fromEntries(
  TOPICS.map((topic) => [topic, { type: 'boolean' }])
);

export const ANSWER_SCHEMA = shape({
  starts: list(integer),
  remove: list(removal),
  sections: list(section),
  spots: list(spot),
  covers: shape(covered),
});

type Fields = Readonly<Record<string, unknown>>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isInteger = (value: unknown): value is number =>
  Number.isSafeInteger(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const among = (values: readonly string[]) => (value: unknown) =>
  isString(value) && values.includes(value);

function isListOf(
  value: unknown,
  checks: Readonly<Record<string, (field: unknown) => boolean>>
): boolean {
  return (
    Array.isArray(value) &&
    value.every(
      (item: unknown) =>
        isFields(item) &&
        Object.entries(checks).every(([key, check]) => check(item[key]))
    )
  );
}

/**
A host can ignore the schema it was sent, so the shape is checked here too.
*/
export function isAnswer(value: unknown): value is Answer {
  if (!isFields(value)) return false;
  const { starts, remove, sections, spots, covers } = value;
  return (
    Array.isArray(starts) &&
    starts.every(isInteger) &&
    isListOf(remove, {
      first: isInteger,
      last: isInteger,
      why: among(REASONS),
    }) &&
    isListOf(sections, {
      title: isString,
      first: isInteger,
      last: isInteger,
      heading_lines: isInteger,
    }) &&
    isListOf(spots, {
      line: isInteger,
      text: isString,
      detail: among(DETAILS),
      ask: isString,
    }) &&
    isFields(covers) &&
    TOPICS.every((topic) => typeof covers[topic] === 'boolean')
  );
}
