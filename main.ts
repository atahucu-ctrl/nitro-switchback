/**
 * main.ts — the make.fun hand-in for Nitro Switchback.
 *
 * Copies game/ and screenshots/ from this repository to the output
 * directory and writes /output/dossier.json with buildDossier from the
 * house library vendor/makefun-game.ts.
 *
 * buildDossier takes (outputDir, caps) — the gate rebuilds the dossier
 * with the same library and compares it byte for byte, so this call
 * must match the kit starter's exactly. (Verified against the starter
 * during the sibling word-game entry: the old (gameDir, screenshotsDir)
 * call shape crashes; (outDir, caps) is correct.)
 */
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, type DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, "game"), join(outDir, "game"), { recursive: true });
cpSync(join(repoRoot, "screenshots"), join(outDir, "screenshots"), {
  recursive: true,
});

// The scorer's own caps, copied from the kit starter's main.ts.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const dossier = buildDossier(outDir, caps);
writeFileSync(join(outDir, "dossier.json"), dossier);
