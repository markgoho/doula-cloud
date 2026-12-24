import type { Attachment } from 'svelte/attachments';

/*
 * What Escape does in a form with a Cancel (#4559, DESIGN.md "Escape in a
 * form"): it is Cancel until something has been typed or chosen, and after
 * that it does nothing, so only Cancel puts an answer away.
 */
const ANSWERED = 'data-answered';

/**
 * Put on the element that holds a form's fields and its Cancel. In a `Dialog`
 * or a `Drawer` an Escape with nothing answered is left to the panel, which
 * closes itself; `isStep` is for a step inside the panel, where Cancel goes
 * back to the panel and not out of it.
 */
export function cancelOnEscape(onCancel: () => void, { isStep = false }: { isStep?: boolean } = {}): Attachment<HTMLElement> {
	return (node) => {
		const markAnswered = () => node.setAttribute(ANSWERED, '');
		// A half-typed date has no value yet and fires no `input`.
		function markHalfTyped({ target }: Event) {
			if (target instanceof HTMLInputElement && target.validity.badInput) markAnswered();
		}
		function handleKeydown(event: KeyboardEvent) {
			if (event.key !== 'Escape' || event.isComposing) return;
			const isAnswered = node.hasAttribute(ANSWERED);
			if (!isAnswered && !isStep && node.closest('dialog')) return;
			event.preventDefault();
			event.stopPropagation();
			if (!isAnswered) onCancel();
		}
		node.addEventListener('input', markAnswered);
		node.addEventListener('change', markAnswered);
		node.addEventListener('keyup', markHalfTyped);
		node.addEventListener('keydown', handleKeydown);
		return () => {
			node.removeAttribute(ANSWERED);
			node.removeEventListener('input', markAnswered);
			node.removeEventListener('change', markAnswered);
			node.removeEventListener('keyup', markHalfTyped);
			node.removeEventListener('keydown', handleKeydown);
		};
	};
}

/**
 * For a panel's own window listener: Escape pressed with focus outside the
 * form (the heading, the Close button) keeps a panel that holds an answer. A
 * modal opened over this one takes its own Escape.
 */
export function didHoldPanel(event: KeyboardEvent, panel: HTMLDialogElement | undefined): boolean {
	if (event.key !== 'Escape' || !panel?.open || !panel.querySelector('[data-answered]')) return false;
	if ([...document.querySelectorAll('dialog:modal')].some((dialog) => dialog !== panel)) return false;
	event.preventDefault();
	return true;
}
