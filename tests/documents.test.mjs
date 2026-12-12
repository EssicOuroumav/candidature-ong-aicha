// t6 : guide d'installation, messages WhatsApp, données personnelles, indicateurs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RACINE } from "./outils/navigateur.mjs";

const lire = (f) => readFileSync(RACINE + f, "utf8");

test("message aux bénévoles : distinct, missions, temps demandé, non rémunéré, sans parler de stage", () => {
  const m = lire("docs/MESSAGES.md");
  const benevoles = m.split(/^## /m).find((s) => /^2\. Vivier de bénévoles/.test(s));
  assert.ok(benevoles, "section bénévoles absente");
  const texte = benevoles.split("\n").filter((l) => l.startsWith(">")).join(" ");
  assert.match(texte, /missions/);
  assert.match(texte, /temps demandé/);
  assert.match(texte, /n'est pas rémunéré/);
  assert.doesNotMatch(texte, /stage|consolation/i);
  assert.ok(m.split(/^## /m).some((s) => /^1\. Candidat\(e\) retenu\(e\)/.test(s)), "message aux retenus absent");
});

test("page : mention de confidentialité (finalité, durée 6 mois, droits par WhatsApp, loi n° 2013-450)", () => {
  const h = lire("index.html");
  const bloc = h.match(/<section[^>]*id="confidentialite"[\s\S]*?<\/section>/)?.[0] || "";
  assert.ok(bloc, "section confidentialité absente");
  const t = bloc.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(t, /uniquement/);
  assert.match(t, /recrutement/);
  assert.match(t, /vivier de bénévoles/);
  assert.match(t, /6 mois/);
  assert.match(t, /supprim/);
  assert.match(t, /WhatsApp/);
  assert.match(t, /2013-450/);
  assert.match(h, /href="#confidentialite"/, "lien vers la mention depuis le formulaire");
});

test("guide d'installation : pas à pas sans terminal, essai ZZTEST puis suppression", () => {
  const g = lire("docs/INSTALLATION.md");
  assert.doesNotMatch(g, /```(bash|sh|shell)?\n/, "aucun bloc de commande");
  assert.doesNotMatch(g, /\b(npm|node|git|gh|curl|terminal)\s/i);
  for (const m of ["script.google.com", "setup", "Application Web", "Tout le monde", "ADRESSE_SCRIPT", "GitHub Actions", "ZZTEST", "Supprimez", "?src=fb"])
    assert.ok(g.includes(m), m);
});

test("indicateurs : taux de clic, complétion (objectif 30 %), candidatures sur 7 jours, lien ?src=fb", () => {
  const k = lire("docs/KPI.md");
  for (const m of ["Taux de clic", "Taux de complétion", "30 %", "7 jours", "?src=fb"]) assert.ok(k.includes(m), m);
});

test("SECURITE.md : routes publiques et protections, chacune avec sa preuve", () => {
  const s = lire("docs/SECURITE.md");
  for (const m of ["doPost", "piège", "doublon", "verrou", "5 Mo", "formule", "ADRESSE_SCRIPT", "tests/"]) assert.ok(s.includes(m), m);
});
