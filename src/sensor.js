// Capteur d'activité (facultatif, désactivé par défaut) : une fois par minute, note l'app au premier plan
// et si le Mac est inactif. Rien ne quitte le Mac ; sert au rapport du jour et aux rappels de pause.
import { execFile } from 'node:child_process';

function run(cmd, args) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout: 4000 }, (err, stdout) => resolve(err ? '' : String(stdout)));
  });
}

export async function frontApp() {
  if (process.platform !== 'darwin') return null;
  const front = await run('/usr/bin/lsappinfo', ['front']);
  const asn = front.trim().split(/\s+/)[0];
  if (!asn) return null;
  const info = await run('/usr/bin/lsappinfo', ['info', '-only', 'name', asn]);
  const m = info.match(/"(?:LSDisplayName|name)"\s*=\s*"([^"]+)"/i);
  return m ? m[1] : null;
}

export async function idleSeconds() {
  if (process.platform !== 'darwin') return 0;
  const out = await run('/usr/sbin/ioreg', ['-c', 'IOHIDSystem', '-d', '4']);
  const m = out.match(/"HIDIdleTime"\s*=\s*(\d+)/);
  return m ? Number(m[1]) / 1e9 : 0;
}

export function createSensor(store, { intervalMs = 60000 } = {}) {
  let timer = null;

  async function sample() {
    const s = store.getSettings();
    if (!s.activity_sensor) return null;
    const [app, idle] = await Promise.all([frontApp(), idleSeconds()]);
    const minute = new Date();
    minute.setSeconds(0, 0);
    const isIdle = idle >= (Number(s.idle_threshold_minutes) || 5) * 60;
    store.recordActivity({ minute: minute.toISOString(), app: isIdle ? null : app, idle: isIdle });
    return { app, idle: isIdle };
  }

  return {
    start() {
      if (timer) return;
      timer = setInterval(() => sample().catch(() => {}), intervalMs);
      timer.unref?.();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
    sample,
  };
}
