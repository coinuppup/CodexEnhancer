import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  localDirectory,
  preferences,
  validateDashboardPrefsPatch,
} from './preferences.mjs';

const DEFAULT_REPO_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const LOCALE_ALIASES = new Map([
  ['zh', 'zh-CN'],
  ['zh-cn', 'zh-CN'],
  ['zh-hans', 'zh-CN'],
  ['tw', 'zh-TW'],
  ['zh-tw', 'zh-TW'],
  ['zh-hant', 'zh-TW'],
  ['en', 'en'],
  ['ja', 'ja'],
  ['ko', 'ko'],
  ['de', 'de'],
  ['es', 'es'],
  ['fr', 'fr'],
  ['pt-br', 'pt-BR'],
  ['ru', 'ru'],
  ['tr', 'tr'],
  ['vi', 'vi'],
]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readJsonFile(file, fallback = null) {
  try {
    return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  } catch {
    return fallback;
  }
}

function normalizeCliLocale(raw) {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/_/g, '-');
  return LOCALE_ALIASES.get(key) || null;
}

function toStoredLocale(canonical) {
  if (canonical === 'zh-CN') return 'zh';
  if (canonical === 'zh-TW') return 'tw';
  return canonical;
}

export function redactHomePath(value, home = homedir()) {
  if (typeof value !== 'string' || !home) return value;
  const trimmed = home.replace(/[\\/]+$/, '');
  if (!trimmed) return value;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const slashVariant = trimmed.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let out = value.replace(new RegExp(escaped, 'gi'), '~');
  if (slashVariant !== escaped) out = out.replace(new RegExp(slashVariant, 'gi'), '~');
  return out;
}

function redactStrings(value, home) {
  if (typeof value === 'string') return redactHomePath(value, home);
  if (Array.isArray(value)) return value.map(item => redactStrings(item, home));
  if (!isPlainObject(value)) return value;
  const out = {};
  for (const [key, item] of Object.entries(value)) out[key] = redactStrings(item, home);
  return out;
}

async function defaultProbeHealth(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(400),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function readStdin() {
  let chunks = '';
  for await (const chunk of process.stdin) chunks += chunk;
  return chunks;
}

function formatPrefsOutput(store) {
  const rawLocale = store.values['ce-locale'] || 'zh';
  const locale = normalizeCliLocale(rawLocale) || 'zh-CN';
  const dashboardPrefs = store.getDashboardPrefs();
  return {
    locale,
    ...dashboardPrefs,
  };
}

export async function runCodexEnhancerCli(
  argv,
  {
    platform = process.platform,
    home = homedir(),
    env = process.env,
    repoRoot = DEFAULT_REPO_ROOT,
    preferenceFile = null,
    readInput = readStdin,
    probeHealth = defaultProbeHealth,
  } = {}
) {
  const resolvedPrefFile = preferenceFile || join(repoRoot === DEFAULT_REPO_ROOT ? localDirectory : join(repoRoot, '.local'), 'preferences.json');
  const store = await preferences(resolvedPrefFile);
  const [group, action, ...rest] = Array.isArray(argv) ? argv : [];

  if (group === 'status' && !action) {
    const pkg = readJsonFile(join(repoRoot, 'package.json'), {});
    const codexHome = env.CODEX_HOME || join(home, '.codex');
    const sidecarPort = Number(env.CE_PORT || 18923);
    const cdpPort = Number(env.CE_CDP_PORT || 9229);
    const health = typeof probeHealth === 'function' ? await probeHealth(sidecarPort) : null;
    const prefsOut = formatPrefsOutput(store);
    return redactStrings({
      name: typeof pkg?.name === 'string' ? pkg.name : 'codex-enhancer-sidecar',
      version: typeof pkg?.version === 'string' ? pkg.version : null,
      platform,
      arch: process.arch,
      nodeVersion: process.version,
      repoRoot,
      codexHome,
      codexHomeExists: existsSync(codexHome),
      stateDbExists: existsSync(join(codexHome, 'state_5.sqlite')),
      sessionsDirExists: existsSync(join(codexHome, 'sessions')),
      sidecarPort,
      cdpPort,
      sidecarRunning: Boolean(health && health.service === 'codex-enhancer'),
      sidecarHealth: health,
      preferencesFile: resolvedPrefFile,
      preferencesExists: existsSync(resolvedPrefFile),
      preferenceKeys: Object.keys(store.values).sort(),
      preferences: prefsOut,
    }, home);
  }

  if (group === 'prefs' && action === 'get' && rest.length === 0) {
    return formatPrefsOutput(store);
  }

  if (group === 'prefs' && action === 'set') {
    const raw = rest.length === 1 && rest[0] === '-'
      ? await readInput()
      : rest.length === 1
        ? rest[0]
        : null;
    if (typeof raw !== 'string' || !raw.trim()) {
      throw new Error('Usage: codex-enhancer-cli.mjs prefs set <json|->');
    }
    let patch;
    try {
      patch = JSON.parse(raw);
    } catch {
      throw new Error('Invalid JSON payload');
    }
    if (!isPlainObject(patch) || Object.keys(patch).length === 0) {
      throw new Error('Preference payload must be a non-empty JSON object');
    }

    const { locale, ...dashboardPatch } = patch;
    let nextLocale = null;
    if (Object.hasOwn(patch, 'locale')) {
      nextLocale = normalizeCliLocale(locale);
      if (!nextLocale) {
        throw new Error(`Invalid locale: ${String(locale)}`);
      }
    }

    if (Object.keys(dashboardPatch).length > 0) {
      validateDashboardPrefsPatch(dashboardPatch);
      await store.setDashboardPrefs(dashboardPatch);
    }

    if (nextLocale) {
      await store.set('ce-locale', toStoredLocale(nextLocale));
    }

    return formatPrefsOutput(store);
  }

  throw new Error('Usage: codex-enhancer-cli.mjs <status | prefs get | prefs set <json|->>');
}


function isMainEntry(argPath, moduleUrl) {
  if (!argPath) return false;
  const modulePath = fileURLToPath(moduleUrl);
  try {
    return realpathSync(argPath) === realpathSync(modulePath);
  } catch {
    return resolve(argPath) === resolve(modulePath);
  }
}

if (isMainEntry(process.argv[1], import.meta.url)) {
  runCodexEnhancerCli(process.argv.slice(2))
    .then(result => {
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    })
    .catch(error => {
      process.stderr.write(`${error?.message || String(error)}\n`);
      process.exitCode = 1;
    });
}
