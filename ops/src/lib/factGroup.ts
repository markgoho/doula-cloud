export type GroupedFact = { label: string; value: string; href?: string };

/**
A few facts under a heading of their own, on a record's page.
*/
export type FactGroup = { heading: string; rows: GroupedFact[] };
