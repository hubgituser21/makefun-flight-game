// Ash Runners of Nusa Seruni: hand-in program for make.fun's "Make the best flight game" bounty.
// Node 22, standard library only. It copies the playable game (game/) and its screenshots
// (screenshots/) into the output directory and writes dossier.json with the kit's buildDossier.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
//
// The grader runs it twice in a sandbox with no network and compares the bytes; nothing here
// depends on time, randomness or the machine, so both runs write the same files.

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, as the kit states them in RULES.txt (the gate section).
const SCORER_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Copy one folder of the repository into the output, replacing whatever a previous local run left there. */
function copyFolder(name: 'game' | 'screenshots'): void {
  const from = join(repoRoot, name);
  const to = join(outputDir, name);
  if (existsSync(to)) rmSync(to, { recursive: true, force: true });
  mkdirSync(to, { recursive: true });
  if (existsSync(from)) cpSync(from, to, { recursive: true });
}

/** A short local report of what a refusal is probably about, so a failed run says more than one line. */
function describeTree(): string[] {
  const lines: string[] = [];
  const shots = join(outputDir, 'screenshots');
  if (existsSync(shots)) {
    for (const name of readdirSync(shots).sort()) {
      const size = lstatSync(join(shots, name)).size;
      lines.push(`  screenshots/${name}: ${size.toLocaleString('en-US')} bytes${size > 262144 ? ' (over 256 KiB)' : ''}`);
    }
  }
  if (!existsSync(join(outputDir, 'game', 'index.html'))) lines.push('  game/index.html is missing');
  return lines;
}

mkdirSync(outputDir, { recursive: true });
copyFolder('game');
copyFolder('screenshots');

try {
  writeFileSync(join(outputDir, 'dossier.json'), buildDossier(outputDir, SCORER_CAPS));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: buildDossier refused the entry: ${err.message}`);
  for (const line of describeTree()) console.error(line);
  process.exitCode = 1;
}
