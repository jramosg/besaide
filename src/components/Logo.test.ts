import { experimental_AstroContainer as AstroContainer } from 'astro/container';
import { describe, expect, it } from 'vitest';
import Logo from '@/components/Logo.astro';

describe('Logo.astro', () => {
	it('renders an external SVG img instead of inline svg markup', async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(Logo);

		expect(html).toContain('<img');
		expect(html).not.toContain('<svg');
		expect(html).not.toContain('<path');
		expect(html).toMatch(/src="[^"]*logo-besaide-morea[^"]*\.svg"/);
		expect(html).not.toContain('src="data:');
		expect(html).toContain('class="besaide-logo"');
		expect(html).toContain('width="136"');
		expect(html).toContain('height="43"');
		expect(html).toContain('alt="Besaide Mendi Elkartea"');
		expect(html).toContain('decoding="async"');
		expect(html).toContain('loading="eager"');
	});

	it('respects custom alt and loading props', async () => {
		const container = await AstroContainer.create();
		const html = await container.renderToString(Logo, {
			props: { alt: '', loading: 'lazy' }
		});

		expect(html).toMatch(/\salt(?:="")?(?=[\s>])/);
		expect(html).not.toContain('Besaide Mendi Elkartea');
		expect(html).toContain('loading="lazy"');
	});
});
