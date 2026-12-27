// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import markdoc from '@astrojs/markdoc';
import keystatic from '@keystatic/astro';
//import node from '@astrojs/node';

import node from '@astrojs/node';

// https://astro.build/config
export default defineConfig({
	server: { port: 1234, host: true },
	site: 'https://besaide.eus',
	// The stylesheets are small; inlining them removes two
	// render-blocking requests from first paint.
	build: {
		inlineStylesheets: 'always'
	},
	security: {
		allowedDomains: [
			{
				hostname: 'besaide.eus',
				protocol: 'https'
			},
			{
				hostname: 'www.besaide.eus',
				protocol: 'https'
			}
		],
		csp: {
			algorithm: 'SHA-256',
			directives: [
				"default-src 'self'",
				"img-src 'self' data: https://tile.openstreetmap.org",
				"object-src 'none'",
				"base-uri 'self'",
				"form-action 'self'",
				"frame-ancestors 'self'"
			],
			styleDirective: {
				resources: [{ resource: "'unsafe-inline'", kind: 'attribute' }]
			}
		}
	},

	prefetch: {
		prefetchAll: true,
		defaultStrategy: 'viewport'
	},

	integrations: [react(), markdoc(), keystatic()],
	adapter: node({
		mode: 'standalone'
	}),
	image: {
		layout: 'constrained'
	}
});
