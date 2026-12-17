import { describe, expect, it, vi } from 'vitest';
import {
	createModalDialogController,
	type FocusableElement,
	type ModalDialogDocument,
	type ModalDialogElement
} from '@/utils/modalDialog';

class FakeDialog extends EventTarget implements ModalDialogElement {
	open = false;
	showModal = vi.fn(() => {
		this.open = true;
	});
	close = vi.fn(() => {
		this.open = false;
		this.dispatchEvent(new Event('close'));
	});
	rect = {
		left: 100,
		right: 500,
		top: 0,
		bottom: 600,
		width: 400,
		height: 600
	};
	firstFocusable: FocusableElement | null = null;

	getBoundingClientRect() {
		return this.rect;
	}

	querySelector() {
		return this.firstFocusable;
	}
}

function createFakeDoc(activeElement?: FocusableElement): ModalDialogDocument {
	return {
		activeElement,
		body: {
			style: {
				overflow: ''
			}
		}
	};
}

describe('createModalDialogController', () => {
	it('opens with showModal(), locks body scroll, and moves initial focus', () => {
		const dialog = new FakeDialog();
		const trigger: FocusableElement = { focus: vi.fn(), isConnected: true };
		const closeButton: FocusableElement = { focus: vi.fn(), isConnected: true };
		const onOpen = vi.fn();
		const doc = createFakeDoc(trigger);

		const controller = createModalDialogController(dialog, {
			initialFocus: () => closeButton,
			onOpen,
			doc
		});

		controller.open(trigger);

		expect(dialog.showModal).toHaveBeenCalledTimes(1);
		expect(dialog.open).toBe(true);
		expect(controller.isOpen()).toBe(true);
		expect(doc.body?.style.overflow).toBe('hidden');
		expect(onOpen).toHaveBeenCalledTimes(1);
		expect(closeButton.focus).toHaveBeenCalledTimes(1);
	});

	it('falls back to document.activeElement as trigger and first focusable element on open', () => {
		const dialog = new FakeDialog();
		const firstControl: FocusableElement = {
			focus: vi.fn(),
			isConnected: true
		};
		dialog.firstFocusable = firstControl;
		const activeTrigger: FocusableElement = {
			focus: vi.fn(),
			isConnected: true
		};
		const doc = createFakeDoc(activeTrigger);

		const controller = createModalDialogController(dialog, { doc });
		controller.open();

		expect(firstControl.focus).toHaveBeenCalledTimes(1);

		controller.close();
		expect(activeTrigger.focus).toHaveBeenCalledTimes(1);
	});

	it('dismisses on Escape (cancel event), unlocks scroll, invokes onClose, and restores focus', () => {
		const dialog = new FakeDialog();
		const trigger: FocusableElement = { focus: vi.fn(), isConnected: true };
		const closeButton: FocusableElement = { focus: vi.fn(), isConnected: true };
		const onClose = vi.fn();
		const doc = createFakeDoc(trigger);

		const controller = createModalDialogController(dialog, {
			initialFocus: () => closeButton,
			onClose,
			doc
		});

		controller.open(trigger);

		const cancelEvent = new Event('cancel', { cancelable: true });
		dialog.dispatchEvent(cancelEvent);

		expect(cancelEvent.defaultPrevented).toBe(true);
		expect(dialog.close).toHaveBeenCalledTimes(1);
		expect(dialog.open).toBe(false);
		expect(controller.isOpen()).toBe(false);
		expect(doc.body?.style.overflow).toBe('');
		expect(onClose).toHaveBeenCalledTimes(1);
		expect(trigger.focus).toHaveBeenCalledTimes(1);
	});

	it('closes on backdrop click outside dialog bounds but ignores clicks inside dialog bounds', () => {
		const dialog = new FakeDialog();
		const trigger: FocusableElement = { focus: vi.fn(), isConnected: true };
		const doc = createFakeDoc(trigger);

		const controller = createModalDialogController(dialog, { doc });
		controller.open(trigger);

		// Click inside dialog bounds (x: 200 is between 100 and 500)
		const insideClick = new Event('click');
		Object.defineProperty(insideClick, 'clientX', { value: 200 });
		Object.defineProperty(insideClick, 'clientY', { value: 200 });
		dialog.dispatchEvent(insideClick);

		expect(dialog.open).toBe(true);
		expect(trigger.focus).not.toHaveBeenCalled();

		// Click on backdrop outside dialog bounds (x: 50 < left: 100)
		const backdropClick = new Event('click');
		Object.defineProperty(backdropClick, 'clientX', { value: 50 });
		Object.defineProperty(backdropClick, 'clientY', { value: 200 });
		dialog.dispatchEvent(backdropClick);

		expect(dialog.open).toBe(false);
		expect(trigger.focus).toHaveBeenCalledTimes(1);
	});

	it('closes on direct dialog click when closeOnSelfClick is true', () => {
		const dialog = new FakeDialog();
		const trigger: FocusableElement = { focus: vi.fn(), isConnected: true };
		const doc = createFakeDoc(trigger);

		const controller = createModalDialogController(dialog, {
			closeOnSelfClick: true,
			doc
		});
		controller.open(trigger);

		const selfClick = new Event('click');
		Object.defineProperty(selfClick, 'clientX', { value: 200 });
		Object.defineProperty(selfClick, 'clientY', { value: 200 });
		dialog.dispatchEvent(selfClick);

		expect(dialog.open).toBe(false);
		expect(trigger.focus).toHaveBeenCalledTimes(1);
	});

	it('cleans up listeners and restores body scroll on destroy()', () => {
		const dialog = new FakeDialog();
		const trigger: FocusableElement = { focus: vi.fn(), isConnected: true };
		const onClose = vi.fn();
		const doc = createFakeDoc(trigger);

		const controller = createModalDialogController(dialog, { onClose, doc });
		controller.open(trigger);
		controller.destroy();

		expect(doc.body?.style.overflow).toBe('');
		expect(dialog.open).toBe(false);

		// Subsequent cancel events should not trigger onClose
		dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
		expect(onClose).not.toHaveBeenCalled();
	});
});
