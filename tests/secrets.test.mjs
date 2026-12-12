// Aucun secret ni donnée personnelle réelle dans le dépôt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const fichiers = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { encoding: "utf8" })
  .split("\n").filter((f) => f && !f.startsWith("tests/"));

const motifs = [
  [/AKfycb[\w-]{20,}/, "identifiant de déploiement Apps Script"],
  [/AIza[\w-]{30,}/, "clé d'API Google"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "clé privée"],
  [/(?:ghp|gho|github_pat)_\w{20,}/, "jeton GitHub"],
  [/[\w.+-]+@(?:gmail|icloud|yahoo|outlook|hotmail)\.\w+/i, "adresse e-mail personnelle"],
  [/\+?225[ .]?0\d(?:[ .]?\d{2}){4}/, "numéro ivoirien réel"],
];

test("aucun secret ni donnée personnelle dans les fichiers suivis", () => {
  const trouves = [];
  for (const f of fichiers) {
    let t;
    try { t = readFileSync(f, "utf8"); } catch { continue; }
    for (const [m, nom] of motifs) if (m.test(t)) trouves.push(`${f} : ${nom}`);
  }
  assert.deepEqual(trouves, []);
});
