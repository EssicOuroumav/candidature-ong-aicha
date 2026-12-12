// t4 : envoi de la page vers le script Google (faux serveur local) et écrans de résultat.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { servir, lancer, ouvrir, evaluer } from "./outils/navigateur.mjs";

let srv, b;
const recu = [];
let reponse = { code: "recu", ok: true };
let enPanne = false;
let lenteur = 0;

before(async () => {
  srv = await servir({
    "/script": (req, res) => {
      if (enPanne) {
        req.socket.destroy();
        return;
      }
      let corps = "";
      req.on("data", (d) => (corps += d));
      req.on("end", () => {
        recu.push({ type: req.headers["content-type"], corps: JSON.parse(corps) });
        setTimeout(() => {
          res.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
          res.end(JSON.stringify(reponse));
        }, lenteur);
      });
    },
  });
  b = await lancer();
});
after(async () => {
  await b?.fermer();
  srv?.server.closeAllConnections();
  srv?.server.close();
});

// Remplace config.js par une version d'essai (la vraie adresse n'est jamais dans le dépôt).
async function ouvrirEcoute(handler) {
  await b.send("Fetch.enable", { patterns: [{ urlPattern: "*/config.js" }] });
  const fin = b.ecouteur(handler);
  try {
    await ouvrir(b, srv.base + "/index.html", 375);
  } finally {
    fin();
    await b.send("Fetch.disable");
  }
}

const remplir = (avecCv) => `(() => {
  const f = document.querySelector("form#candidature");
  const t = (n, v) => { f.elements[n].value = v; };
  t("nom", "Awa Koné"); t("whatsapp", "07 00 00 00 00"); t("commune", "Yopougon"); t("motivation", "J'aime organiser.");
  for (const [n, v] of [["etudes", "BAC"], ["experience", "Aucune"], ["bureautique", "Avancé"], ["disponibilite", "Mi-temps"], ["benevolat", "Non"]])
    f.querySelector('input[name="' + n + '"][value="' + v + '"]').click();
  f.elements.accord.checked = true;
  ${avecCv ? `const dt = new DataTransfer(); dt.items.add(new File([new TextEncoder().encode("%PDF-1.4 essai")], "cv.pdf", { type: "application/pdf" }));
  f.elements.cv.files = dt.files; f.elements.cv.dispatchEvent(new Event("change", { bubbles: true }));` : ""}
  return true;
})()`;

const envoyerEtAttendre = (ms = 800) => `new Promise((ok) => {
  const f = document.querySelector("form#candidature");
  f.requestSubmit();
  const pendant = { desactive: f.querySelector(".envoyer").disabled, texte: f.querySelector(".envoyer").textContent };
  f.requestSubmit(); // double clic : ne doit rien renvoyer
  setTimeout(() => {
    // Une page sans écran de résultat donne un échec net, pas un blocage.
    const r = document.getElementById("resultat") || Object.assign(document.createElement("section"), { hidden: true, innerHTML: "<h2></h2><p></p>" });
    const zone = (id) => document.getElementById(id)?.textContent.trim() ?? "(absent)";
    ok({ pendant, formVisible: !f.hidden, resultatVisible: !r.hidden, titre: r.querySelector("h2").textContent.trim(),
      texte: r.querySelector("p").textContent.trim(), etat: zone("envoi-etat"),
      cvErreur: zone("cv-erreur"), nom: f.elements.nom.value,
      boutonActif: !f.querySelector(".envoyer").disabled, focus: document.activeElement?.tagName });
  }, ${ms});
})`;

test("sans adresse de script (config.js du dépôt) : « formulaire en préparation », rien n'est envoyé", async () => {
  recu.length = 0;
  await ouvrir(b, srv.base + "/index.html", 375);
  await evaluer(b, remplir(false));
  const r = await evaluer(b, envoyerEtAttendre(300));
  assert.match(r.etat, /Formulaire en préparation/);
  assert.equal(r.boutonActif, false);
  assert.equal(recu.length, 0);
});

test("succès avec CV : un seul envoi malgré le double clic, bouton désactivé pendant l'envoi, écran de confirmation", async () => {
  recu.length = 0;
  reponse = { ok: true, code: "recu" };
  lenteur = 200;
  await ouvrirEcoute(remplacerConfig);
  await evaluer(b, remplir(true));
  const r = await evaluer(b, envoyerEtAttendre(1200));
  assert.equal(recu.length, 1, "un seul envoi");
  assert.match(recu[0].type, /^text\/plain/);
  const c = recu[0].corps;
  assert.equal(c.nom, "Awa Koné");
  assert.equal(c.accord, true);
  assert.equal(c.cv.nom, "cv.pdf");
  assert.equal(Buffer.from(c.cv.base64, "base64").toString(), "%PDF-1.4 essai");
  assert.equal(r.pendant.desactive, true);
  assert.match(r.pendant.texte, /Envoi en cours/);
  assert.equal(r.formVisible, false);
  assert.equal(r.resultatVisible, true);
  assert.match(r.titre, /Candidature reçue/);
  assert.equal(r.texte, "Nous vous écrirons sur WhatsApp. Sans CV joint, vous pourrez nous l'envoyer en réponse à ce message.");
  assert.equal(r.focus, "H2");
});

test("doublon : écran « déjà reçue »", async () => {
  recu.length = 0;
  reponse = { ok: false, code: "doublon" };
  lenteur = 0;
  await ouvrirEcoute(remplacerConfig);
  await evaluer(b, remplir(false));
  const r = await evaluer(b, envoyerEtAttendre());
  assert.equal(recu.length, 1);
  assert.equal(recu[0].corps.cv, null);
  assert.equal(r.resultatVisible, true);
  assert.match(r.titre, /déjà reçue/);
});

test("CV refusé par le serveur (trop lourd) : message sous le CV, formulaire conservé et renvoyable", async () => {
  reponse = { ok: false, code: "cv-taille" };
  await ouvrirEcoute(remplacerConfig);
  await evaluer(b, remplir(true));
  const r = await evaluer(b, envoyerEtAttendre());
  assert.equal(r.formVisible, true);
  assert.match(r.cvErreur, /5 Mo/);
  assert.equal(r.nom, "Awa Koné");
  assert.equal(r.boutonActif, true);
});

test("script injoignable (réseau coupé) : message pour réessayer, saisie conservée, bouton réactivé", async () => {
  enPanne = true;
  try {
    await ouvrirEcoute(remplacerConfig);
    await evaluer(b, remplir(false));
    const r = await evaluer(b, envoyerEtAttendre(1500));
    assert.equal(r.formVisible, true);
    assert.equal(r.resultatVisible, false);
    assert.match(r.etat, /Envoi impossible.*réessa|Envoi impossible.*de nouveau/);
    assert.equal(r.nom, "Awa Koné");
    assert.equal(r.boutonActif, true);
  } finally {
    enPanne = false;
  }
});

test("réponse « occupé » ou inattendue du serveur : même message pour réessayer", async () => {
  reponse = { ok: false, code: "occupe" };
  await ouvrirEcoute(remplacerConfig);
  await evaluer(b, remplir(false));
  const r = await evaluer(b, envoyerEtAttendre());
  assert.match(r.etat, /Envoi impossible/);
  assert.equal(r.formVisible, true);
});

// Fournit config.js d'essai à la place du vrai fichier.
function remplacerConfig(m) {
  if (m.method === "Fetch.requestPaused")
    b.send("Fetch.fulfillRequest", {
      requestId: m.params.requestId,
      responseCode: 200,
      responseHeaders: [{ name: "content-type", value: "text/javascript" }],
      body: Buffer.from(`export const ADRESSE_SCRIPT = "${srv.base}/script";`).toString("base64"),
    });
}

test("publication : l'adresse du script vient de la variable du dépôt, contrôlée, jamais du code", async () => {
  const { readFileSync } = await import("node:fs");
  const w = readFileSync(new URL("../.github/workflows/pages.yml", import.meta.url), "utf8");
  assert.match(w, /vars\.ADRESSE_SCRIPT/);
  // Seuls lettres, chiffres, _ et - entre /s/ et /exec : ni guillemet ni retour à la ligne ne peuvent passer.
  const motif = w.match(/grep -Eqx '([^']+)'/)?.[1];
  assert.ok(motif, "contrôle de l'adresse absent");
  const re = new RegExp("^" + motif.replace(/\\\\/g, "\\") + "$");
  assert.ok(re.test("https://script.google.com/macros/s/AbC_12-x/exec"));
  for (const mauvais of ['https://script.google.com/macros/s/x";alert(1);"/exec', "https://script.google.com/macros/s/a\nb/exec", "https://evil.example/macros/s/x/exec"])
    assert.ok(!re.test(mauvais), mauvais);
  assert.match(w, /> _site\/config\.js/);
  assert.match(readFileSync(new URL("../config.js", import.meta.url), "utf8"), /ADRESSE_SCRIPT = "";/);
});
