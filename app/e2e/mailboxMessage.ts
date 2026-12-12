// One captured message. `seq` is arrival order and it is deliberately
// the only ordering the inbox shows -- see the clock note on `label` in
// mailbox.ts. Kept apart from mailbox.ts, which starts a server when it
// loads, so a file that only reads the message type does not pull the
// server into its own type check.
export type Captured = {
	id: string;
	seq: number;
	to: string;
	from: string;
	replyTo: string;
	subject: string;
	text: string;
	label: string;
};
