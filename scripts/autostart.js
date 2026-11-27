// Démarrage automatique d'Ordo et d'Ollama à l'ouverture de session (macOS, sans mot de passe admin).
// Crée deux « LaunchAgents » dans ~/Library/LaunchAgents : ils démarrent à la connexion et redémarrent
// tout seuls en cas d'arrêt. Rien n'est installé ailleurs, et rien n'est supprimé sauf avec « off ».
//
// Usage : node scripts/autostart.js [on|off|status]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const home = os.homedir();
const dataDir = process.env.ORDO_DATA_DIR || path.join(home, '.ordo');
const agentsDir = path.join(home, 'Library', 'LaunchAgents');
const uid = process.getuid?.() ?? 501;
const ORDO = 'local.ordo.server';
const OLLAMA = 'local.ordo.ollama';
const ORDO_PORT = Number(process.env.PORT) || 4747;

const sh = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  }
};

function nodeBin() {
  // Le Node privé d'Ordo d'abord, puis celui qui exécute ce script.
  const own = path.join(dataDir, 'runtime', 'node', 'bin', 'node');
  return fs.existsSync(own) ? own : process.execPath;
}

function ollamaBin() {
  const candidates = [
    process.env.OLLAMA_BIN,
    path.join(home, 'Applications', 'Ollama.app', 'Contents', 'Resources', 'ollama'),
    '/Applications/Ollama.app/Contents/Resources/ollama',
    '/opt/homebrew/bin/ollama',
    '/usr/local/bin/ollama',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function plist({ label, args, env = {}, cwd, log }) {
  const arr = args.map((a) => `    <string>${xml(a)}</string>`).join('\n');
  const envXml = Object.entries(env)
    .map(([k, v]) => `    <key>${xml(k)}</key>\n    <string>${xml(v)}</string>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${xml(label)}</string>
  <key>ProgramArguments</key>
  <array>
${arr}
  </array>
${cwd ? `  <key>WorkingDirectory</key>\n  <string>${xml(cwd)}</string>\n` : ''}  <key>EnvironmentVariables</key>
  <dict>
${envXml}
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>15</integer>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>StandardOutPath</key>
  <string>${xml(log)}</string>
  <key>StandardErrorPath</key>
  <string>${xml(log)}</string>
</dict>
</plist>
`;
}

// Processus déjà lancés à la main (par ex. « ollama serve » dans un Terminal) qui occupent le port :
// on ne les arrête que s'ils sont bien Ordo ou Ollama, pour laisser la place à la version automatique.
function stopManual(port, pattern) {
  const pids = (sh('/usr/sbin/lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t']) || '').split('\n').filter(Boolean);
  for (const pid of pids) {
    const cmd = sh('/bin/ps', ['-o', 'command=', '-p', pid]) || '';
    if (pattern.test(cmd)) {
      try {
        process.kill(Number(pid), 'SIGTERM');
        console.log(`   (arrêt de l’instance lancée à la main, pid ${pid})`);
      } catch {}
    }
  }
}

function load(file, label) {
  sh('/bin/launchctl', ['bootout', `gui/${uid}/${label}`]);
  if (sh('/bin/launchctl', ['bootstrap', `gui/${uid}`, file]) === null) {
    // Ancienne syntaxe en secours.
    sh('/bin/launchctl', ['load', '-w', file]);
  }
}

function running(label) {
  const out = sh('/bin/launchctl', ['print', `gui/${uid}/${label}`]);
  if (!out) return 'non installé';
  const pid = out.match(/\bpid = (\d+)/)?.[1];
  const state = out.match(/\bstate = (\w+)/)?.[1];
  return pid ? `actif (pid ${pid})` : state || 'installé';
}

async function ping(url) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(2000) });
    return r.ok;
  } catch {
    return false;
  }
}

async function on() {
  fs.mkdirSync(agentsDir, { recursive: true });
  fs.mkdirSync(dataDir, { recursive: true });
  const node = nodeBin();
  const basePath = [path.dirname(node), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':');

  const ordoFile = path.join(agentsDir, `${ORDO}.plist`);
  fs.writeFileSync(
    ordoFile,
    plist({
      label: ORDO,
      args: [node, '--disable-warning=ExperimentalWarning', path.join(root, 'src', 'server.js')],
      cwd: root,
      env: { PATH: basePath, PORT: String(ORDO_PORT), ...(process.env.ORDO_DATA_DIR ? { ORDO_DATA_DIR: dataDir } : {}) },
      log: path.join(dataDir, 'server.log'),
    }),
  );
  console.log(`✅ Ordo démarrera à chaque ouverture de session (${ordoFile})`);

  const ollama = ollamaBin();
  let ollamaFile = null;
  if (ollama) {
    ollamaFile = path.join(agentsDir, `${OLLAMA}.plist`);
    fs.writeFileSync(
      ollamaFile,
      plist({
        label: OLLAMA,
        args: [ollama, 'serve'],
        env: {
          PATH: basePath,
          OLLAMA_HOST: '127.0.0.1:11434',
          // Réglages qui accélèrent un gros modèle sur Apple Silicon et réduisent la mémoire du contexte.
          OLLAMA_FLASH_ATTENTION: '1',
          OLLAMA_KV_CACHE_TYPE: 'q8_0',
          OLLAMA_MAX_LOADED_MODELS: '1',
          OLLAMA_NUM_PARALLEL: '1',
        },
        log: path.join(dataDir, 'ollama.log'),
      }),
    );
    console.log(`✅ Ollama (IA locale) démarrera aussi, avec flash attention et cache q8_0 (${ollamaFile})`);
  } else {
    console.log('ℹ️  Ollama introuvable : seul Ordo démarrera automatiquement.');
  }

  if (process.platform !== 'darwin') {
    console.log('ℹ️  Ce n’est pas un Mac : fichiers écrits, mais rien n’a été chargé.');
    return;
  }
  stopManual(ORDO_PORT, /src\/server\.js/);
  if (ollamaFile) stopManual(11434, /ollama.*\bserve\b/);
  await new Promise((r) => setTimeout(r, 800));
  load(ordoFile, ORDO);
  if (ollamaFile) load(ollamaFile, OLLAMA);
  await new Promise((r) => setTimeout(r, 2500));
  await status();
}

function off() {
  for (const label of [ORDO, OLLAMA]) {
    const file = path.join(agentsDir, `${label}.plist`);
    if (process.platform === 'darwin') sh('/bin/launchctl', ['bootout', `gui/${uid}/${label}`]);
    if (fs.existsSync(file)) {
      fs.rmSync(file);
      console.log(`🛑 Démarrage automatique retiré : ${label}`);
    }
  }
  console.log('Tu peux toujours lancer Ordo avec « Lancer Ordo.command ».');
}

async function status() {
  const ordoUp = await ping(`http://127.0.0.1:${ORDO_PORT}/api/counts`);
  const ollamaUp = await ping('http://127.0.0.1:11434/api/tags');
  console.log(`Ordo   : ${running(ORDO)} · ${ordoUp ? `répond sur http://localhost:${ORDO_PORT}` : 'ne répond pas'}`);
  console.log(`Ollama : ${running(OLLAMA)} · ${ollamaUp ? 'répond sur le port 11434' : 'ne répond pas'}`);
  if (!ordoUp) console.log(`   Journal : ${path.join(dataDir, 'server.log')}`);
}

const cmd = process.argv[2] || 'on';
if (cmd === 'on' || cmd === 'install') await on();
else if (cmd === 'off' || cmd === 'uninstall') off();
else if (cmd === 'status') await status();
else console.log('Usage : node scripts/autostart.js [on|off|status]');
