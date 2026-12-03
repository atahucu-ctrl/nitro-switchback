/**
 * main.ts — hand-in for Switchback Grand Prix (v2), the racing-game
 * bounty entry.
 *
 * It stages the deliverable: copy game/ and screenshots/ into the
 * output directory, then build /output/dossier.json with the house
 * buildDossier helper from vendor/makefun-game.ts.
 *
 * The site rebuilds that dossier itself and compares bytes, so the
 * helper call below keeps the starter's exact shape:
 * buildDossier(outputDir, caps). The older (gameDir, screenshotsDir)
 * shape throws — that cost the sibling word-game entry a round of
 * debugging before the (outDir, caps) form was confirmed.
 */
import {
  cpSync,
  mkdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildDossier,
  type DossierCaps,
} from "./vendor/makefun-game.ts";

const root = dirname(fileURLToPath(import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(out, { recursive: true });
cpSync(join(root, "game"), join(out, "game"), { recursive: true });
cpSync(join(root, "screenshots"), join(out, "screenshots"), {
  recursive: true,
});

// Caps the scorer itself uses — same values as the kit starter.
const dossierCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const dossier = buildDossier(out, dossierCaps);
writeFileSync(join(out, "dossier.json"), dossier);
