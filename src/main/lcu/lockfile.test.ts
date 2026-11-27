import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseLockfile, readLockfile } from './lockfile';

describe('parseLockfile', () => {
	it('extracts port and password', () => {
		expect(parseLockfile('LeagueClient:1234:54321:s3cr3t:https')).toEqual({
			port: 54321,
			password: 's3cr3t',
		});
	});

	it('rejects malformed contents', () => {
		expect(() => parseLockfile('garbage')).toThrow('Unexpected lockfile format');
		expect(() => parseLockfile('LeagueClient:1:notaport:pw:https')).toThrow();
	});
});

describe('readLockfile', () => {
	let dir: string | null = null;

	afterEach(async () => {
		if (dir) {
			await rm(dir, { recursive: true });
			dir = null;
		}
	});

	it('returns null when the client is not running', async () => {
		dir = await mkdtemp(join(tmpdir(), 'summoner-hints-'));
		expect(await readLockfile(dir)).toBeNull();
	});

	it('reads credentials from the lockfile', async () => {
		dir = await mkdtemp(join(tmpdir(), 'summoner-hints-'));
		await writeFile(join(dir, 'lockfile'), 'LeagueClient:1:4000:pw:https');
		expect(await readLockfile(dir)).toEqual({ port: 4000, password: 'pw' });
	});
});
