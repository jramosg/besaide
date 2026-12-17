import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
const SERVER_ENTRY = path.join(REPO_ROOT, 'dist/server/entry.mjs');
const SECURITY_SNIPPET_INCLUDE =
	'include /etc/nginx/snippets/security-headers.conf;';

const getFreePort = (): Promise<number> =>
	new Promise((resolve, reject) => {
		const server = net.createServer();
		server.unref();
		server.on('error', reject);
		server.listen(0, '127.0.0.1', () => {
			const address = server.address();
			if (!address || typeof address === 'string') {
				server.close();
				reject(new Error('Could not determine free port'));
				return;
			}
			const { port } = address;
			server.close(() => resolve(port));
		});
	});

const waitForServer = async (port: number, timeoutMs = 15_000) => {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(`http://127.0.0.1:${port}/`, {
				headers: { Host: 'besaide.eus', 'X-Forwarded-Proto': 'https' }
			});
			if (response.status < 500) return;
		} catch {
			// Server not ready yet
		}
		await new Promise(resolve => setTimeout(resolve, 150));
	}
	throw new Error(`Built Astro server did not start on port ${port} in time`);
};

const extractCsp = (response: Response, html: string): string | null => {
	const header = response.headers.get('content-security-policy');
	if (header) return header;

	const metaMatch = html.match(
		/<meta[^>]*http-equiv=["']content-security-policy["'][^>]*content="([^"]+)"/i
	);
	return metaMatch ? metaMatch[1] : null;
};

describe('Nginx security headers and conditional HSTS configuration', () => {
	const nginxConf = fs.readFileSync(path.join(REPO_ROOT, 'nginx.conf'), 'utf8');
	const snippetConf = fs.readFileSync(
		path.join(REPO_ROOT, 'nginx/security-headers.conf'),
		'utf8'
	);
	const dockerfileNginx = fs.readFileSync(
		path.join(REPO_ROOT, 'Dockerfile.nginx'),
		'utf8'
	);

	it('gates Strict-Transport-Security on HTTPS via $forwarded_proto without preload', () => {
		expect(nginxConf).toMatch(
			/map\s+\$forwarded_proto\s+\$hsts_header\s*\{[\s\S]*?https[\s\S]*?"max-age=31536000;\s*includeSubDomains";[\s\S]*?default\s+"";[\s\S]*?\}/
		);
		expect(nginxConf).not.toContain('preload');
		expect(snippetConf).not.toContain('preload');
	});

	it('defines all required security headers in nginx/security-headers.conf', () => {
		expect(snippetConf).toContain(
			'add_header X-Content-Type-Options "nosniff" always;'
		);
		expect(snippetConf).toContain(
			'add_header X-Frame-Options "SAMEORIGIN" always;'
		);
		expect(snippetConf).toContain(
			'add_header Referrer-Policy "strict-origin-when-cross-origin" always;'
		);
		expect(snippetConf).toContain('add_header Permissions-Policy');
		expect(snippetConf).toContain(
			'add_header Strict-Transport-Security $hsts_header always;'
		);
	});

	it('includes the shared security header snippet in server blocks and every location block that sets add_header', () => {
		const serverBlocks = nginxConf.match(/server\s*\{[\s\S]*?\n    \}/g) ?? [];
		expect(serverBlocks.length).toBeGreaterThanOrEqual(2);

		for (const block of serverBlocks) {
			expect(block).toContain(SECURITY_SNIPPET_INCLUDE);
		}

		const locationBlocks =
			nginxConf.match(/location\s+[^{]+\{[\s\S]*?\n        \}/g) ?? [];
		expect(locationBlocks.length).toBeGreaterThan(0);

		const locationsWithAddHeader = locationBlocks.filter(block =>
			/\badd_header\b/.test(block)
		);
		expect(locationsWithAddHeader.length).toBeGreaterThanOrEqual(2);

		for (const block of locationsWithAddHeader) {
			expect(block).toContain(SECURITY_SNIPPET_INCLUDE);
		}
	});

	it('copies the Nginx security headers snippet in Dockerfile.nginx', () => {
		expect(dockerfileNginx).toContain(
			'COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf'
		);
	});
});

describe('Live Astro server CSP responses', () => {
	let serverProcess: ChildProcess | undefined;
	let port = 0;

	beforeAll(async () => {
		if (!fs.existsSync(SERVER_ENTRY)) {
			execFileSync('pnpm', ['exec', 'astro', 'build'], {
				cwd: REPO_ROOT,
				stdio: 'pipe'
			});
		}

		port = await getFreePort();
		serverProcess = spawn(process.execPath, [SERVER_ENTRY], {
			cwd: REPO_ROOT,
			env: {
				...process.env,
				HOST: '127.0.0.1',
				PORT: String(port)
			},
			stdio: ['ignore', 'pipe', 'pipe']
		});

		await waitForServer(port);
	}, 180_000);

	afterAll(() => {
		if (serverProcess && !serverProcess.killed) {
			serverProcess.kill('SIGTERM');
		}
	});

	it.each(['/', '/kontaktua'])(
		'emits a valid Content-Security-Policy with SHA-256 hashes on GET %s',
		async routePath => {
			const response = await fetch(`http://127.0.0.1:${port}${routePath}`, {
				headers: {
					Host: 'besaide.eus',
					'X-Forwarded-Proto': 'https'
				}
			});
			expect(response.status).toBe(200);

			const html = await response.text();
			const csp = extractCsp(response, html);
			expect(csp).toBeTruthy();

			expect(csp).toContain("default-src 'self'");
			expect(csp).toContain(
				"img-src 'self' data: https://tile.openstreetmap.org"
			);
			expect(csp).toContain("object-src 'none'");
			expect(csp).toContain("base-uri 'self'");
			expect(csp).toContain("form-action 'self'");
			expect(csp).toContain("frame-ancestors 'self'");
			expect(csp).toMatch(/script-src 'self'[^;]*'sha256-[A-Za-z0-9+/=]+'/);
			expect(csp).toMatch(/style-src 'self'[^;]*'sha256-[A-Za-z0-9+/=]+'/);
			expect(csp).toContain("style-src-attr 'unsafe-inline'");

			// Ensure JSON-LD structured data scripts remain present
			expect(html).toContain('type="application/ld+json"');
		}
	);

	it('emits Keystatic-compatible scoped CSP overrides on GET /keystatic', async () => {
		const response = await fetch(`http://127.0.0.1:${port}/keystatic`, {
			headers: {
				Host: 'besaide.eus',
				'X-Forwarded-Proto': 'https'
			}
		});
		expect(response.status).toBe(200);

		const csp = response.headers.get('content-security-policy');
		expect(csp).toBeTruthy();
		expect(csp).toContain('https://api.github.com');
		expect(csp).toContain('https://github.com');
		expect(csp).toContain('https://fonts.googleapis.com');
		expect(csp).toContain('https://fonts.gstatic.com');
		expect(csp).toContain("object-src 'none'");
		expect(csp).toContain("frame-ancestors 'self'");
	});
});
