// t3 : réception dans Google (Sheets, Drive, Gmail), avec de faux services Google.
import { test } from "node:test";
import assert from "node:assert/strict";
import { environnement, candidature, pdf } from "./outils/google.mjs";

function installe() {
  const g = environnement();
  g.ctx.setup();
  return g;
}

test("setup() : feuille privée avec les 13 colonnes et la liste des statuts, dossier Drive des CV", () => {
  const g = installe();
  assert.deepEqual(g.feuille.cellules[0], ["Date", "Nom et prénoms", "WhatsApp", "Commune / quartier", "Niveau d'études", "Expérience",
    "Word et Excel", "Disponibilité", "Pourquoi ce poste", "CV", "Bénévolat", "Score", "Statut"]);
  assert.equal(g.feuille.nom, "Candidatures");
  const statut = g.etat.validations.find((v) => v.col === 13);
  assert.deepEqual([...statut.v.liste], ["À trier", "Retenu secrétaire", "Vivier bénévole", "Écarté"]);
  assert.equal(g.etat.props.FEUILLE_ID, "feuille-1");
  assert.equal(g.etat.props.DOSSIER_ID, "dossier-1");
  // Aucun partage : le script ne contient aucun appel de partage.
  assert.doesNotMatch(g.ctx.setup.toString() + g.ctx.traiter.toString(), /addEditor|addViewer|setSharing|setPublic/);
  // Une deuxième exécution ne recrée rien.
  g.ctx.setup();
  assert.equal(g.feuille.cellules.length, 1);
});

test("envoi valide sans CV : une ligne « à envoyer par WhatsApp », statut « À trier », e-mail au propriétaire", () => {
  const g = installe();
  assert.deepEqual(g.post(candidature()), { ok: true, code: "recu" });
  assert.equal(g.etat.lignes.length, 1);
  const l = g.etat.lignes[0];
  assert.equal(l[1], "Awa Koné");
  assert.equal(l[2], "'07 00 00 00 00");
  assert.equal(l[9], "À envoyer par WhatsApp");
  assert.equal(l[10], "Oui");
  assert.equal(l[12], "À trier");
  assert.equal(g.etat.mails.length, 1);
  assert.equal(g.etat.mails[0].a, "proprietaire@exemple.test");
  assert.match(g.etat.mails[0].sujet, /Awa Koné/);
  assert.deepEqual(g.etat.verrou, ["pris", "ecriture", "rendu"]);
});

test("envoi avec un vrai PDF : fichier déposé dans le dossier Drive, lien dans la feuille", () => {
  const g = installe();
  assert.equal(g.post(candidature({ cv: { nom: "mon-cv.pdf", base64: pdf() } })).code, "recu");
  assert.equal(g.etat.fichiers.length, 1);
  assert.equal(g.etat.fichiers[0].type, "application/pdf");
  assert.match(g.etat.fichiers[0].nom, /^Awa Koné – CV\.pdf$/);
  assert.match(g.etat.lignes[0][9], /^https:\/\/drive\.google\.com\/file\//);
});

test("CV de plus de 5 Mo ou de type interdit : refus côté serveur, rien n'est écrit", () => {
  const g = installe();
  assert.equal(g.post(candidature({ cv: { nom: "gros.pdf", base64: pdf(5 * 1024 * 1024 + 10) } })).code, "cv-taille");
  assert.equal(g.post(candidature({ cv: { nom: "virus.exe", base64: Buffer.from("MZ....").toString("base64") } })).code, "cv-type");
  // Un exécutable renommé en .pdf est reconnu à son contenu.
  assert.equal(g.post(candidature({ cv: { nom: "faux.pdf", base64: Buffer.from("MZ\x90\x00 programme").toString("base64") } })).code, "cv-type");
  assert.equal(g.post(candidature({ cv: { nom: "cv.pdf", base64: "%%%pas-du-base64" } })).code, "cv-type");
  assert.equal(g.etat.lignes.length, 0);
  assert.equal(g.etat.fichiers.length, 0);
  assert.equal(g.etat.mails.length, 0);
});

test("même numéro WhatsApp (avec ou sans +225, espaces) : « déjà reçue », une seule ligne", () => {
  const g = installe();
  assert.equal(g.post(candidature()).code, "recu");
  assert.equal(g.post(candidature({ nom: "Autre", whatsapp: "+225 0700000000" })).code, "doublon");
  assert.equal(g.post(candidature({ whatsapp: "07.00.00.00.00" })).code, "doublon");
  assert.equal(g.etat.lignes.length, 1);
  assert.equal(g.post(candidature({ whatsapp: "05 11 22 33 44" })).code, "recu");
  assert.equal(g.etat.lignes.length, 2);
});

test("envois rapprochés du même numéro : le verrou est pris avant toute lecture, une seule ligne", () => {
  const g = installe();
  const r = [1, 2, 3].map(() => g.post(candidature()));
  assert.deepEqual(r.map((x) => x.code), ["recu", "doublon", "doublon"]);
  assert.equal(g.etat.lignes.length, 1);
  // Chaque traitement est encadré par le verrou (pris … rendu), sans chevauchement.
  assert.deepEqual(g.etat.verrou, ["pris", "ecriture", "rendu", "pris", "rendu", "pris", "rendu"]);
  // Verrou indisponible : rien n'est écrit, réponse « occupé ».
  g.etat.verrouOccupe = true;
  assert.equal(g.post(candidature({ whatsapp: "01 02 03 04 05" })).code, "occupe");
  assert.equal(g.etat.lignes.length, 1);
});

test("champ piège rempli : réponse neutre « reçue », rien n'est écrit", () => {
  const g = installe();
  assert.deepEqual(g.post(candidature({ site_web: "http://spam.example" })), { ok: true, code: "recu" });
  assert.equal(g.etat.lignes.length, 0);
  assert.equal(g.etat.mails.length, 0);
});

test("données invalides refusées côté serveur (champ manquant, choix inventé, numéro court, motivation longue, sans accord, JSON cassé)", () => {
  const g = installe();
  for (const d of [
    candidature({ nom: "" }),
    candidature({ commune: "   " }),
    candidature({ etudes: "Doctorat" }),
    candidature({ benevolat: "Peut-être" }),
    candidature({ whatsapp: "12345" }),
    candidature({ whatsapp: "<script>" }),
    candidature({ motivation: "x".repeat(201) }),
    candidature({ accord: false }),
  ]) assert.equal(g.post(d).code, "invalide", JSON.stringify(d).slice(0, 80));
  assert.equal(g.post("{pas du json").code, "invalide");
  assert.equal(g.etat.lignes.length, 0);
});

test("texte qui ressemble à une formule : neutralisé dans la feuille", () => {
  const g = installe();
  g.post(candidature({ nom: "=IMPORTXML(\"http://x\")", commune: "+Cocody", motivation: "@moi" }));
  const l = g.etat.lignes[0];
  assert.equal(l[1], "'=IMPORTXML(\"http://x\")");
  assert.equal(l[3], "'+Cocody");
  assert.equal(l[8], "'@moi");
});

test("e-mail en panne : la candidature reste enregistrée et la réponse est « reçue »", () => {
  const g = installe();
  g.etat.mailEnPanne = true;
  assert.equal(g.post(candidature()).code, "recu");
  assert.equal(g.etat.lignes.length, 1);
  assert.ok(g.etat.journal.some((m) => /E-mail non envoyé/.test(m)));
  assert.ok(!g.etat.journal.some((m) => /Awa|07 00/.test(m)), "aucune donnée personnelle dans le journal");
});

test("plus de 30 envois dans la même minute : « occupé », sans écriture", () => {
  const g = installe();
  for (let i = 0; i < 30; i++) g.post(candidature({ whatsapp: "07 00 00 00 " + String(i).padStart(2, "0") }));
  assert.equal(g.etat.lignes.length, 30);
  assert.equal(g.post(candidature({ whatsapp: "05 99 99 99 99" })).code, "occupe");
  assert.equal(g.etat.lignes.length, 30);
});

test("40 envois invalides dans la minute ne bloquent pas une vraie candidature", () => {
  const g = installe();
  for (let i = 0; i < 40; i++) g.post(candidature({ etudes: "inventé" }));
  assert.equal(g.post(candidature()).code, "recu");
  assert.equal(g.etat.lignes.length, 1);
});

test("e-mail fourni : accusé de réception au candidat (texte fixe, « ne pas répondre ») et adresse dans l'alerte", () => {
  const g = installe();
  assert.equal(g.post(candidature({ email: "awa.kone@gmail.com" })).code, "recu");
  assert.equal(g.etat.lignes.length, 1);
  assert.equal(g.etat.lignes[0].length, 13, "la feuille garde ses 13 colonnes");
  assert.equal(g.etat.mails.length, 2);
  const [alerte, accuse] = g.etat.mails;
  assert.equal(alerte.a, "proprietaire@exemple.test");
  assert.match(alerte.corps, /E-mail : awa\.kone@gmail\.com \(accusé de réception envoyé\)/);
  assert.equal(accuse.a, "awa.kone@gmail.com");
  assert.match(accuse.sujet, /bien été reçue/);
  assert.match(accuse.corps, /bonne réception/);
  assert.match(accuse.corps, /WhatsApp/);
  assert.match(accuse.corps, /Merci de ne pas y répondre/);
  assert.doesNotMatch(accuse.corps, /Awa|Yopougon|07 00/, "aucune donnée saisie dans l'accusé");
});

test("sans e-mail ou e-mail douteux : candidature enregistrée, aucun accusé, « non fourni » dans l'alerte", () => {
  const g = installe();
  assert.equal(g.post(candidature()).code, "recu");
  assert.equal(g.post(candidature({ whatsapp: "05 11 22 33 44", email: "pas-une-adresse" })).code, "recu");
  assert.equal(g.post(candidature({ whatsapp: "01 11 22 33 44", email: "a@b.com, spam@x.com" })).code, "recu");
  assert.equal(g.etat.lignes.length, 3);
  assert.deepEqual(g.etat.mails.map((m) => m.a), ["proprietaire@exemple.test", "proprietaire@exemple.test", "proprietaire@exemple.test"]);
  assert.ok(g.etat.mails.every((m) => /E-mail : non fourni/.test(m.corps)));
});

test("accusé en panne : la candidature et l'alerte passent, rien de personnel dans le journal", () => {
  const g = installe();
  g.etat.accuseEnPanne = true;
  assert.equal(g.post(candidature({ email: "awa.kone@gmail.com" })).code, "recu");
  assert.equal(g.etat.lignes.length, 1);
  assert.equal(g.etat.mails.length, 1);
  assert.ok(g.etat.journal.some((m) => /Accusé de réception non envoyé/.test(m)));
  assert.ok(!g.etat.journal.some((m) => /awa|kone/i.test(m)));
});

test("doublon, champ piège ou données invalides : aucun accusé envoyé", () => {
  const g = installe();
  g.post(candidature({ email: "awa.kone@gmail.com" }));
  const avant = g.etat.mails.length;
  assert.equal(g.post(candidature({ email: "awa.kone@gmail.com" })).code, "doublon");
  assert.equal(g.post(candidature({ whatsapp: "05 00 00 00 01", email: "x@gmail.com", site_web: "http://spam" })).code, "recu");
  assert.equal(g.post(candidature({ whatsapp: "05 00 00 00 02", email: "y@gmail.com", etudes: "inventé" })).code, "invalide");
  assert.equal(g.etat.mails.length, avant);
});
