// Fermeture automatique des candidatures le 15/12/2026 à 15 h (Abidjan) : page remplacée par un message, rien n'est envoyé.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { servir, lancer, ouvrir, evaluer, RACINE } from "./outils/navigateur.mjs";
import { CLOTURE, estFerme, MESSAGE_FERME } from "../lib/cloture.mjs";

test("date de fermeture : 15 décembre 2026 à 15 h 00, heure d'Abidjan (UTC)", () => {
  assert.equal(CLOTURE, "2026-12-15T15:00:00Z");
  assert.equal(estFerme(Date.parse("2026-12-15T14:34:00Z")), false, "encore ouvert à la fin de la publicité (14 h 34)");
  assert.equal(estFerme(Date.parse("2026-12-15T14:59:59Z")), false);
  assert.equal(estFerme(Date.parse("2026-12-15T15:00:00Z")), true);
  assert.equal(estFerme(Date.parse("2026-12-16T09:00:00Z")), true);
  assert.equal(estFerme(Date.now(), ""), false, "date vide : toujours ouvert");
  assert.equal(estFerme(Date.now(), "pas une date"), false, "date illisible : on ne ferme pas par erreur");
  assert.match(MESSAGE_FERME.texte, /sont closes/);
});

let srv, b, cloture = "";
const recus = [];
before(async () => {
  const vrai = await readFile(RACINE + "lib/cloture.mjs", "utf8");
  srv = await servir({
    "/lib/cloture.mjs": (req, res) => {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(vrai.replace(/export const CLOTURE = "[^"]*";/, `export const CLOTURE = "${cloture}";`));
    },
    "/config.js": (req, res) => {
      res.writeHead(200, { "content-type": "text/javascript" });
      res.end(`export const ADRESSE_SCRIPT = "${srv.base}/script";`);
    },
    "/script": (req, res) => {
      recus.push(req.method);
      res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
      res.end(JSON.stringify({ ok: true, code: "recu" }));
    },
  });
  b = await lancer();
});
after(async () => {
  await b?.fermer();
  srv?.server.closeAllConnections();
  srv?.server.close();
});

const ecran = `(() => ({
  formVisible: !document.getElementById("candidature").hidden,
  resultat: !document.getElementById("resultat").hidden,
  titre: document.querySelector("#resultat h2").textContent,
  texte: document.querySelector("#resultat p").textContent,
  intro: !document.querySelector(".intro").hidden,
  donnees: !document.getElementById("confidentialite").hidden,
}))()`;

test("après l'heure : le formulaire est remplacé par « Candidatures closes », aucun débordement à 375 px", async () => {
  cloture = "2020-01-01T00:00:00Z";
  await ouvrir(b, srv.base + "/index.html", 375);
  const e = await evaluer(b, ecran);
  assert.deepEqual([e.formVisible, e.resultat, e.intro, e.donnees], [false, true, false, false]);
  assert.equal(e.titre, "Candidatures closes");
  assert.match(e.texte, /secrétaire bénévole \(stage\) sont closes/);
  assert.equal(await evaluer(b, "document.documentElement.scrollWidth <= 375"), true);
});

test("page ouverte avant l'heure, envoyée après : message de fermeture et rien n'est envoyé au script", async () => {
  const fin = Date.now() + 10000; // marge : le chargement peut être lent quand tous les tests tournent ensemble
  cloture = new Date(fin).toISOString();
  recus.length = 0;
  await ouvrir(b, srv.base + "/index.html", 375);
  assert.equal((await evaluer(b, ecran)).formVisible, true, "encore ouvert à l'ouverture de la page");
  await new Promise((r) => setTimeout(r, Math.max(0, fin - Date.now()) + 300));
  await evaluer(b, `(() => {
    const f = document.querySelector("form#candidature");
    const t = (n, v) => { f.elements[n].value = v; };
    t("nom", "Awa Koné"); t("whatsapp", "07 00 00 00 00"); t("commune", "Yopougon");
    for (const [n, v] of [["etudes", "BAC"], ["experience", "Aucune"], ["bureautique", "Avancé"], ["disponibilite", "Mi-temps"], ["benevolat", "Non"]])
      f.querySelector('input[name="' + n + '"][value="' + v + '"]').click();
    f.elements.accord.checked = true;
    f.requestSubmit();
    return true;
  })()`);
  await new Promise((r) => setTimeout(r, 500));
  const e = await evaluer(b, ecran);
  assert.equal(e.titre, "Candidatures closes");
  assert.equal(e.formVisible, false);
  assert.deepEqual(recus, [], "aucune candidature envoyée après l'heure");
});

test("date vide : le formulaire reste ouvert", async () => {
  cloture = "";
  recus.length = 0;
  await ouvrir(b, srv.base + "/index.html", 375);
  assert.equal((await evaluer(b, ecran)).formVisible, true);
});
