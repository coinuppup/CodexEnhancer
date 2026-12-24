#!/usr/bin/env python3
"""Read-only health diagnostics CLI for CodexEnhancer (`compat/doctor.py`).

Every probe here is strictly observational: no user file is mutated, no process
is signalled or spawned as a daemon, no SQLite database is written to (opened
strictly with URI `?mode=ro`), and no credentials are read.
"""

from __future__ import annotations

import argparse
from collections import namedtuple
import errno
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

SCHEMA = 1
SUPPORTED_PLATFORMS = ('darwin', 'win32', 'linux')
MIN_PYTHON = (3, 10)
MIN_NODE = (22, 13)
DEFAULT_SIDECAR_PORT = 18923
DEFAULT_CDP_PORT = 9229
BODY_LIMIT = 65536

NODE_VERSION_RE = re.compile(r'v?(\d+)\.(\d+)(?:\.(\d+))?')
EMAIL_RE = re.compile(r'[\w.+-]+@[\w-]+\.[\w.]+')
SENSITIVE_KEY_RE = re.compile(
    r'(token|secret|password|passwd|cookie|authoriz|apikey|api_key|credential|email)',
    re.I,
)
CONTROL_CHARS = ('\x00', '\r', '\n')

VENDORED_ASSETS = (
    'assets/agy/cards.css',
    'assets/agy/usage.js',
    'assets/agy/quota-forecast.js',
    'assets/chart.umd.js',
    'assets/pdfjs',
    'assets/xlsx.full.min.js',
    'assets/docx-preview.min.js',
    'assets/jszip.min.js',
    'assets/PptxViewJS.min.js',
    'compat/i18n.js',
    'compat/theme.js',
    'compat/codex-enhancer-cli.mjs',
    'compat/preferences.mjs',
    'compat/runtime-ui.mjs',
)

ALLOWED_PREF_KEYS = frozenset({
    'ce-locale',
    'ce-strip-options',
    'ce-model-rates-v1',
    'ce-dashboard-prefs',
    'ce-panel-layout',
    'ce-panel-theme',
    'ce-panel-wallpaper',
    'ce-quota-reset-mode',
    'ce-quota-reset-tz',
    'ce-quota-bar-mode',
})

_COMPAT_DIR = Path(__file__).resolve().parent
_DEFAULT_REPO_ROOT = _COMPAT_DIR.parent


class UnsupportedPlatform(RuntimeError):
    """Raised when running on an unsupported OS platform (exit code 2)."""


class DoctorArgumentError(ValueError):
    """Raised on invalid CLI arguments (exit code 2)."""


def _iso(seconds: float) -> str:
    return time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(seconds))


def _redact_home(text: str, home: Path) -> str:
    home_str = str(home).rstrip('/\\')
    if not home_str:
        return text
    out = text.replace(home_str, '~')
    slash = home_str.replace('\\', '/')
    if slash != home_str:
        out = out.replace(slash, '~')
    return out


def _text(value, limit: int = 240, home: Path | None = None) -> str:
    text = str(value)
    if any(ch in text for ch in CONTROL_CHARS):
        text = ' '.join(text.split())
    if home is not None:
        text = _redact_home(text, home)
    text = EMAIL_RE.sub('***@***', text)
    if len(text) > limit:
        text = text[:limit] + '...'
    return text


def _evidence(home: Path, **pairs) -> dict:
    result = {}
    for key, value in pairs.items():
        if SENSITIVE_KEY_RE.search(key):
            continue
        if value is None or isinstance(value, (bool, int)):
            result[key] = value
        elif isinstance(value, float):
            result[key] = round(value, 2)
        elif isinstance(value, (list, tuple, set, frozenset)):
            items = [_text(item, 120, home) for item in sorted(value, key=str)]
            result[key] = ', '.join(items[:10]) if items else None
        else:
            result[key] = _text(value, 200, home)
    return {k: v for k, v in result.items() if v is not None}


def _remediation(*items) -> list[dict]:
    out = []
    for entry in items:
        if isinstance(entry, str):
            out.append({'text': entry, 'command': None})
        else:
            text = entry[0]
            cmd = entry[1] if len(entry) > 1 else None
            out.append({'text': text, 'command': cmd})
    return out


def _errno_name(error: BaseException) -> str:
    code = getattr(error, 'errno', None)
    if isinstance(code, int):
        return errno.errorcode.get(code, f'errno-{code}')
    return type(error).__name__


def _parse_node_version(text: str):
    match = NODE_VERSION_RE.search(str(text or ''))
    if not match:
        return None
    return (int(match.group(1)), int(match.group(2)), int(match.group(3) or 0))


def _port_from_env(env: dict, name: str, default: int) -> int:
    raw = str(env.get(name) or '').strip()
    if not raw:
        return default
    try:
        val = int(raw)
        return val if 1 <= val <= 65535 else default
    except ValueError:
        return default


def _default_run_cmd(argv: list[str], timeout: float = 5.0):
    try:
        proc = subprocess.run(
            argv,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        return proc.returncode, proc.stdout or '', proc.stderr or ''
    except FileNotFoundError:
        return 127, '', 'not-found'
    except subprocess.TimeoutExpired:
        return 124, '', 'timeout'
    except OSError as exc:
        return 1, '', _errno_name(exc)


def _default_http_get(url: str, timeout: float = 2.0):
    req = urllib.request.Request(url, method='GET', headers={'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read(BODY_LIMIT).decode('utf-8', errors='replace')
            return int(resp.status), body, None
    except urllib.error.HTTPError as exc:
        return int(exc.code), '', str(exc.reason)
    except Exception as exc:
        return None, '', str(getattr(exc, 'reason', None) or exc)


class Ctx:
    def __init__(
        self,
        *,
        platform: str | None = None,
        home: str | Path | None = None,
        env: dict | None = None,
        repo_root: str | Path | None = None,
        codex_home: str | Path | None = None,
        now: float | None = None,
        timeout: float = 30.0,
        run_cmd=None,
        http_get=None,
        which=None,
    ):
        self.platform = platform or sys.platform
        self.home = Path(home) if home is not None else Path.home()
        self.env = dict(os.environ if env is None else env)
        self.repo_root = Path(repo_root) if repo_root is not None else _DEFAULT_REPO_ROOT
        if codex_home is not None:
            self.codex_home = Path(codex_home)
        else:
            env_home = self.env.get('CODEX_HOME')
            self.codex_home = Path(env_home).expanduser() if env_home else (self.home / '.codex')
        self.now = float(now) if now is not None else time.time()
        self.deadline = time.monotonic() + float(timeout)
        self.run_cmd = run_cmd or _default_run_cmd
        self.http_get = http_get or _default_http_get
        self.which = which or shutil.which
        self.sidecar_port = _port_from_env(self.env, 'CE_PORT', DEFAULT_SIDECAR_PORT)
        self.cdp_port = _port_from_env(self.env, 'CE_CDP_PORT', DEFAULT_CDP_PORT)

    def remaining(self) -> float:
        return max(0.0, self.deadline - time.monotonic())

    def app_version(self) -> str | None:
        pkg_path = self.repo_root / 'package.json'
        try:
            data = json.loads(pkg_path.read_text(encoding='utf-8'))
            return data.get('version') if isinstance(data, dict) else None
        except Exception:
            return None


# ---------------------------------------------------------------------------
# checks
# ---------------------------------------------------------------------------

def _check_os(ctx: Ctx):
    if ctx.platform in SUPPORTED_PLATFORMS:
        return 'pass', f'supported platform ({ctx.platform})', _evidence(ctx.home, platform=ctx.platform), []
    return (
        'fail',
        f'unsupported platform ({ctx.platform})',
        _evidence(ctx.home, platform=ctx.platform),
        _remediation('Use macOS, Windows, or Linux to run CodexEnhancer'),
    )


def _check_python(ctx: Ctx):
    ver = sys.version_info[:3]
    ver_str = '.'.join(str(x) for x in ver)
    if ver[:2] >= MIN_PYTHON:
        return 'pass', f'Python {ver_str} meets >=3.10', _evidence(ctx.home, version=ver_str), []
    return (
        'fail',
        f'Python {ver_str} is older than 3.10',
        _evidence(ctx.home, version=ver_str),
        _remediation('Install Python 3.10 or newer'),
    )


def _check_node(ctx: Ctx):
    candidates = []
    if ctx.env.get('CE_NODE'):
        candidates.append(ctx.env['CE_NODE'])
    found = ctx.which('node')
    if found:
        candidates.append(found)
    if ctx.platform == 'darwin':
        bundled = '/Applications/Codex.app/Contents/Resources/node'
        if Path(bundled).exists():
            candidates.append(bundled)

    if not candidates:
        return (
            'fail',
            'node binary was not found on PATH',
            _evidence(ctx.home, required='>=22.13.0'),
            _remediation('Install Node.js >=22.13.0 and ensure `node` is on PATH'),
        )

    node_bin = candidates[0]
    rc, out, err = ctx.run_cmd([node_bin, '-v'], timeout=min(5.0, ctx.remaining() or 5.0))
    if rc != 0:
        return (
            'fail',
            f'could not execute node ({err or rc})',
            _evidence(ctx.home, node=node_bin, exitCode=rc),
            _remediation('Reinstall Node.js >=22.13.0'),
        )
    parsed = _parse_node_version(out)
    if not parsed:
        return (
            'fail',
            f'could not parse node version output: {out.strip()}',
            _evidence(ctx.home, node=node_bin),
            _remediation('Verify Node.js >=22.13.0 installation'),
        )
    ver_str = f'{parsed[0]}.{parsed[1]}.{parsed[2]}'
    if (parsed[0], parsed[1]) < MIN_NODE:
        return (
            'fail',
            f'Node {ver_str} is below required >=22.13.0',
            _evidence(ctx.home, node=node_bin, version=ver_str, required='>=22.13.0'),
            _remediation('Upgrade Node.js to >=22.13.0'),
        )

    # Probe node:sqlite availability (read-only import check)
    rc_sql, _, err_sql = ctx.run_cmd(
        [node_bin, '-e', "import('node:sqlite').then(()=>process.exit(0)).catch(()=>process.exit(1))"],
        timeout=min(5.0, ctx.remaining() or 5.0),
    )
    if rc_sql != 0:
        return (
            'warn',
            f'Node {ver_str} found, but node:sqlite check returned {rc_sql} (Python SQLite fallback will be used)',
            _evidence(ctx.home, node=node_bin, version=ver_str, sqliteAvailable=False, detail=err_sql),
            _remediation('Upgrade to standard Node.js >=22.13.0 with built-in node:sqlite'),
        )
    return (
        'pass',
        f'Node {ver_str} with node:sqlite is ready',
        _evidence(ctx.home, node=node_bin, version=ver_str, sqliteAvailable=True),
        [],
    )


def _check_codex_app(ctx: Ctx):
    candidates = []
    if ctx.platform == 'darwin':
        candidates.extend([
            Path('/Applications/Codex.app'),
            ctx.home / 'Applications' / 'Codex.app',
        ])
    elif ctx.platform == 'win32':
        local_app = ctx.env.get('LOCALAPPDATA') or str(ctx.home / 'AppData' / 'Local')
        candidates.append(Path(local_app) / 'Programs' / 'Codex' / 'Codex.exe')
    else:
        for name in ('codex-desktop', 'codex'):
            path = ctx.which(name)
            if path:
                candidates.append(Path(path))

    for path in candidates:
        if path.exists():
            return 'pass', f'Codex app found at {_redact_home(str(path), ctx.home)}', _evidence(ctx.home, path=str(path)), []

    if ctx.platform == 'darwin':
        rc, out, _ = ctx.run_cmd(
            ['mdfind', "kMDItemCFBundleIdentifier == 'com.openai.codex'"],
            timeout=min(4.0, ctx.remaining() or 4.0),
        )
        if rc == 0 and out.strip():
            first = out.strip().splitlines()[0].strip()
            return 'pass', f'Codex app located via Spotlight ({_redact_home(first, ctx.home)})', _evidence(ctx.home, path=first), []

    return (
        'warn',
        'Codex desktop app was not found in standard install locations',
        _evidence(ctx.home, platform=ctx.platform),
        _remediation('Install the Codex desktop app or launch it via `npm run launch`'),
    )


def _check_codex_cli(ctx: Ctx):
    candidates = []
    if ctx.env.get('CE_CODEX_CLI'):
        candidates.append(Path(ctx.env['CE_CODEX_CLI']))
    which_cli = ctx.which('codex')
    if which_cli:
        candidates.append(Path(which_cli))
    if ctx.platform == 'darwin':
        candidates.append(Path('/Applications/Codex.app/Contents/Resources/codex'))

    for candidate in candidates:
        if candidate.exists():
            return (
                'pass',
                f'codex CLI available ({_redact_home(str(candidate), ctx.home)})',
                _evidence(ctx.home, path=str(candidate)),
                [],
            )

    return (
        'warn',
        'codex CLI binary was not found (account quota RPC requires `codex app-server`)',
        _evidence(ctx.home, envOverride=ctx.env.get('CE_CODEX_CLI') or None),
        _remediation('Install Codex CLI or set CE_CODEX_CLI to the codex binary path'),
    )


def _check_debug_port(ctx: Ctx):
    url = f'http://127.0.0.1:{ctx.cdp_port}/json/list'
    status, body, err = ctx.http_get(url, timeout=min(2.0, ctx.remaining() or 2.0))
    if status != 200:
        return (
            'warn',
            f'CDP debug endpoint on port {ctx.cdp_port} is not reachable (Codex may not be running with debug port)',
            _evidence(ctx.home, port=ctx.cdp_port, status=status, error=err),
            _remediation(('Launch Codex with debug port enabled', 'npm run launch')),
        )
    try:
        targets = json.loads(body)
        if not isinstance(targets, list):
            raise ValueError('not a list')
    except ValueError:
        return (
            'warn',
            f'CDP debug endpoint on port {ctx.cdp_port} returned non-JSON payload',
            _evidence(ctx.home, port=ctx.cdp_port),
            _remediation(('Check that port is not used by another tool', f'lsof -i :{ctx.cdp_port}')),
        )
    pages = [t for t in targets if isinstance(t, dict) and t.get('type') == 'page']
    codex_pages = [t for t in pages if str(t.get('url') or '').startswith('app://-/')]
    return (
        'pass',
        f'CDP port {ctx.cdp_port} reachable ({len(codex_pages)} Codex page(s), {len(pages)} total)',
        _evidence(ctx.home, port=ctx.cdp_port, pages=len(pages), codexPages=len(codex_pages)),
        [],
    )


def _check_state_db(ctx: Ctx):
    db_path = ctx.codex_home / 'state_5.sqlite'
    if not db_path.exists():
        return (
            'warn',
            f'state_5.sqlite not found under {_redact_home(str(ctx.codex_home), ctx.home)}',
            _evidence(ctx.home, path=str(db_path), exists=False),
            _remediation('Open Codex at least once or verify CODEX_HOME points to your Codex data directory'),
        )
    if not db_path.is_file():
        return (
            'fail',
            'state_5.sqlite exists but is not a regular file',
            _evidence(ctx.home, path=str(db_path)),
            _remediation('Check CODEX_HOME/state_5.sqlite permissions and file type'),
        )
    quoted = urllib.parse.quote(str(db_path))
    conn = None
    try:
        try:
            conn = sqlite3.connect(f'file:{quoted}?mode=ro&immutable=1', uri=True, timeout=1.5)
        except sqlite3.OperationalError:
            conn = sqlite3.connect(f'file:{quoted}?mode=ro', uri=True, timeout=1.5)
        tables = [row[0] for row in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()]
        size = db_path.stat().st_size
        return (
            'pass',
            f'state_5.sqlite readable read-only ({len(tables)} tables, {size} bytes)',
            _evidence(ctx.home, path=str(db_path), tables=len(tables), bytes=size),
            [],
        )
    except Exception as exc:
        return (
            'fail',
            f'could not read state_5.sqlite read-only ({_text(exc, 120, ctx.home)})',
            _evidence(ctx.home, path=str(db_path), error=_errno_name(exc)),
            _remediation('Check file permissions on state_5.sqlite'),
        )
    finally:
        if conn is not None:
            try:
                conn.close()
            except Exception:
                pass


def _check_sessions_dir(ctx: Ctx):
    sessions_dir = ctx.codex_home / 'sessions'
    if not sessions_dir.exists():
        return (
            'warn',
            f'sessions/ directory not found under {_redact_home(str(ctx.codex_home), ctx.home)}',
            _evidence(ctx.home, path=str(sessions_dir), exists=False),
            _remediation('Start a Codex session or verify CODEX_HOME'),
        )
    if not sessions_dir.is_dir():
        return (
            'fail',
            'CODEX_HOME/sessions is not a directory',
            _evidence(ctx.home, path=str(sessions_dir)),
            _remediation('Verify CODEX_HOME/sessions is a readable directory'),
        )
    count = 0
    try:
        for _, _, filenames in os.walk(sessions_dir):
            for name in filenames:
                if name.endswith('.jsonl'):
                    count += 1
    except OSError as exc:
        return (
            'fail',
            f'cannot traverse sessions/ directory ({_errno_name(exc)})',
            _evidence(ctx.home, path=str(sessions_dir), error=_errno_name(exc)),
            _remediation('Check read permissions on CODEX_HOME/sessions'),
        )
    return (
        'pass',
        f'sessions/ directory readable ({count} JSONL session file(s))',
        _evidence(ctx.home, path=str(sessions_dir), jsonlFiles=count),
        [],
    )


def _check_sidecar_health(ctx: Ctx):
    url = f'http://127.0.0.1:{ctx.sidecar_port}/api/health'
    status, body, err = ctx.http_get(url, timeout=min(2.0, ctx.remaining() or 2.0))
    if status != 200:
        return (
            'warn',
            f'sidecar /api/health on port {ctx.sidecar_port} is not running',
            _evidence(ctx.home, port=ctx.sidecar_port, status=status, error=err),
            _remediation(('Start the CodexEnhancer sidecar', 'npm start')),
        )
    try:
        payload = json.loads(body)
        if not isinstance(payload, dict):
            raise ValueError('not an object')
    except ValueError:
        return (
            'fail',
            f'port {ctx.sidecar_port} /api/health returned invalid JSON',
            _evidence(ctx.home, port=ctx.sidecar_port),
            _remediation('Check for another service occupying the sidecar port'),
        )
    if payload.get('service') != 'codex-enhancer':
        return (
            'fail',
            f'port {ctx.sidecar_port} is occupied by another service ({payload.get("service")})',
            _evidence(ctx.home, port=ctx.sidecar_port, service=payload.get('service')),
            _remediation('Set CE_PORT to an unused loopback port'),
        )
    return (
        'pass',
        f'sidecar healthy on port {ctx.sidecar_port} (v{payload.get("release") or "unknown"}, cdp={payload.get("cdp") or "unknown"})',
        _evidence(
            ctx.home,
            port=ctx.sidecar_port,
            release=payload.get('release'),
            cdp=payload.get('cdp'),
        ),
        [],
    )


def _check_preferences(ctx: Ctx):
    pref_path = ctx.repo_root / '.local' / 'preferences.json'
    if not pref_path.exists():
        return (
            'pass',
            'preferences.json not yet created (defaults apply)',
            _evidence(ctx.home, path=str(pref_path), exists=False),
            [],
        )
    if not pref_path.is_file():
        return (
            'fail',
            'preferences.json exists but is not a regular file',
            _evidence(ctx.home, path=str(pref_path)),
            _remediation('Remove or repair .local/preferences.json'),
        )
    try:
        data = json.loads(pref_path.read_text(encoding='utf-8-sig'))
    except Exception as exc:
        return (
            'fail',
            f'preferences.json could not be parsed ({_text(exc, 120, ctx.home)})',
            _evidence(ctx.home, path=str(pref_path), error=_errno_name(exc)),
            _remediation(('Reset preferences via CLI or remove corrupt file', 'node compat/codex-enhancer-cli.mjs prefs get')),
        )
    if not isinstance(data, dict):
        return (
            'fail',
            'preferences.json top-level value is not a JSON object',
            _evidence(ctx.home, path=str(pref_path)),
            _remediation('Replace .local/preferences.json with `{}`'),
        )
    unknown = [k for k in data.keys() if k not in ALLOWED_PREF_KEYS]
    if unknown:
        return (
            'warn',
            f'preferences.json contains {len(unknown)} unrecognized key(s) (ignored at runtime)',
            _evidence(ctx.home, path=str(pref_path), keys=len(data), unknownKeys=unknown),
            _remediation('Inspect .local/preferences.json with `node compat/codex-enhancer-cli.mjs prefs get`'),
        )
    return (
        'pass',
        f'preferences.json valid ({len(data)} stored key(s))',
        _evidence(ctx.home, path=str(pref_path), keys=len(data)),
        [],
    )


def _check_vendored_assets(ctx: Ctx):
    missing = [rel for rel in VENDORED_ASSETS if not (ctx.repo_root / rel).exists()]
    if missing:
        return (
            'fail',
            f'{len(missing)} required asset/compat file(s) missing',
            _evidence(ctx.home, total=len(VENDORED_ASSETS), missing=missing),
            _remediation('Restore missing files from the CodexEnhancer repository'),
        )
    return (
        'pass',
        f'all {len(VENDORED_ASSETS)} vendored assets and core compat files present',
        _evidence(ctx.home, total=len(VENDORED_ASSETS)),
        [],
    )


Spec = namedtuple('Spec', 'cid group title severity check')

CHECKS = (
    Spec('runtime.os', 'runtime', 'Operating system is darwin, win32, or linux', 'high', _check_os),
    Spec('runtime.python', 'runtime', 'Python 3.10+ runs doctor', 'high', _check_python),
    Spec('runtime.node', 'runtime', 'Node >=22.13 is available with node:sqlite', 'high', _check_node),
    Spec('codex.app', 'codex', 'Codex desktop app is installed', 'medium', _check_codex_app),
    Spec('codex.cli', 'codex', 'codex CLI binary is available for quota RPC', 'medium', _check_codex_cli),
    Spec('codex.debug-port', 'codex', 'Codex remote debug port (9229) is reachable', 'medium', _check_debug_port),
    Spec('codex.state-db', 'data', '$CODEX_HOME/state_5.sqlite is readable read-only', 'high', _check_state_db),
    Spec('codex.sessions', 'data', '$CODEX_HOME/sessions/ directory is readable', 'high', _check_sessions_dir),
    Spec('sidecar.health', 'sidecar', 'CodexEnhancer sidecar /api/health responds', 'medium', _check_sidecar_health),
    Spec('fs.preferences', 'fs', 'Preferences file (.local/preferences.json) is valid', 'medium', _check_preferences),
    Spec('assets.vendored', 'assets', 'Vendored JS/CSS/PDF/Office assets & compat modules exist', 'high', _check_vendored_assets),
)

CHECK_IDS = tuple(spec.cid for spec in CHECKS)


def _select_ids(checks):
    if not checks:
        return set(CHECK_IDS)
    if isinstance(checks, str):
        checks = [checks]
    wanted = []
    for item in checks:
        for part in str(item).split(','):
            part = part.strip()
            if part:
                wanted.append(part)
    if not wanted:
        raise DoctorArgumentError('doctor: --check needs at least one check id')
    unknown = [item for item in wanted if item not in CHECK_IDS]
    if unknown:
        raise DoctorArgumentError(f'doctor: unknown check id(s): {", ".join(unknown)}')
    return set(wanted)


def _record(spec: Spec, status: str, message: str, evidence: dict, remediation: list, home: Path) -> dict:
    status = status if status in ('pass', 'warn', 'fail', 'skip') else 'warn'
    remediation = [] if status == 'pass' else list(remediation or [])
    return {
        'id': spec.cid,
        'group': spec.group,
        'title': spec.title,
        'status': status,
        'severity': spec.severity,
        'evidence': evidence if isinstance(evidence, dict) else {},
        'message': _text(message, 300, home),
        'remediation': [
            {
                'text': _text(item.get('text', ''), 240, home),
                'command': _text(item['command'], 240, home) if item.get('command') else None,
            }
            for item in remediation
        ],
    }


def _execute(ctx: Ctx, spec: Spec) -> dict:
    if ctx.remaining() <= 0:
        return _record(
            spec,
            'warn',
            'overall doctor time budget exhausted before this check ran',
            {'reason': 'timeout'},
            [],
            ctx.home,
        )
    try:
        status, message, evidence, remediation = spec.check(ctx)
    except Exception as exc:
        return _record(
            spec,
            'warn',
            f'probe encountered an internal error ({type(exc).__name__})',
            {'reason': 'internal-error', 'exception': type(exc).__name__},
            _remediation('Re-run doctor or report this check id'),
            ctx.home,
        )
    return _record(spec, status, message, evidence, remediation, ctx.home)


def run_checks(**kwargs) -> dict:
    check_ids = kwargs.pop('checks', None)
    strict = bool(kwargs.pop('strict', False))
    timeout = kwargs.pop('timeout', 30.0)
    try:
        timeout = float(timeout)
    except (TypeError, ValueError):
        raise DoctorArgumentError(f'doctor: --timeout must be a number, got "{timeout}"') from None
    if timeout <= 0:
        raise DoctorArgumentError('doctor: --timeout must be positive')

    wanted = _select_ids(check_ids)
    platform = kwargs.get('platform') or sys.platform
    if platform not in SUPPORTED_PLATFORMS:
        raise UnsupportedPlatform(f'Unsupported platform: {platform}')

    ctx = Ctx(timeout=timeout, **kwargs)
    results = [_execute(ctx, spec) for spec in CHECKS if spec.cid in wanted]
    counts = {name: sum(1 for item in results if item['status'] == name) for name in ('pass', 'warn', 'fail', 'skip')}
    overall = 'fail' if counts['fail'] else ('warn' if counts['warn'] else 'pass')
    exit_code = 1 if counts['fail'] or (strict and counts['warn']) else 0
    return {
        'schema': SCHEMA,
        'tool': 'codex-enhancer-doctor',
        'generatedAt': _iso(ctx.now),
        'platform': ctx.platform,
        'appVersion': ctx.app_version(),
        'strict': strict,
        'summary': {
            'overall': overall,
            'counts': counts,
            'exitCode': exit_code,
        },
        'checks': results,
    }


BADGES = {'pass': '[ OK ]', 'warn': '[WARN]', 'fail': '[FAIL]', 'skip': '[SKIP]'}
COLORS = {'pass': '32', 'warn': '33', 'fail': '31', 'skip': '90'}


def _color_enabled(stream, override=None) -> bool:
    if override is not None:
        return bool(override)
    if str(os.environ.get('NO_COLOR') or '').strip():
        return False
    if str(os.environ.get('TERM') or '').strip().lower() == 'dumb':
        return False
    return bool(getattr(stream, 'isatty', None) and stream.isatty())


def render_report(doc: dict, *, color: bool = False, quiet: bool = False) -> list[str]:
    lines = [
        f"CodexEnhancer Doctor · v{doc.get('appVersion') or 'unknown'} · "
        f"{doc.get('platform')} · {doc.get('generatedAt')}"
    ]
    for item in doc['checks']:
        if quiet and item['status'] in ('pass', 'skip'):
            continue
        badge = BADGES.get(item['status'], '[???]')
        if color:
            badge = f"\033[{COLORS.get(item['status'], '0')}m{badge}\033[0m"
        lines.append(f'{badge} {item["id"]:<20} {item["message"]}')
        if item['status'] in ('fail', 'warn'):
            for entry in item['remediation']:
                cmd = entry.get('command')
                txt = entry.get('text') or ''
                if cmd:
                    lines.append(f'       -> {cmd}   # {txt}' if txt else f'       -> {cmd}')
                elif txt:
                    lines.append(f'       -> {txt}')
    c = doc['summary']['counts']
    lines.append(
        f'Summary: {c["pass"]} pass · {c["warn"]} warn · {c["fail"]} fail · {c["skip"]} skip '
        f'-> exit {doc["summary"]["exitCode"]}'
    )
    return lines


def doctor_main(
    argv: list[str] | None = None,
    *,
    stream=None,
    error_stream=None,
    **kwargs,
) -> int:
    stream = stream or sys.stdout
    error_stream = error_stream or sys.stderr
    parser = argparse.ArgumentParser(
        prog='doctor.py',
        description='Read-only health diagnostics for CodexEnhancer.',
    )
    parser.add_argument('--json', action='store_true', dest='as_json', help='Emit machine-readable JSON report')
    parser.add_argument('--strict', action='store_true', help='Exit 1 if any warning is reported')
    parser.add_argument('--check', action='append', dest='checks', help='Run only specific check id(s), comma-separated or repeatable')
    parser.add_argument('--timeout', type=float, default=30.0, help='Overall timeout budget in seconds')
    parser.add_argument('--quiet', action='store_true', help='Only show warnings and failures in human output')
    parser.add_argument('--no-color', action='store_true', help='Disable ANSI colors')
    parser.add_argument('--output', help='Also write JSON report to a file path')

    try:
        args = parser.parse_args(argv)
        doc = run_checks(
            checks=args.checks,
            strict=args.strict,
            timeout=args.timeout,
            **kwargs,
        )
        payload = json.dumps(doc, indent=2, ensure_ascii=True)
        if args.as_json:
            stream.write(payload + '\n')
            stream.flush()
        else:
            use_color = False if args.no_color else _color_enabled(stream)
            for line in render_report(doc, color=use_color, quiet=args.quiet):
                stream.write(line + '\n')
            stream.flush()
        if args.output:
            target = Path(args.output).expanduser()
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(payload + '\n', encoding='utf-8')
        return int(doc['summary']['exitCode'])
    except (UnsupportedPlatform, DoctorArgumentError) as exc:
        error_stream.write(f'CodexEnhancer doctor: {exc}\n')
        return 2
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 2
    except Exception as exc:
        error_stream.write(f'CodexEnhancer doctor internal error: {type(exc).__name__}: {exc}\n')
        return 2


if __name__ == '__main__':
    sys.exit(doctor_main())
