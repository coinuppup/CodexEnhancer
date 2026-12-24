import { readdir, stat, readFile } from 'node:fs/promises';
import { join, basename } from 'node:path';

// Inventory is explicitly separate from observed context. Installing a skill does not load it.
export async function staticBase(home) {
  const entries = [];
  async function visit(path, group, depth = 0) {
    if (depth > 10 || entries.length >= 4000) return;
    try {
      const info = await stat(path);
      if (info.isFile()) {
        if (['config.toml', 'AGENTS.md', 'SKILL.md', 'plugin.json'].includes(basename(path))) {
          const text = info.size <= 1048576 ? await readFile(path, 'utf8') : '';
          entries.push({ path, group, estimate: Math.ceil((text.length || info.size) / 4), installedOnly: true });
        }
      } else if (info.isDirectory()) {
        for (const item of await readdir(path, { withFileTypes: true })) {
          if (!item.isSymbolicLink() && !['node_modules', '.git', 'assets', 'vendor'].includes(item.name)) {
            await visit(join(path, item.name), group, depth + 1);
          }
        }
      }
    } catch { /* Optional config locations may not exist. */ }
  }
  for (const name of ['config.toml', 'AGENTS.md', 'skills', 'plugins']) await visit(join(home, name), name);
  return entries;
}

const slug = name => String(name || 'other').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'other';

export function apportionDotMatrix(groups, totalCells = 100) {
  const safeTotal = Math.max(1, Number.isInteger(totalCells) ? totalCells : 100);
  const valid = (groups || []).filter(g => (g?.tokens || g?.weight || 0) > 0);
  const sum = valid.reduce((a, g) => a + (g.tokens || g.weight || 0), 0);
  if (!valid.length || sum <= 0) return [];
  const raw = valid.map((g, idx) => {
    const exact = ((g.tokens || g.weight || 0) / sum) * safeTotal;
    const base = Math.floor(exact);
    return { idx, name: g.name, key: g.key || slug(g.name), base, rem: exact - base };
  });
  let left = safeTotal - raw.reduce((a, x) => a + x.base, 0);
  const byRem = [...raw].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  for (let i = 0; i < left && i < byRem.length; i++) byRem[i].base++;
  return raw.map(x => ({ name: x.name, key: x.key, cells: x.base }));
}

export function composition(s, _base) {
  const groups = Object.entries(s.weights || {}).map(([name, weight]) => ({ name, key: slug(name), weight }));
  if (!groups.length) groups.push({ name: 'Unattributed', key: 'unattributed', weight: 1 });
  const sum = groups.reduce((a, g) => a + g.weight, 0);
  let remaining = s.last.input_tokens;
  return groups.map((g, i) => {
    const tokens = i === groups.length - 1 ? remaining : Math.floor(s.last.input_tokens * g.weight / (sum || 1));
    remaining -= tokens;
    return { ...g, tokens, percent: s.last.input_tokens ? 100 * tokens / s.last.input_tokens : 0, estimated: true };
  });
}

export function inventoryTree(base) {
  return ['config.toml', 'AGENTS.md', 'skills', 'plugins'].map(name => ({
    name,
    children: base.filter(x => x.group === name),
    installedOnly: true,
  }));
}
