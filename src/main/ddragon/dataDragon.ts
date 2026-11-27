import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Champion } from '../../shared/champions';

const DDRAGON = 'https://ddragon.leagueoflegends.com';
const LANGUAGE = 'en_US';
const IMAGE_DOWNLOAD_CONCURRENCY = 8;

export type CachedChampions = {
	version: string;
	champions: Champion[];
};

type ChampionJson = {
	data: Record<string, { key: string; name: string; image: { full: string } }>;
};

export function parseChampionJson(json: ChampionJson): Champion[] {
	return Object.values(json.data)
		.map((entry) => ({
			id: Number(entry.key),
			name: entry.name,
			imageFile: entry.image.full,
		}))
		.sort((a, b) => a.name.localeCompare(b.name));
}

// Version folder and image names come from Data Dragon; this keeps them from escaping
// the cache folder when used as paths.
export function isSafePathSegment(segment: string): boolean {
	return /^[\w.-]+$/.test(segment) && segment !== '.' && segment !== '..';
}

async function fetchJson<T>(url: string): Promise<T> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`GET ${url} failed with ${response.status}`);
	}
	return (await response.json()) as T;
}

async function downloadFile(url: string, destination: string): Promise<void> {
	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(`GET ${url} failed with ${response.status}`);
	}
	await writeFile(destination, Buffer.from(await response.arrayBuffer()));
}

async function runLimited<T>(
	items: T[],
	limit: number,
	task: (item: T) => Promise<void>
): Promise<void> {
	let next = 0;
	const workers = Array.from({ length: limit }, async () => {
		while (next < items.length) {
			await task(items[next++]);
		}
	});
	await Promise.all(workers);
}

export class DataDragonCache {
	constructor(private readonly baseDir: string) {}

	imagePath(version: string, imageFile: string): string | null {
		if (!isSafePathSegment(version) || !isSafePathSegment(imageFile)) {
			return null;
		}
		return join(this.baseDir, version, 'img', imageFile);
	}

	// Patch check on launch: download only when Riot's newest version differs from ours.
	async load(): Promise<CachedChampions> {
		const cached = await this.readCached();

		let latest: string;
		try {
			const versions = await fetchJson<string[]>(`${DDRAGON}/api/versions.json`);
			latest = versions[0];
		} catch (error) {
			if (cached) {
				console.warn('[ddragon] Version check failed, using cached patch:', error);
				return cached;
			}
			throw error;
		}

		if (cached?.version === latest) {
			return cached;
		}
		return this.download(latest);
	}

	private async readCached(): Promise<CachedChampions | null> {
		let version: string;
		try {
			version = JSON.parse(
				await readFile(join(this.baseDir, 'current.json'), 'utf8')
			).version;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
				return null;
			}
			throw error;
		}

		const json = JSON.parse(
			await readFile(join(this.baseDir, version, 'champion.json'), 'utf8')
		) as ChampionJson;
		return { version, champions: parseChampionJson(json) };
	}

	// Downloads into a temporary folder first, so an interrupted download never
	// leaves a half-filled patch marked as current.
	private async download(version: string): Promise<CachedChampions> {
		if (!isSafePathSegment(version)) {
			throw new Error(`Unexpected Data Dragon version: "${version}"`);
		}

		const partialDir = join(this.baseDir, `${version}.partial`);
		const finalDir = join(this.baseDir, version);
		await rm(partialDir, { recursive: true, force: true });
		await mkdir(join(partialDir, 'img'), { recursive: true });

		const json = await fetchJson<ChampionJson>(
			`${DDRAGON}/cdn/${version}/data/${LANGUAGE}/champion.json`
		);
		await writeFile(join(partialDir, 'champion.json'), JSON.stringify(json));

		const champions = parseChampionJson(json);
		await runLimited(champions, IMAGE_DOWNLOAD_CONCURRENCY, async (champion) => {
			if (!isSafePathSegment(champion.imageFile)) {
				throw new Error(`Unexpected image name: "${champion.imageFile}"`);
			}
			await downloadFile(
				`${DDRAGON}/cdn/${version}/img/champion/${champion.imageFile}`,
				join(partialDir, 'img', champion.imageFile)
			);
		});

		await rm(finalDir, { recursive: true, force: true });
		await rename(partialDir, finalDir);
		await writeFile(join(this.baseDir, 'current.json'), JSON.stringify({ version }));
		await this.removeOtherVersions(version);

		return { version, champions };
	}

	private async removeOtherVersions(keep: string): Promise<void> {
		const entries = await readdir(this.baseDir, { withFileTypes: true });
		for (const entry of entries) {
			if (entry.isDirectory() && entry.name !== keep) {
				await rm(join(this.baseDir, entry.name), { recursive: true, force: true });
			}
		}
	}
}
