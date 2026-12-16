const SETTLE_MS = 250;
const STEPPING_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

export interface ChangeHow {
	replace: boolean;
	changed: readonly string[];
}

export type OnChangeApply = (how: ChangeHow) => boolean | void;

function changeControlOf(target: EventTarget | null) {
	if (target instanceof HTMLSelectElement) return target;
	if (target instanceof HTMLInputElement && (target.type === 'checkbox' || target.type === 'radio')) return target;
	return;
}

/**
 * What a bar of filters does when a box, a radio or a select changes: waits
 * 250ms for the next change, holds a select the keyboard stepped until Enter
 * or until focus leaves it, and sends once. The first change after a control
 * gains focus adds a history entry and the ones that follow replace it. Typed
 * fields never trigger it. The form's own handlers call these methods.
 */
export class ChangeApply {
	readonly #onChange: () => OnChangeApply | undefined;
	#settleTimer: ReturnType<typeof setTimeout> | undefined;
	#changedNames: string[] = [];
	#heldSelect: HTMLSelectElement | undefined;
	#isStepping = false;
	#focusedControl: unknown;
	#hasPushed = false;

	cancel = () => {
		clearTimeout(this.#settleTimer);
		this.#settleTimer = undefined;
	};

	handleChange = (event: Event) => {
		const control = changeControlOf(event.target);
		if (!control || !this.#onChange()) return;
		this.#noteFocus(control);
		if (control.name && !this.#changedNames.includes(control.name)) this.#changedNames.push(control.name);
		const wasStepped = this.#isStepping;
		this.#isStepping = false;
		if (wasStepped && control instanceof HTMLSelectElement) {
			this.#heldSelect = control;
			this.cancel();
			return;
		}
		this.#settle();
	};

	handleKeydown = (event: KeyboardEvent) => {
		if (!(event.target instanceof HTMLSelectElement)) return;
		if (event.key === 'Enter' && this.#heldSelect === event.target) {
			event.preventDefault();
			this.#send();
			return;
		}
		const isModified = event.altKey || event.ctrlKey || event.metaKey;
		if (!isModified && (STEPPING_KEYS.has(event.key) || event.key.length === 1)) this.#isStepping = true;
	};

	handleKeyup = () => {
		this.#isStepping = false;
	};

	handleFocusin = (event: FocusEvent) => {
		const control = changeControlOf(event.target);
		if (control) this.#noteFocus(control);
	};

	handleFocusout = (event: FocusEvent) => {
		if (event.target === this.#heldSelect) this.#settle();
		const to = event.relatedTarget;
		if (!(to instanceof Node) || !(event.currentTarget as HTMLElement).contains(to)) this.#focusedControl = undefined;
	};

	handleSubmit = () => {
		this.cancel();
		this.#heldSelect = undefined;
		this.#changedNames = [];
	};

	handlePopstate = () => {
		this.#hasPushed = false;
	};

	constructor(onChange: () => OnChangeApply | undefined) {
		this.#onChange = onChange;
	}

	#noteFocus(control: HTMLInputElement | HTMLSelectElement) {
		// A radio group is one control: arrowing moves focus from one radio to the next.
		const identity = control instanceof HTMLInputElement && control.type === 'radio' ? `radio:${control.name}` : control;
		if (identity === this.#focusedControl) return;
		this.#focusedControl = identity;
		this.#hasPushed = false;
	}

	#send() {
		this.cancel();
		this.#heldSelect = undefined;
		const how = { replace: this.#hasPushed, changed: this.#changedNames };
		this.#changedNames = [];
		if (this.#onChange()?.(how) !== false) this.#hasPushed = true;
	}

	#settle() {
		this.cancel();
		this.#settleTimer = setTimeout(() => this.#send(), SETTLE_MS);
	}
}
