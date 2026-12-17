/// <reference types="vitest/config" />
import path from 'node:path';
import { getViteConfig } from 'astro/config';

export default getViteConfig({
	resolve: {
		alias: {
			'@': path.resolve(import.meta.dirname, 'src')
		}
	},
	test: {
		environment: 'node'
	}
});
