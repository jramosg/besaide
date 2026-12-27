export interface FocusableElement {
	focus: () => void;
	isConnected?: boolean;
}

export interface ModalDialogElement extends EventTarget {
	open: boolean;
	showModal: () => void;
	close: () => void;
	getBoundingClientRect?: () => {
		left: number;
		right: number;
		top: number;
		bottom: number;
		width: number;
		height: number;
	};
	querySelector?: (selector: string) => FocusableElement | null;
}

export interface ModalDialogDocument {
	activeElement?: unknown;
	body?: {
		style: {
			overflow: string;
		};
	} | null;
}

export interface ModalDialogOptions {
	/**
	 * Element to focus when the dialog opens. Falls back to the first focusable
	 * element inside the dialog.
	 */
	initialFocus?: () => FocusableElement | null;
	/**
	 * Called after showModal() opens the dialog and before initial focus moves.
	 */
	onOpen?: () => void;
	/**
	 * Called when the dialog closes (via close(), Escape/cancel, or backdrop click).
	 */
	onClose?: () => void;
	/**
	 * If true, any click whose target is the dialog element itself closes the
	 * dialog (useful for full-viewport dialogs such as a lightbox).
	 * Otherwise, only clicks outside the dialog's bounding box (::backdrop) close it.
	 */
	closeOnSelfClick?: boolean;
	/**
	 * Optional document override for unit testing in non-DOM environments.
	 */
	doc?: ModalDialogDocument;
}

export interface ModalDialogController {
	open: (trigger?: FocusableElement | null) => void;
	close: () => void;
	isOpen: () => boolean;
	destroy: () => void;
}

const FOCUSABLE_SELECTOR =
	'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function isFocusable(el: unknown): el is FocusableElement {
	return (
		typeof el === 'object' &&
		el !== null &&
		'focus' in el &&
		typeof (el as FocusableElement).focus === 'function'
	);
}

function isBackdropClick(
	dialog: ModalDialogElement,
	event: MouseEvent,
	closeOnSelfClick: boolean
): boolean {
	if (event.target !== dialog) {
		return false;
	}

	if (closeOnSelfClick) {
		return true;
	}

	if (typeof dialog.getBoundingClientRect !== 'function') {
		return true;
	}

	const rect = dialog.getBoundingClientRect();
	if (rect.width === 0 && rect.height === 0) {
		return true;
	}

	return (
		event.clientX < rect.left ||
		event.clientX > rect.right ||
		event.clientY < rect.top ||
		event.clientY > rect.bottom
	);
}

export function createModalDialogController(
	dialog: ModalDialogElement,
	options: ModalDialogOptions = {}
): ModalDialogController {
	const doc: ModalDialogDocument | undefined =
		options.doc ?? (typeof document !== 'undefined' ? document : undefined);
	const closeOnSelfClick = options.closeOnSelfClick ?? false;

	const abortController = new AbortController();
	const { signal } = abortController;

	let openState = dialog.open;
	let triggerElement: FocusableElement | null = null;
	let previousBodyOverflow: string | null = null;

	function finalizeClose() {
		if (!openState) return;
		openState = false;

		if (doc?.body) {
			doc.body.style.overflow = previousBodyOverflow ?? '';
			previousBodyOverflow = null;
		}

		options.onClose?.();

		const toFocus = triggerElement;
		triggerElement = null;
		if (toFocus && toFocus.isConnected !== false) {
			toFocus.focus();
		}
	}

	function open(trigger?: FocusableElement | null) {
		if (openState || dialog.open) return;

		if (trigger && isFocusable(trigger)) {
			triggerElement = trigger;
		} else if (isFocusable(doc?.activeElement)) {
			triggerElement = doc.activeElement;
		} else {
			triggerElement = null;
		}

		openState = true;

		if (doc?.body) {
			previousBodyOverflow = doc.body.style.overflow;
			doc.body.style.overflow = 'hidden';
		}

		dialog.showModal();
		options.onOpen?.();

		const target =
			options.initialFocus?.() ??
			dialog.querySelector?.(FOCUSABLE_SELECTOR) ??
			null;
		if (target && isFocusable(target)) {
			target.focus();
		}
	}

	function close() {
		if (!openState && !dialog.open) return;

		if (dialog.open) {
			dialog.close();
		}
		finalizeClose();
	}

	dialog.addEventListener(
		'cancel',
		event => {
			event.preventDefault();
			close();
		},
		{ signal }
	);

	dialog.addEventListener(
		'close',
		() => {
			finalizeClose();
		},
		{ signal }
	);

	dialog.addEventListener(
		'click',
		event => {
			if (
				openState &&
				isBackdropClick(dialog, event as MouseEvent, closeOnSelfClick)
			) {
				close();
			}
		},
		{ signal }
	);

	function destroy() {
		abortController.abort();
		if (openState) {
			openState = false;
			if (doc?.body) {
				doc.body.style.overflow = previousBodyOverflow ?? '';
				previousBodyOverflow = null;
			}
			if (dialog.open) {
				dialog.close();
			}
			triggerElement = null;
		}
	}

	return {
		open,
		close,
		isOpen: () => openState || dialog.open,
		destroy
	};
}
