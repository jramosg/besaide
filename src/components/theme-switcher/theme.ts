type Theme = string | null;

export function getStoredTheme() {
	const localStorageTheme = localStorage.getItem('theme');
	return (
		localStorageTheme ??
		(window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : null)
	);
}

export function setTheme(theme: Theme = null) {
	if (theme) {
		localStorage.setItem('theme', theme);
	}
	const doc = document.firstElementChild;
	theme = theme ?? getStoredTheme();
	if (theme && doc) {
		doc.setAttribute('data-theme', theme);
	}
}

export function syncThemeToggle(
	button: HTMLElement,
	isDark: boolean = getStoredTheme() === 'dark'
) {
	button.setAttribute('aria-pressed', String(isDark));
	button.classList.toggle('theme-toggle--toggled', isDark);
}

export function initThemeToggle(button: HTMLElement | null) {
	if (!button) return;

	syncThemeToggle(button);

	if (button.dataset.themeToggleBound === 'true') return;
	button.dataset.themeToggleBound = 'true';

	button.addEventListener('click', () => {
		const nextTheme = getStoredTheme() === 'dark' ? 'light' : 'dark';
		setTheme(nextTheme);
		syncThemeToggle(button, nextTheme === 'dark');
	});
}
