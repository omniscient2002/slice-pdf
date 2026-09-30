import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Writes the on-disk fixtures the suite needs before any spec runs.
 *
 * The e2e specs upload real files through a real file input, so the bytes have
 * to exist on disk. Committing binaries for this goes stale and bloats diffs,
 * and generating them only in a developer's working tree means a clean checkout
 * or a CI runner fails on the first spec that touches them.
 */
export default function globalSetup(): void {
  execFileSync(process.execPath, [join(root, 'e2e/fixtures.mjs')], {
    cwd: root,
    stdio: 'inherit',
  });

  for (const fixture of ['e2e/sample.pdf', 'e2e/page-1.png', 'e2e/page-2.png']) {
    const path = join(root, fixture);
    if (!existsSync(path)) {
      throw new Error(`Fixture generation did not produce ${fixture}`);
    }
  }
}
