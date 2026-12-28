// Ejecutar antes de publicar cambios: node herramientas/preparar-version.mjs
// Escribe en sw.js y js/version.js una versión nueva si algo ha cambiado. Con --check solo comprueba.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const walk = (dir) => readdirSync(join(root, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
const files = ['index.html', 'manifest.webmanifest', ...['content', 'css', 'icons', 'js'].flatMap(walk)].sort();

const swPath = join(root, 'sw.js'), vPath = join(root, 'js/version.js');
const sw = readFileSync(swPath, 'utf8');
const hash = createHash('sha256');
for (const f of files) if (f !== 'js/version.js') hash.update(f).update(readFileSync(join(root, f)));
hash.update(sw.replace(/^const (VERSION|FILES) = .*$/gm, ''));
const id = hash.digest('hex').slice(0, 7);

const current = /^const VERSION = '(.*)';$/m.exec(sw)[1];
if (current.endsWith(id)) console.log(`Sin cambios: ${current}`);
else if (process.argv.includes('--check')) { console.error('Hay cambios sin versión nueva.'); process.exit(1); }
else {
  const version = `${new Date().toISOString().slice(0, 10)}-${id}`;
  writeFileSync(swPath, sw.replace(/^const VERSION = .*$/m, `const VERSION = '${version}';`).replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(files)};`));
  writeFileSync(vPath, `export const APP_VERSION = '${version}';\n`);
  console.log(`Versión nueva: ${version}`);
}
