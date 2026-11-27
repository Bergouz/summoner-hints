import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC, type SummonerHintsApi } from '../shared/ipc';

function subscribe<T>(channel: string, listener: (value: T) => void): () => void {
	const handler = (_event: IpcRendererEvent, value: T) => listener(value);
	ipcRenderer.on(channel, handler);
	return () => ipcRenderer.removeListener(channel, handler);
}

const api: SummonerHintsApi = {
	getClientState: () => ipcRenderer.invoke(IPC.getClientState),
	onClientState: (listener) => subscribe(IPC.clientStateChanged, listener),
	getChampionData: () => ipcRenderer.invoke(IPC.getChampionData),
	onChampionData: (listener) => subscribe(IPC.championDataChanged, listener),
	hoverChampion: (championId) => ipcRenderer.invoke(IPC.hoverChampion, championId),
};

contextBridge.exposeInMainWorld('summonerHints', api);
