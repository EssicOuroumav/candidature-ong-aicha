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
  assert.match(f, /,3,0,5,1\)/, "tri : score décroissant (0) puis date croissante (1)");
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

// Cause du bug en production : la feuille de l'ONG est en français (fr_FR) ; Google y lit les formules écrites
// par le script avec « ; » entre les arguments et « \ » entre les colonnes d'un tableau. Avec des virgules : erreur.
const sansTexte = (f) => String(f).replace(/"[^"]*"/g, '""');

test("feuille en français : score et Classement écrits avec « ; » et « \\ », sans aucune virgule hors des textes", () => {
  const g = environnement();
  g.etat.locale = "fr_FR";
  g.ctx.setup();
  g.post(candidature({ cv: { nom: "cv.pdf", base64: pdf() } }));
  const score = String(g.feuille.cellules[1][11]);
  assert.match(score, /^=SUMIFS\('Barème'!\$C:\$C;'Barème'!\$A:\$A;"Niveau d'études";'Barème'!\$B:\$B;E2\)/);
  assert.match(score, /IF\(LEFT\(J2;4\)="http";SUMIFS\(.*\);0\)$/);
  const cl = g.classeur.getSheetByName("Classement");
  const rang = String(cl.getRange(2, 1).getFormula());
  const liste = String(cl.getRange(2, 2).getFormula());
  assert.equal(rang, '=IF(D2="";"";(COUNTIF($D$2:$D$16;">"&D2)+1)&IF(COUNTIF($D$2:$D$16;D2)>1;" (ex æquo)";""))');
  assert.match(liste, /\{Candidatures!B2:B\\Candidatures!C2:C\\Candidatures!L2:L\\Candidatures!M2:M\\Candidatures!A2:A\};Candidatures!B2:B<>""\);3;0;5;1\);15;5\);"Aucune candidature pour le moment"\)$/);
  for (const f of [score, rang, liste]) assert.doesNotMatch(sansTexte(f), /,/, f);
  assert.doesNotMatch(liste, /TRUE|FALSE/, "pas de VRAI/FAUX dont le nom dépend de la langue");
});

test("feuille en anglais : formules à virgules, inchangées", () => {
  const g = environnement();
  g.etat.locale = "en_GB";
  g.ctx.setup();
  g.post(candidature());
  assert.match(String(g.feuille.cellules[1][11]), /^=SUMIFS\('Barème'!\$C:\$C,'Barème'!\$A:\$A,/);
  assert.match(String(g.classeur.getSheetByName("Classement").getRange(2, 2).getFormula()), /\{Candidatures!B2:B,Candidatures!C2:C,/);
});

test("langues : point-virgule pour fr, de, es, pt_BR ; virgule pour en, ja et la Suisse", () => {
  const { ctx } = environnement();
  for (const l of ["fr_FR", "fr_CI", "fr", "de_DE", "es_ES", "pt_BR", "it_IT"]) assert.equal(ctx.separateurPointVirgule(l), true, l);
  for (const l of ["en_US", "en_GB", "ja_JP", "zh_CN", "de_CH", "fr_CH", "", undefined]) assert.equal(ctx.separateurPointVirgule(l), false, String(l));
  assert.equal(ctx.localiser('=IF(A1="a, b",{1,2},3)', "fr_FR"), '=IF(A1="a, b";{1\\2};3)');
});

test("reparerScores() : réécrit le score de chaque ligne et le Classement, sans toucher aux réponses ni aux statuts", () => {
  const g = environnement();
  g.etat.locale = "fr_FR";
  g.ctx.setup();
  g.post(candidature());
  g.post(candidature({ whatsapp: "05 11 22 33 44", nom: "Fatou Diallo" }));
  // Feuille abîmée comme en production : formules à virgules.
  const cl = g.classeur.getSheetByName("Classement");
  g.feuille.cellules[1][11] = "=SUMIFS(A,B,C)";
  g.feuille.cellules[2][11] = "=SUMIFS(A,B,C)";
  g.feuille.cellules[2][12] = "Retenu secrétaire";
  cl.getRange(2, 1).setFormula('=IF(D2="","",1)');
  cl.getRange(2, 2).setFormula("=SORT({A,B},1,FALSE)");
  const avant = g.feuille.cellules.map((l) => l.filter((_, j) => j !== 11));
  g.ctx.reparerScores();
  assert.equal(g.feuille.cellules.length, 3);
  assert.deepEqual(g.feuille.cellules.map((l) => l.filter((_, j) => j !== 11)), avant, "réponses et statuts intacts");
  assert.equal(g.feuille.cellules[0][11], "Score", "en-tête intact");
  assert.match(String(g.feuille.cellules[1][11]), /;E2\)/);
  assert.match(String(g.feuille.cellules[2][11]), /;E3\)/);
  for (let i = 2; i <= 16; i++) assert.doesNotMatch(sansTexte(cl.getRange(i, 1).getFormula()), /,/);
  assert.doesNotMatch(sansTexte(cl.getRange(2, 2).getFormula()), /,/);
  assert.ok(g.etat.journal.some((m) => /Scores réparés : 2 ligne\(s\), langue de la feuille fr_FR/.test(m)));
  assert.deepEqual(g.etat.verrou.slice(-2), ["pris", "rendu"]);
});
