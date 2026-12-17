import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(import.meta.dirname, '../..');

function readRepoFile(relativePath: string): string {
	return readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

describe('prefetch configuration and SSR agenda opt-outs', () => {
	it('configures hover prefetchAll instead of viewport in astro.config.mjs', async () => {
		const { default: astroConfig } = await import('../../astro.config.mjs');

		expect(astroConfig.prefetch).toEqual({
			prefetchAll: true,
			defaultStrategy: 'hover'
		});
		expect(
			typeof astroConfig.prefetch === 'object'
				? astroConfig.prefetch.defaultStrategy
				: undefined
		).not.toBe('viewport');
		expect(astroConfig.build?.inlineStylesheets).toBe('always');
	});

	it('opts agenda navigation links out of prefetching in Header and DrawerNav', () => {
		const header = readRepoFile('src/components/Header.astro');
		const drawerNav = readRepoFile('src/components/DrawerNav.astro');

		expect(header).toMatch(
			/data-astro-prefetch=\{\s*navItem\.slug === 'agenda' \? 'false' : undefined\s*\}/
		);
		expect(drawerNav).toMatch(
			/data-astro-prefetch=\{\s*navItem\.slug === 'agenda' \? 'false' : undefined\s*\}/
		);
	});

	it('opts previous-year and next-year SSR links out of prefetching in AgendaPage', () => {
		const agendaPage = readRepoFile('src/components-pages/AgendaPage.astro');
		const yearNavLinks = agendaPage.match(
			/<a[\s\S]*?class="year-nav-link"[\s\S]*?>/g
		);

		expect(yearNavLinks).toHaveLength(2);
		for (const link of yearNavLinks ?? []) {
			expect(link).toContain('data-astro-prefetch="false"');
		}
	});

	it('opts homepage agenda section links out of prefetching via HomeSectionHeader', () => {
		const sectionHeader = readRepoFile(
			'src/components/HomeSectionHeader.astro'
		);
		const homeAgenda = readRepoFile('src/components/HomeAgenda.astro');
		const homePage = readRepoFile('src/components-pages/Home.astro');

		const buttonMatches = sectionHeader.match(
			/<Button[^>]*data-astro-prefetch=\{buttonPrefetchAttr\}[^>]*>/g
		);
		expect(buttonMatches).toHaveLength(2);
		expect(sectionHeader).toContain(
			"const buttonPrefetchAttr = buttonPrefetch === false ? 'false' : undefined;"
		);

		expect(homeAgenda).toMatch(
			/<HomeSectionHeader[\s\S]*?getUrlFromID\('agenda'[\s\S]*?buttonPrefetch=\{false\}/
		);
		expect(homePage).toMatch(
			/<HomeSectionHeader[\s\S]*?getUrlFromID\('agenda'[\s\S]*?buttonPrefetch=\{false\}/
		);
	});
});
