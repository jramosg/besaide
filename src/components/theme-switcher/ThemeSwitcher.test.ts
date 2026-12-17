import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ui } from '@/i18n/ui';
import { initThemeToggle, syncThemeToggle } from './theme';

type Listener = () => void;

function createMockButton() {
	const attributes = new Map<string, string>();
	const classes = new Set<string>(['besaide-theme-toggle', 'theme-toggle']);
	const listeners = new Map<string, Listener[]>();
	const dataset: Record<string, string> = {};

	const button = {
		dataset,
		setAttribute(name: string, value: string) {
			attributes.set(name, value);
		},
		getAttribute(name: string) {
			return attributes.get(name) ?? null;
		},
		classList: {
			toggle(token: string, force?: boolean) {
				if (force === undefined) {
					if (classes.has(token)) {
						classes.delete(token);
						return false;
					}
					classes.add(token);
					return true;
				}
				if (force) {
					classes.add(token);
					return true;
				}
				classes.delete(token);
				return false;
			},
			contains(token: string) {
				return classes.has(token);
			}
		},
		addEventListener(type: string, listener: Listener) {
			const list = listeners.get(type) ?? [];
			list.push(listener);
			listeners.set(type, list);
		},
		click() {
			for (const listener of listeners.get('click') ?? []) {
				listener();
			}
		}
	};

	return button as unknown as HTMLElement & {
		click: () => void;
		getAttribute: (name: string) => string | null;
	};
}

describe('ThemeSwitcher accessibility and toggle behavior', () => {
	let storage: Map<string, string>;
	let docAttributes: Map<string, string>;
	let prefersDark: boolean;

	beforeEach(() => {
		storage = new Map<string, string>();
		docAttributes = new Map<string, string>();
		prefersDark = false;

		vi.stubGlobal('localStorage', {
			getItem: (key: string) => storage.get(key) ?? null,
			setItem: (key: string, value: string) => {
				storage.set(key, value);
			},
			removeItem: (key: string) => {
				storage.delete(key);
			}
		});

		vi.stubGlobal('window', {
			matchMedia: (query: string) => ({
				matches: query === '(prefers-color-scheme: dark)' ? prefersDark : false
			})
		});

		vi.stubGlobal('document', {
			firstElementChild: {
				setAttribute: (name: string, value: string) => {
					docAttributes.set(name, value);
				},
				getAttribute: (name: string) => docAttributes.get(name) ?? null
			}
		});
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('initializes aria-pressed and toggled class from stored theme or prefers-color-scheme', () => {
		const lightButton = createMockButton();
		initThemeToggle(lightButton);
		expect(lightButton.getAttribute('aria-pressed')).toBe('false');
		expect(lightButton.classList.contains('theme-toggle--toggled')).toBe(false);

		prefersDark = true;
		const systemDarkButton = createMockButton();
		initThemeToggle(systemDarkButton);
		expect(systemDarkButton.getAttribute('aria-pressed')).toBe('true');
		expect(systemDarkButton.classList.contains('theme-toggle--toggled')).toBe(
			true
		);

		prefersDark = false;
		storage.set('theme', 'dark');
		const storedDarkButton = createMockButton();
		syncThemeToggle(storedDarkButton);
		expect(storedDarkButton.getAttribute('aria-pressed')).toBe('true');
		expect(storedDarkButton.classList.contains('theme-toggle--toggled')).toBe(
			true
		);
	});

	it('toggles theme, data-theme, aria-pressed, and toggled class on click', () => {
		const button = createMockButton();
		initThemeToggle(button);

		button.click();
		expect(storage.get('theme')).toBe('dark');
		expect(docAttributes.get('data-theme')).toBe('dark');
		expect(button.getAttribute('aria-pressed')).toBe('true');
		expect(button.classList.contains('theme-toggle--toggled')).toBe(true);

		button.click();
		expect(storage.get('theme')).toBe('light');
		expect(docAttributes.get('data-theme')).toBe('light');
		expect(button.getAttribute('aria-pressed')).toBe('false');
		expect(button.classList.contains('theme-toggle--toggled')).toBe(false);
	});

	it('does not attach duplicate click listeners across repeated astro:page-load calls', () => {
		const button = createMockButton();
		initThemeToggle(button);
		initThemeToggle(button);
		initThemeToggle(button);

		button.click();
		expect(storage.get('theme')).toBe('dark');
		expect(docAttributes.get('data-theme')).toBe('dark');
		expect(button.getAttribute('aria-pressed')).toBe('true');
	});

	it('renders a native toggle button with localized labels and no hidden checkbox', () => {
		const themeSwitcherPath = path.resolve(
			process.cwd(),
			'src/components/theme-switcher/ThemeSwitcher.astro'
		);
		const footerPath = path.resolve(
			process.cwd(),
			'src/components/Footer.astro'
		);
		const themeSwitcherSource = readFileSync(themeSwitcherPath, 'utf8');
		const footerSource = readFileSync(footerPath, 'utf8');

		expect(themeSwitcherSource).toContain('<button');
		expect(themeSwitcherSource).toContain('type="button"');
		expect(themeSwitcherSource).toContain('id="theme-toggle"');
		expect(themeSwitcherSource).toContain(
			"aria-label={t('themeSwitcher.toggleTheme')}"
		);
		expect(themeSwitcherSource).toContain('aria-pressed="false"');
		expect(themeSwitcherSource).toContain('aria-hidden="true"');
		expect(themeSwitcherSource).not.toContain('type="checkbox"');
		expect(themeSwitcherSource).not.toContain('Toggle theme');

		expect(ui.eu['themeSwitcher.toggleTheme']).toBe('Gaia aldatu');
		expect(ui.es['themeSwitcher.toggleTheme']).toBe('Cambiar tema');

		expect(footerSource).toMatch(
			/<div class="footer__theme-switcher">\s*<ThemeSwitcher \/>/
		);
		expect(footerSource).not.toMatch(
			/class="footer__theme-switcher"[^>]*aria-label/
		);
		expect(footerSource).toContain('outline: 2px solid currentColor;');
	});
});
