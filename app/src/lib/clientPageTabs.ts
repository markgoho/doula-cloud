/**
The parts of a Client's page after Summary, each a tab named for the section that leads it (ADR-0089).
*/
export const TAB_HEADINGS = ['Visits', 'Care Plan', 'Birth Plan', 'Messages', 'Contract', 'Invoices'] as const;

export type TabHeading = (typeof TAB_HEADINGS)[number];
