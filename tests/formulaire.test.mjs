// t2 : le formulaire mobile (11 questions, CV et e-mail facultatifs), dans un vrai Chrome à 375 px.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { servir, lancer, ouvrir, evaluer } from "./outils/navigateur.mjs";
import { verifierFichier, verifierWhatsApp, verifierEmail, TAILLE_MAX_CV } from "../lib/validation.mjs";

test("CV : 6 Mo refusé, type non autorisé refusé, PDF / Word / photo acceptés, absence acceptée", () => {
  const mo = 1024 * 1024;
  assert.equal(TAILLE_MAX_CV, 5 * mo);
  assert.match(verifierFichier({ name: "cv.pdf", size: 6 * mo, type: "application/pdf" }), /5 Mo/);
  assert.match(verifierFichier({ name: "cv.exe", size: 1000, type: "application/x-msdownload" }), /PDF, Word ou photo/);
  assert.match(verifierFichier({ name: "cv.zip", size: 1000, type: "application/zip" }), /PDF, Word ou photo/);
  for (const [name, type] of [["cv.pdf", "application/pdf"], ["cv.doc", "application/msword"], ["cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ["cv.JPG", "image/jpeg"], ["cv.png", "image/png"], ["IMG_1.HEIC", ""]])
    assert.equal(verifierFichier({ name, size: 2 * mo, type }), null, name);
  assert.equal(verifierFichier(null), null);
  assert.match(verifierFichier({ name: "vide.pdf", size: 0, type: "application/pdf" }), /vide/);
});

test("WhatsApp : moins de 8 chiffres refusé, formats ivoiriens acceptés", () => {
  for (const n of ["", "12345", "07 00 00", "abcdefghij"]) assert.match(verifierWhatsApp(n), /numéro/i, n);
  for (const n of ["07 00 00 00 00", "0700000000", "+225 07 00 00 00 00", "+33 6 12 34 56 78"]) assert.equal(verifierWhatsApp(n), null, n);
  assert.match(verifierWhatsApp("1".repeat(16)), /numéro/i);
});

test("e-mail facultatif : vide accepté, adresses courantes acceptées, adresse douteuse refusée avec un message", () => {
  for (const v of ["", "   ", "awa.kone@gmail.com", "a_b-c+d@yahoo.fr", "Awa@Outlook.COM"]) assert.equal(verifierEmail(v), null, v);
  for (const v of ["awa", "awa@", "@gmail.com", "awa@gmail", "awa kone@gmail.com", "a@b.c", "x<y>@gmail.com", "a@b.com, c@d.com"])
    assert.match(verifierEmail(v), /e-mail n'est pas valide/, v);
  assert.match(verifierEmail("a".repeat(250) + "@x.com"), /pas valide/);
});

let srv, b;
before(async () => {
  srv = await servir();
  b = await lancer();
});
after(async () => {
  await b?.fermer();
  srv?.server.close();
});

const remplirValide = `(() => {
  const f = document.querySelector("form#candidature");
  const t = (n, v) => { const e = f.elements[n]; e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); };
  t("nom", "Awa Koné"); t("whatsapp", "07 00 00 00 00"); t("commune", "Yopougon");
  for (const [n, v] of [["etudes", "BTS / Licence"], ["experience", "Moins de 6 mois"], ["bureautique", "Intermédiaire"], ["disponibilite", "Temps plein"], ["benevolat", "Oui"]])
    f.querySelector('input[name="' + n + '"][value="' + v + '"]').click();
  f.elements.accord.checked = true;
  return true;
})()`;

const soumettre = `new Promise((ok) => {
  let prete = null;
  document.addEventListener("candidature-prete", (e) => { prete = e.detail; }, { once: true });
  document.querySelector("form#candidature").requestSubmit();
  setTimeout(() => ok({
    prete: prete && Object.keys(prete),
    erreurs: [...document.querySelectorAll(".erreur")].filter((e) => e.textContent.trim() && e.offsetParent).map((e) => e.id + ":" + e.textContent.trim()),
  }), 150);
})`;

test("à 375 px : un seul écran, pas de débordement, champs en 16 px, zones à toucher de 44 px", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  const r = await evaluer(b, `(() => {
    const f = document.querySelector("form#candidature");
    const petits = [], polices = [];
    for (const e of f.querySelectorAll("input:not([type=hidden]):not([aria-hidden=true]), select, textarea, button, label.choix")) {
      if (!e.offsetParent && e.type !== "radio" && e.type !== "checkbox" && e.type !== "file") continue;
      const cible = (e.type === "radio" || e.type === "checkbox") ? e.closest("label") : e;
      const r = cible.getBoundingClientRect();
      if (r.height < 44) petits.push((e.name || e.id || e.textContent.trim().slice(0, 20)) + " " + Math.round(r.height));
      if (["INPUT", "SELECT", "TEXTAREA"].includes(e.tagName) && parseFloat(getComputedStyle(e).fontSize) < 16) polices.push(e.name);
    }
    return { formulaires: document.querySelectorAll("form").length, etapes: f.querySelectorAll("[data-etape]").length,
      sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, petits, polices };
  })()`);
  assert.equal(r.formulaires, 1);
  assert.equal(r.etapes, 0, "le formulaire doit tenir sur un seul écran (pas d'étapes)");
  assert.ok(r.sw <= r.cw, `débordement ${r.sw} > ${r.cw}`);
  assert.deepEqual(r.petits, [], "zones à toucher de moins de 44 px");
  assert.deepEqual(r.polices, [], "champs en moins de 16 px");
});

test("questions : 1 à 7, 10 et l'accord obligatoires ; motivation (200 car.) et CV facultatifs", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  const r = await evaluer(b, `(() => {
    const f = document.querySelector("form#candidature");
    const req = [...new Set([...f.querySelectorAll("[required]")].map((e) => e.name))].sort();
    const m = f.elements.motivation, cv = f.elements.cv;
    const choix = (n) => [...f.querySelectorAll('input[name="' + n + '"]')].map((e) => e.value);
    return { req, motivMax: m.maxLength, motivReq: m.required, motivLignes: m.rows, cvReq: cv.required, cvType: cv.type, accept: cv.accept,
      etudes: choix("etudes"), experience: choix("experience"), bureautique: choix("bureautique"), disponibilite: choix("disponibilite"), benevolat: choix("benevolat"),
      mention: document.querySelector(".mention")?.textContent.replace(/\\s+/g, " ").trim() };
  })()`);
  assert.deepEqual(r.req, ["accord", "benevolat", "bureautique", "commune", "disponibilite", "etudes", "experience", "nom", "whatsapp"]);
  assert.equal(r.motivMax, 200);
  assert.equal(r.motivReq, false);
  assert.equal(r.motivLignes, 2);
  assert.equal(r.cvReq, false);
  assert.equal(r.cvType, "file");
  for (const ext of [".pdf", ".doc", ".docx", ".jpg", ".png", ".heic"]) assert.ok(r.accept.includes(ext), ext);
  assert.deepEqual(r.etudes, ["BEPC", "BAC", "BTS / Licence", "Master et plus"]);
  assert.deepEqual(r.experience, ["Aucune", "Moins de 6 mois", "6 à 12 mois", "Plus d'un an"]);
  assert.deepEqual(r.bureautique, ["Débutant", "Intermédiaire", "Avancé"]);
  assert.deepEqual(r.disponibilite, ["Temps plein", "Mi-temps", "Week-end"]);
  assert.deepEqual(r.benevolat, ["Oui", "Non"]);
  assert.equal(r.mention, "En envoyant ce formulaire, vous acceptez d'être contacté(e) par WhatsApp pour la suite du recrutement.");
});

test("formulaire vide : un message en texte sous chaque question obligatoire, rien n'est envoyé", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  const r = await evaluer(b, soumettre);
  assert.equal(r.prete, null);
  assert.equal(r.erreurs.length, 9, r.erreurs.join(" | "));
  for (const e of r.erreurs) assert.ok(e.split(":")[1].length > 8, "message trop court : " + e);
});

test("WhatsApp invalide : message sous le champ, saisie conservée, rien n'est envoyé", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  await evaluer(b, remplirValide);
  await evaluer(b, `(() => { const e = document.querySelector("form#candidature").elements.whatsapp; e.value = "12345"; })()`);
  const r = await evaluer(b, soumettre);
  assert.equal(r.prete, null);
  assert.equal(r.erreurs.length, 1);
  assert.match(r.erreurs[0], /^whatsapp-erreur:.*numéro/i);
  const v = await evaluer(b, `(() => { const f = document.querySelector("form#candidature"); return [f.elements.whatsapp.value, f.elements.nom.value, f.elements.etudes.value, document.activeElement?.name]; })()`);
  assert.deepEqual(v, ["12345", "Awa Koné", "BTS / Licence", "whatsapp"]);
});

test("e-mail : vide, la candidature part avec un e-mail vide ; adresse douteuse, message sous le champ et rien n'est envoyé ; corrigée, elle part", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  await evaluer(b, remplirValide);
  const champ = await evaluer(b, `(() => { const e = document.querySelector("form#candidature").elements.email;
    return { type: e.type, req: e.required, auto: e.autocomplete, label: document.querySelector('label[for="email"]').textContent.replace(/\\s+/g, " ").trim() }; })()`);
  assert.deepEqual(champ, { type: "email", req: false, auto: "email", label: "3. Adresse e-mail (facultatif)" });
  const detail = `new Promise((ok) => {
    let d = null;
    document.addEventListener("candidature-prete", (e) => { d = e.detail; }, { once: true });
    document.querySelector("form#candidature").requestSubmit();
    setTimeout(() => ok({ email: d && d.email, prete: !!d, erreur: document.getElementById("email-erreur").textContent.trim(), focus: document.activeElement?.name }), 150);
  })`;
  let r = await evaluer(b, detail);
  assert.deepEqual([r.prete, r.email], [true, ""]);
  await evaluer(b, `(() => { const e = document.querySelector("form#candidature").elements.email; e.value = "awa@gmail"; })()`);
  r = await evaluer(b, detail);
  assert.equal(r.prete, false);
  assert.match(r.erreur, /pas valide/);
  assert.equal(r.focus, "email");
  await evaluer(b, `(() => { const e = document.querySelector("form#candidature").elements.email; e.value = " awa.kone@gmail.com "; e.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  assert.equal(await evaluer(b, `document.getElementById("email-erreur").textContent`), "", "message effacé dès la correction");
  r = await evaluer(b, detail);
  assert.deepEqual([r.prete, r.email, r.erreur], [true, "awa.kone@gmail.com", ""]);
});

test("CV de 6 Mo puis fichier .exe : message en texte, fichier retiré, le formulaire part sans CV", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  await evaluer(b, remplirValide);
  const choisir = (nom, taille, type) => `(() => {
    const i = document.querySelector("form#candidature").elements.cv, dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(${taille})], "${nom}", { type: "${type}" }));
    i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true }));
    return { msg: document.getElementById("cv-erreur").textContent.trim(), n: i.files.length };
  })()`;
  let r = await evaluer(b, choisir("cv.pdf", 6 * 1024 * 1024, "application/pdf"));
  assert.match(r.msg, /5 Mo/);
  assert.equal(r.n, 0);
  r = await evaluer(b, choisir("virus.exe", 2000, "application/x-msdownload"));
  assert.match(r.msg, /PDF, Word ou photo/);
  assert.equal(r.n, 0);
  const s = await evaluer(b, soumettre);
  assert.deepEqual(s.erreurs, []);
  assert.ok(s.prete, "le formulaire doit partir sans CV");
});

test("CV valide de 1 Mo : accepté, nom du fichier affiché, candidature prête avec le fichier", async () => {
  await ouvrir(b, srv.base + "/index.html", 375);
  await evaluer(b, remplirValide);
  const r = await evaluer(b, `(() => {
    const i = document.querySelector("form#candidature").elements.cv, dt = new DataTransfer();
    dt.items.add(new File([new Uint8Array(1024 * 1024)], "mon-cv.pdf", { type: "application/pdf" }));
    i.files = dt.files; i.dispatchEvent(new Event("change", { bubbles: true }));
    return { msg: document.getElementById("cv-erreur").textContent.trim(), info: document.getElementById("cv-info").textContent };
  })()`);
  assert.equal(r.msg, "");
  assert.match(r.info, /mon-cv\.pdf/);
  const s = await evaluer(b, soumettre);
  assert.deepEqual(s.erreurs, []);
  assert.ok(s.prete.includes("cv"));
});

test("parcours chronométré (saisie réaliste sur téléphone) : moins de 3 minutes", async () => {
  // Modèle prudent : 2 caractères par seconde au pouce, 2 s par choix touché, 4 s de lecture par question,
  // 10 s pour choisir un fichier, 20 s de lecture de l'en-tête.
  await ouvrir(b, srv.base + "/index.html", 375);
  const q = await evaluer(b, `(() => {
    const f = document.querySelector("form#candidature");
    return { questions: f.querySelectorAll(".question").length, groupes: new Set([...f.querySelectorAll("input[type=radio]")].map((e) => e.name)).size };
  })()`);
  assert.equal(q.questions, 11);
  const saisie = "Awa Koné".length + "0700000000".length + "awa.kone@gmail.com".length + "Yopougon".length + "J'aime organiser et je maîtrise Word et Excel.".length;
  const secondes = saisie / 2 + (q.groupes + 1) * 2 + q.questions * 4 + 10 + 20 + 3;
  assert.ok(secondes < 180, `${secondes} s`);
});
