import { homedir } from 'node:os';
import { join, delimiter } from 'node:path';
import { Store } from './store.mjs';
import { createServer } from './server.mjs';
import { readAccountQuota, quotaReader } from './account-quota.mjs';
import { QuotaSnapshotStore } from './quota-snapshots.mjs';
import { WallpaperStore } from './wallpaper-store.mjs';
import { buildId } from '../../compat/build-id.mjs';
import { localDirectory, preferences } from '../../compat/preferences.mjs';
import { startRuntime } from '../../compat/runtime-ui.mjs';
import { watchWindowsHelper } from '../../compat/windows-helper-control.mjs';

const home = process.env.CODEX_HOME || join(homedir(), '.codex');
const quotaSnapshots = new QuotaSnapshotStore({ directory: localDirectory });
const wallpaperStore = new WallpaperStore({ dir: join(localDirectory, 'wallpapers') });
const prefs = await preferences().catch(() => ({ values: {} }));

const store = new Store(home, {
  userRates: prefs.values?.['ce-model-rates-v1'] || null,
  quotaSnapshots,
});
const port = Number(process.env.CE_PORT || 18923);
store.build = await buildId();
store.cdpPort = Number(process.env.CE_CDP_PORT || 9229);

const readQuota = quotaReader(readAccountQuota, Date.now, {
  snapshotStore: quotaSnapshots,
  getAccountId: () => store.activeAccountId(),
});
const loadQuota = async options => ({
  ...await readQuota(options),
  dailyWorkHours: store.quotaWorkHours(),
});

const server = createServer(store, { wallpaperStore });
server.on('error', e => { console.error(e.message); process.exitCode = 1; });
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(port, '127.0.0.1', resolve);
});
console.log(`Codex Enhancer: http://127.0.0.1:${port}`);

async function syncUserRates() {
  try {
    const latest = await preferences();
    store.setUserRates(latest.values?.['ce-model-rates-v1'] || null);
  } catch {}
}

void store.scan();
const timer = setInterval(() => {
  void syncUserRates();
  void store.scan();
}, 2500);

const wallpaperGet = async () => {
  const wp = await wallpaperStore.read();
  if (!wp) return null;
  return {
    ok: true,
    mime: wp.mime,
    bytes: wp.bytes,
    rev: wp.rev,
    url: `/api/wallpaper?v=${wp.rev}`,
    dataUrl: `data:${wp.mime};base64,${wp.buffer.toString('base64')}`,
  };
};

const wallpaperSave = async payload => {
  const raw = typeof payload === 'string'
    ? payload
    : (payload?.dataUrl ?? payload?.dataBase64 ?? payload?.data);
  const res = await wallpaperStore.saveFromBase64(raw);
  return { ...res, url: `/api/wallpaper?v=${res.rev}` };
};

const wallpaperDelete = () => wallpaperStore.remove();

const stop = process.env.CE_NO_CDP === '1'
  ? async () => {}
  : await startRuntime(store, {
    port: store.cdpPort,
    roots: (process.env.CE_FILE_ROOTS || '').split(delimiter).filter(Boolean),
    grantDocument: server.grantDocument,
    loadQuota,
    requestLogs: params => store.requestLogs(params),
    liveSessions: () => store.liveSessions(),
    pricing: () => store.pricing(),
    wallpaperGet,
    wallpaperSave,
    wallpaperDelete,
  });

let stopping = false;
let stopWatching;
async function close() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  try {
    await stop();
  } catch (error) {
    console.error(error.message);
  } finally {
    try { await stopWatching?.(); } catch (error) { console.error(error.message); }
    server.close();
    server.closeAllConnections();
  }
}
process.on('SIGINT', close);
process.on('SIGTERM', close);
if (process.platform === 'win32') {
  try {
    stopWatching = await watchWindowsHelper(localDirectory, server.address().port, close);
  } catch (error) {
    console.error('Could not register Windows helper shutdown:', error.message);
  }
}
