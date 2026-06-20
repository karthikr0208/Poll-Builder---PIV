/**
 * Workaround for @sveltejs/adapter-node v5 where the runtime chunk lands in
 * build/server/chunks/ and import.meta.url resolves to that directory, making
 * path.join(dir, 'client') point at build/server/chunks/client instead of
 * build/client. We create a junction (Windows) / symlink (POSIX) so sirv
 * finds the client assets at the path it expects.
 */
import { existsSync, symlinkSync } from 'node:fs';
import { resolve } from 'node:path';

const src = resolve('build/client');
const dst = resolve('build/server/chunks/client');

if (!existsSync(dst)) {
	const target = process.platform === 'win32' ? src : '../../client';
	const type = process.platform === 'win32' ? 'junction' : 'dir';
	symlinkSync(target, dst, type);
	console.log(`[postbuild] Linked build/server/chunks/client → build/client`);
} else {
	console.log(`[postbuild] build/server/chunks/client already exists, skipping`);
}
