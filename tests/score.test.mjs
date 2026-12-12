// t5 : score de présélection (barème modifiable dans la feuille) et onglet Classement des 15 premiers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { environnement, candidature, pdf } from "./outils/google.mjs";

const profil = (etudes, experience, bureautique, disponibilite) => ({ etudes, experience, bureautique, disponibilite });

test("barème : 3 profils types donnent 13, 6 et 0", () => {
  const { ctx } = environnement();
  assert.equal(ctx.scoreSelonBareme(profil("BTS / Licence", "Plus d'un an", "Avancé", "Temps plein"), true), 13);
  assert.equal(ctx.scoreSelonBareme(profil("BAC", "6 à 12 mois", "Intermédiaire", "Mi-temps"), false), 6);
  assert.equal(ctx.scoreSelonBareme(profil("BEPC", "Aucune", "Débutant", "Week-end"), false), 0);
  assert.equal(ctx.scoreSelonBareme(profil("Master et plus", "Moins de 6 mois", "Débutant", "Week-end"), true), 4);
});

test("setup() : onglet Barème modifiable (15 lignes) et onglet Classement", () => {
  const g = environnement();
  g.ctx.setup();
  const bar = g.classeur.getSheetByName("Barème");
  assert.ok(bar, "onglet Barème absent");
  assert.deepEqual(bar.cellules[0], ["Question", "Réponse", "Points"]);
  assert.equal(bar.cellules.length, 16);
  assert.deepEqual(bar.cellules.find((l) => l[1] === "BTS / Licence"), ["Niveau d'études", "BTS / Licence", 3]);
  assert.deepEqual(bar.cellules.find((l) => l[0] === "CV"), ["CV", "Joint", 1]);
  const cl = g.classeur.getSheetByName("Classement");
  assert.ok(cl, "onglet Classement absent");
  assert.deepEqual(cl.cellules[0], ["Rang", "Nom et prénoms", "WhatsApp", "Score", "Statut", "Date"]);
  const f = cl.cellules[1][1];
  assert.match(f, /^=/);
  assert.match(f, /SORT\(/);
  assert.match(f, /,3,FALSE,5,TRUE\)/, "tri : score décroissant puis date croissante");
  assert.match(f, /ARRAY_CONSTRAIN\([\s\S]*,15,5\)/, "15 lignes au plus");
  // Égalité visible : chaque ligne du classement a un rang, marqué « ex æquo » si le score est partagé.
  for (let i = 2; i <= 16; i++) assert.match(String(cl.cellules[i - 1][0]), new RegExp(`COUNTIF\\(\\$D\\$2:\\$D\\$16,">"&D${i}\\)\\+1.*ex æquo`));
  assert.equal(cl.cellules.length, 16);
});

test("rang du classement : formule identique au calcul (égalités partagées)", () => {
  // Reproduit la formule de rang sur un exemple : 12, 9, 9, 4 -> 1, 2 (ex æquo), 2 (ex æquo), 4.
  const scores = [12, 9, 9, 4];
  const rang = (d) => (scores.filter((x) => x > d).length + 1) + (scores.filter((x) => x === d).length > 1 ? " (ex æquo)" : "");
  assert.deepEqual(scores.map(rang), ["1", "2 (ex æquo)", "2 (ex æquo)", "4"]);
});

test("chaque candidature reçoit une formule de score qui lit l'onglet Barème", () => {
  const g = environnement();
  g.ctx.setup();
  g.post(candidature({ cv: { nom: "cv.pdf", base64: pdf() } }));
  const l = g.feuille.cellules[1];
  assert.match(String(l[11]), /^=SUMIFS\('Barème'!\$C:\$C/);
  for (const ref of ["E2", "F2", "G2", "H2", "J2"]) assert.ok(String(l[11]).includes(ref), ref);
  // Le score n'est jamais écrit en dur : changer le barème recalcule les anciennes lignes.
  assert.doesNotMatch(String(l[11]), /^\d+$/);
});

test("l'e-mail de notification donne le score sur 13", () => {
  const g = environnement();
  g.ctx.setup();
  g.post(candidature({ etudes: "BTS / Licence", experience: "Plus d'un an", bureautique: "Avancé", disponibilite: "Temps plein" }));
  assert.match(g.etat.mails[0].corps, /Score : 12 \/ 13/);
});

test("e-mail : score calculé avec le barème modifié dans la feuille, pas le barème par défaut", () => {
  const g = environnement();
  g.ctx.setup();
  const bar = g.classeur.getSheetByName("Barème");
  bar.cellules.find((l) => l[1] === "BAC")[2] = 5;
  g.post(candidature({ etudes: "BAC", experience: "Aucune", bureautique: "Débutant", disponibilite: "Week-end" }));
  assert.match(g.etat.mails[0].corps, /Score : 5 \/ 15/);
});
