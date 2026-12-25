import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

// Build an allowlist, not a runtime cache of user requests. APKs and
// version metadata must never be embedded or served from this cache.
export function offlineApp() {
  let root;
  return {
    name: 'cubert-offline',
    apply: 'build',
    configResolved(config) { root = config.build.outDir; },
    writeBundle() {
      const files = readdirSync(root, { recursive: true, withFileTypes: true })
        .filter(file => file.isFile())
        .map(file => join(file.parentPath, file.name))
        .map(file => file.slice(root.length + 1).replaceAll('\\', '/'))
        .filter(file => /^(index\.html$|manifest\.webmanifest$|assets\/|icons\/|theme-backgrounds\/)/.test(file))
        .sort();
      const worker = readFileSync(new URL('./offline-worker.js', import.meta.url), 'utf8');
      const hash = createHash('sha256').update(worker);
      for (const file of files) hash.update(file).update(readFileSync(join(root, file)));
      const version = hash.digest('hex').slice(0, 16);
      writeFileSync(join(root, 'sw.js'), 'const version = "' + version + '", files = ' + JSON.stringify(files) + ';\n' + worker);
    },
  };
}
