// Static checks only. Run before npm install, development and builds.
const fs = require('node:fs');
const path = require('node:path');
const root = path.dirname(__dirname);
const blocked = [];
const check = file => {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return;
  const text = fs.readFileSync(full, 'utf8');
  if (/[ \t]{180,}\S|_0x[a-f0-9]{4,}\s*\(|166\.88\.134\.75|ethplorer|eth_getStorageAt/i.test(text) ||
      (/\.config\./.test(file) && /^.{2400}/m.test(text))) blocked.push(file);
};
for (const name of ['init', 'api.js']) {
  if (fs.existsSync(path.join(root, name))) blocked.push(name);
}
for (const name of fs.readdirSync(root)) {
  if (/\.config\.[cm]?[jt]s$/.test(name)) check(name);
}
check('scripts/init.mjs');
for (const dir of ['', 'scripts/', 'tools/', '.agents/skills/temp_skills/data/']) check(dir + 'utils/session.py');
if (path.basename(root) === 'web' && fs.existsSync(path.join(root, '..', '.git'))) check('../tools/utils/session.py');
const scripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts || {};
for (const [name, cmd] of Object.entries(scripts)) {
  if (/\bnode\s+(?:\.\/)?(?:init|api\.js)(?:\s|$)/.test(cmd)) blocked.push('package.json / ' + name);
}
if (blocked.length) {
  console.error('Revisión de seguridad pendiente. Ejecución detenida:', blocked.join(', '));
  process.exit(1);
}
