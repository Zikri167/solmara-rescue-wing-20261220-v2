// SOLMARA RESCUE WING — hand-in program (Node 22, standard library only).
//
// The game itself is the static site under game/ (index.html plus its ES modules,
// no library, no network request). This program copies game/ and screenshots/
// from beside this file into the output directory (/output in the grader, or
// MAKEFUN_OUTPUT_DIR locally) and writes dossier.json there with buildDossier
// from the vendored make.fun library, under the scorer's caps: dossier text
// 160 KiB, at most 4 screenshots of at most 256 KiB each, game/ at most 993
// files and directories and 48 MiB in all, every game path at most 1000 bytes.
// The copy is sorted and content-only, so two runs write identical bytes.

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyTreeSorted(from: string, to: string): void {
  mkdirSync(to, { recursive: true });
  const names = readdirSync(from).sort();
  for (const name of names) {
    const src = join(from, name);
    const dst = join(to, name);
    if (statSync(src).isDirectory()) copyTreeSorted(src, dst);
    else cpSync(src, dst);
  }
}

// The gate takes 3 or 4 screenshots, each at most 256 KiB; fail loudly here
// rather than hand in a set the scorer would refuse.
function checkScreenshots(): void {
  const dir = join(here, 'screenshots');
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => !n.startsWith('.')).sort() : [];
  if (names.length < 3 || names.length > 4) {
    throw new Error(`screenshots/ holds ${names.length} images, the gate takes 3 or 4`);
  }
  for (const name of names) {
    const bytes = statSync(join(dir, name)).size;
    if (bytes > 262144) throw new Error(`screenshots/${name} is ${bytes} bytes, over the 256 KiB cap`);
  }
}

function handIn(): void {
  checkScreenshots();
  mkdirSync(out, { recursive: true });
  copyTreeSorted(join(here, 'game'), join(out, 'game'));
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  if (existsSync(join(here, 'screenshots'))) {
    copyTreeSorted(join(here, 'screenshots'), join(out, 'screenshots'));
  }
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
}

try {
  handIn();
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
