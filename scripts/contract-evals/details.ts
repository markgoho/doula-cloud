export const DETAILS = [
  'client_name',
  'practice_name',
  'partner_name',
  'price',
  'hours',
  'hourly_rate',
  'overnight_hours',
  'overnight_rate',
  'due_date',
  'start_date',
  'end_date',
  'included',
  'initials',
  'yes_no',
  'other',
] as const;
export type Detail = (typeof DETAILS)[number];

export const TOPICS = [
  'what_is_included',
  'paying',
  'canceling',
  'on_call',
  'backup_doula',
  'what_a_doula_does_not_do',
  'refunds',
  'photos',
  'privacy',
] as const;
export type Topic = (typeof TOPICS)[number];

export const REASONS = ['signature', 'page', 'note'] as const;
export type Reason = (typeof REASONS)[number];

/**
Where the app falls back to a plain blank, naming the wrong kind loses nothing.
*/
const ALSO_RIGHT: Partial<Record<Detail, readonly Detail[]>> = {
  hours: ['included', 'other'],
  overnight_hours: ['included', 'other'],
  hourly_rate: ['other'],
  overnight_rate: ['other'],
  included: ['other'],
  other: ['included'],
};

export function isSameDetail(expected: Detail, got: Detail): boolean {
  return expected === got || (ALSO_RIGHT[expected] ?? []).includes(got);
}
