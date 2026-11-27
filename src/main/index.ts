import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, ipcMain, net, protocol } from 'electron';
import { CHAMPION_IMAGE_SCHEME, type ChampionData } from '../shared/champions';
import { IPC } from '../shared/ipc';
import { DataDragonCache } from './ddragon/dataDragon';
import { DEFAULT_LEAGUE_DIR } from './lcu/lockfile';
import { LcuWatcher } from './lcu/watcher';

let mainWindow: BrowserWindow | null = null;
let championData: ChampionData = { status: 'loading' };

const watcher = new LcuWatcher(DEFAULT_LEAGUE_DIR, (state) => {
	mainWindow?.webContents.send(IPC.clientStateChanged, state);
});

protocol.registerSchemesAsPrivileged([
	{ scheme: CHAMPION_IMAGE_SCHEME, privileges: { standard: true, secure: true } },
]);

function setChampionData(data: ChampionData): void {
	championData = data;
	mainWindow?.webContents.send(IPC.championDataChanged, data);
}

// Serves champ-img://cache/<version>/<file> from the Data Dragon cache on disk.
function registerChampionImages(cache: DataDragonCache): void {
	protocol.handle(CHAMPION_IMAGE_SCHEME, (request) => {
		const [version, imageFile] = new URL(request.url).pathname.split('/').filter(Boolean);
		const path = version && imageFile ? cache.imagePath(version, imageFile) : null;
		if (!path) {
			return new Response('Not found', { status: 404 });
		}
		return net.fetch(pathToFileURL(path).toString());
	});
}

function createWindow(): void {
	mainWindow = new BrowserWindow({
		width: 420,
		height: 640,
		title: 'Summoner Hints',
		autoHideMenuBar: true,
		webPreferences: {
			preload: join(__dirname, '../preload/index.js'),
			contextIsolation: true,
			nodeIntegration: false,
			sandbox: true,
		},
	});

	mainWindow.on('closed', () => {
		mainWindow = null;
	});

	if (process.env.ELECTRON_RENDERER_URL) {
		void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
	} else {
		void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
	}
}

app.whenReady().then(() => {
	const cache = new DataDragonCache(join(app.getPath('userData'), 'ddragon'));
	registerChampionImages(cache);

	ipcMain.handle(IPC.getClientState, () => watcher.getState());
	ipcMain.handle(IPC.getChampionData, () => championData);
	ipcMain.handle(IPC.hoverChampion, (_event, championId: unknown) => {
		// The window is untrusted input; only a plain champion id is accepted.
		if (!Number.isInteger(championId)) {
			return { ok: false, reason: 'invalid champion id' };
		}
		const allChampionIds =
			championData.status === 'ready'
				? championData.champions.map((champion) => champion.id)
				: null;
		return watcher.hover(championId as number, allChampionIds);
	});

	watcher.start();
	createWindow();

	cache
		.load()
		.then(({ version, champions }) => {
			setChampionData({ status: 'ready', version, champions });
		})
		.catch((error: unknown) => {
			console.error('[ddragon] Could not load champion data:', error);
			setChampionData({
				status: 'error',
				message: 'Could not download champion data. Check your internet and restart.',
			});
		});

	app.on('activate', () => {
		if (BrowserWindow.getAllWindows().length === 0) {
			createWindow();
		}
	});
});

app.on('window-all-closed', () => {
	watcher.stop();
	app.quit();
});
