// t1 : page valide, publiable, et lisible sur téléphone (375 px) dans un vrai Chrome sans fenêtre.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { RACINE, servir, lancer, ouvrir, evaluer } from "./outils/navigateur.mjs";

const lire = (f) => readFileSync(join(RACINE, f), "utf8");

test("index.html : structure HTML valide (doctype, langue, encodage, fenêtre mobile, titre)", () => {
  assert.ok(existsSync(join(RACINE, "index.html")), "index.html manquant");
  const h = lire("index.html");
  assert.match(h, /^<!DOCTYPE html>/i);
  assert.match(h, /<html lang="fr"/);
  assert.match(h, /<meta charset="utf-8">/i);
  assert.match(h, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.match(h, /<title>[^<]{10,}<\/title>/);
  assert.match(h, /<meta name="description" content="[^"]{20,}">/);
});

test("index.html : identifiants uniques et chaque champ a son étiquette", () => {
  const h = lire("index.html");
  const ids = [...h.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], "identifiants en double");
  for (const m of h.matchAll(/<(input|select|textarea)\b[^>]*>/g)) {
    const balise = m[0];
    if (/type="(hidden|radio|checkbox|submit)"/.test(balise) || /aria-hidden="true"/.test(balise)) continue;
    const id = balise.match(/\sid="([^"]+)"/)?.[1];
    assert.ok(id && new RegExp(`<label[^>]*for="${id}"`).test(h), `champ sans étiquette : ${balise}`);
  }
});

test("index.html : toutes les balises sont bien imbriquées et fermées", () => {
  const h = lire("index.html").replace(/<!--[\s\S]*?-->/g, "").replace(/<!DOCTYPE[^>]*>/i, "");
  const vides = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
  const pile = [];
  for (const m of h.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b[^>]*?(\/?)>/g)) {
    const [, fin, nom] = m;
    const n = nom.toLowerCase();
    if (vides.has(n)) continue;
    if (!fin) pile.push(n);
    else assert.equal(pile.pop(), n, `</${n}> ferme une autre balise`);
  }
  assert.deepEqual(pile, [], "balises jamais fermées");
});

test("publication GitHub Pages : vérification avant mise en ligne", () => {
  const w = lire(".github/workflows/pages.yml");
  assert.match(w, /branches:\s*\[\s*main\s*\]/);
  assert.match(w, /bash \.claude\/verifier\.sh/);
  assert.match(w, /actions\/upload-pages-artifact/);
  assert.match(w, /actions\/deploy-pages/);
  assert.match(w, /pages:\s*write/);
  assert.match(w, /id-token:\s*write/);
  // Seuls les fichiers de la page sont publiés (pas les tests ni le script Google).
  assert.match(w, /_site/);
});

test("à 375 px : aucun débordement horizontal, aucune erreur, aucune requête vers un autre site", async () => {
  const { server, base } = await servir();
  const b = await lancer();
  try {
    // La page doit exister (sinon Chrome affiche sa propre page d'erreur, avec un titre).
    assert.equal((await fetch(base + "/index.html")).status, 200, "index.html absent");
    await ouvrir(b, base + "/index.html", 375);
    assert.match(await evaluer(b, "document.title"), /ONG AICHA/);
    const r = await evaluer(b, `({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h1: document.querySelector("h1")?.textContent.trim() || "" })`);
    assert.ok(r.h1.length > 5, "titre principal absent");
    assert.ok(r.sw <= r.cw, `débordement : ${r.sw} px pour ${r.cw} px`);
    assert.deepEqual(b.journal.slice(), [], "erreurs dans la console");
    const externes = (b.journal.requetes || []).filter((u) => !u.startsWith(base) && !u.startsWith("data:"));
    assert.deepEqual(externes, [], "requêtes vers un autre site");
  } finally {
    await b.fermer();
    server.close();
  }
});
