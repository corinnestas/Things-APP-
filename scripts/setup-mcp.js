// Ajoute le connecteur MCP d'Ordo à Claude Desktop et à Claude Code (si installé).
// Usage : node scripts/setup-mcp.js
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mcp = path.join(root, 'src', 'mcp.js');
const node = process.execPath;
const args = ['--disable-warning=ExperimentalWarning', mcp];

// 1) Claude Desktop
const configPath =
  process.platform === 'darwin'
    ? path.join(os.homedir(), 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
    : process.platform === 'win32'
      ? path.join(process.env.APPDATA || '', 'Claude', 'claude_desktop_config.json')
      : path.join(os.homedir(), '.config', 'Claude', 'claude_desktop_config.json');

try {
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  let config = {};
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf8');
    if (raw.trim()) config = JSON.parse(raw);
    fs.copyFileSync(configPath, `${configPath}.bak`);
  }
  config.mcpServers ||= {};
  config.mcpServers.ordo = { command: node, args };
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  console.log(`✅ Claude Desktop : connecteur « ordo » ajouté dans ${configPath}`);
  console.log('   Redémarre Claude Desktop pour le voir apparaître.');
} catch (e) {
  console.log(`⚠️  Claude Desktop : impossible de modifier la configuration (${e.message}).`);
}

// 2) Claude Code (ligne de commande)
try {
  execFileSync('claude', ['--version'], { stdio: 'ignore' });
  try {
    execFileSync('claude', ['mcp', 'remove', 'ordo', '-s', 'user'], { stdio: 'ignore' });
  } catch {}
  execFileSync('claude', ['mcp', 'add', 'ordo', '-s', 'user', '--', node, ...args], { stdio: 'inherit' });
  console.log('✅ Claude Code : connecteur « ordo » ajouté (disponible dans tous tes dossiers).');
} catch {
  console.log('ℹ️  Claude Code (CLI) non trouvé. Si tu l’installes plus tard, lance :');
  console.log(`   claude mcp add ordo -s user -- "${node}" ${args.map((a) => `"${a}"`).join(' ')}`);
}
