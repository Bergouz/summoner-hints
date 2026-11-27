import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataDragonCache, isSafePathSegment, parseChampionJson } from './dataDragon';

const championJson = {
	data: {
		Jinx: { key: '222', name: 'Jinx', image: { full: 'Jinx.png' } },
		Ahri: { key: '103', name: 'Ahri', image: { full: 'Ahri.png' } },
	},
};

function jsonResponse(body: unknown): Response {
	return new Response(JSON.stringify(body), { status: 200 });
}

describe('parseChampionJson', () => {
	it('uses the numeric key as id and sorts by name', () => {
		expect(parseChampionJson(championJson)).toEqual([
			{ id: 103, name: 'Ahri', imageFile: 'Ahri.png' },
			{ id: 222, name: 'Jinx', imageFile: 'Jinx.png' },
		]);
	});
});

describe('isSafePathSegment', () => {
	it('accepts versions and image names, rejects path tricks', () => {
		expect(isSafePathSegment('15.23.1')).toBe(true);
		expect(isSafePathSegment('MonkeyKing.png')).toBe(true);
		expect(isSafePathSegment('..')).toBe(false);
		expect(isSafePathSegment('a/b')).toBe(false);
		expect(isSafePathSegment('a\\b')).toBe(false);
	});
});

describe('DataDragonCache.load', () => {
	let dir: string;

	beforeEach(async () => {
		dir = await mkdtemp(join(tmpdir(), 'summoner-hints-ddragon-'));
	});

	afterEach(async () => {
		vi.unstubAllGlobals();
		await rm(dir, { recursive: true });
	});

	async function seedCache(version: string): Promise<void> {
		await mkdir(join(dir, version, 'img'), { recursive: true });
		await writeFile(join(dir, version, 'champion.json'), JSON.stringify(championJson));
		await writeFile(join(dir, 'current.json'), JSON.stringify({ version }));
	}

	it('uses the cache without downloading when the patch matches', async () => {
		await seedCache('1.0.0');
		const fetchMock = vi.fn(async () => jsonResponse(['1.0.0', '0.9.0']));
		vi.stubGlobal('fetch', fetchMock);

		const result = await new DataDragonCache(dir).load();

		expect(result.version).toBe('1.0.0');
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});

	it('downloads the new patch and removes the old one', async () => {
		await seedCache('1.0.0');
		vi.stubGlobal(
			'fetch',
			vi.fn(async (url: string) => {
				if (url.endsWith('versions.json')) return jsonResponse(['2.0.0', '1.0.0']);
				if (url.endsWith('champion.json')) return jsonResponse(championJson);
				return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
			})
		);

		const result = await new DataDragonCache(dir).load();

		expect(result.version).toBe('2.0.0');
		expect(result.champions).toHaveLength(2);
		expect(await readdir(dir)).toEqual(expect.arrayContaining(['2.0.0', 'current.json']));
		expect(await readdir(dir)).not.toContain('1.0.0');
		expect(await readdir(join(dir, '2.0.0', 'img'))).toEqual(['Ahri.png', 'Jinx.png']);
		expect(JSON.parse(await readFile(join(dir, 'current.json'), 'utf8'))).toEqual({
			version: '2.0.0',
		});
	});

	it('falls back to the cache when the version check fails', async () => {
		await seedCache('1.0.0');
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new Error('offline');
			})
		);

		expect((await new DataDragonCache(dir).load()).version).toBe('1.0.0');
	});

	it('fails when offline with no cache', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => {
				throw new Error('offline');
			})
		);

		await expect(new DataDragonCache(dir).load()).rejects.toThrow('offline');
	});
});
