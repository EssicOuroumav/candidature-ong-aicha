// Comportement du formulaire : contrôles avec messages en texte, saisie conservée, CV facultatif.
// Quand tout est valide, la page émet l'événement « candidature-prete » (l'envoi est branché dessus).
import { verifierFichier, verifierWhatsApp, verifierEmail, MESSAGES } from "./lib/validation.mjs";
import { ADRESSE_SCRIPT } from "./config.js";
import { estFerme, MESSAGE_FERME } from "./lib/cloture.mjs";

const form = document.getElementById("candidature");
const champ = (n) => form.elements[n];
const zoneErreur = (n) => document.getElementById(n + "-erreur");

function montrer(n, msg) {
  const z = zoneErreur(n);
  if (!z) return;
  z.textContent = msg || "";
  const el = champ(n);
  const cible = el instanceof RadioNodeList ? el[0]?.closest("fieldset") : el;
  if (cible) cible.toggleAttribute("aria-invalid", !!msg);
}

function erreurDe(n) {
  const el = champ(n);
  if (n === "whatsapp") return verifierWhatsApp(el.value);
  if (n === "accord") return el.checked ? null : MESSAGES.accord;
  const v = el instanceof RadioNodeList ? el.value : el.value.trim();
  return v ? null : MESSAGES[n];
}

// Effacer le message dès que la personne corrige.
form.addEventListener("input", (e) => {
  const n = e.target.name;
  if (n in MESSAGES && zoneErreur(n)?.textContent && !erreurDe(n)) montrer(n, "");
  if (n === "motivation") document.getElementById("motivation-compte").textContent = e.target.value.length;
  if (n === "email" && zoneErreur("email").textContent && !verifierEmail(e.target.value)) montrer("email", "");
});
form.addEventListener("change", (e) => {
  const n = e.target.name;
  if (n in MESSAGES && !erreurDe(n)) montrer(n, "");
});

// CV : contrôlé dès le choix ; un fichier refusé est retiré, le formulaire reste envoyable sans lui.
const cv = champ("cv");
cv.addEventListener("change", () => {
  const f = cv.files[0] || null;
  const msg = verifierFichier(f);
  document.getElementById("cv-erreur").textContent = msg || "";
  document.getElementById("cv-info").textContent = f && !msg ? `Fichier joint : ${f.name} (${(f.size / 1024 / 1024).toFixed(1).replace(".", ",")} Mo)` : "";
  if (msg) cv.value = "";
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  let premier = null;
  for (const n of Object.keys(MESSAGES)) {
    const msg = erreurDe(n);
    montrer(n, msg);
    if (msg && !premier) premier = n;
    // L'e-mail (facultatif) est contrôlé à sa place dans l'ordre du formulaire, juste après le WhatsApp.
    if (n === "whatsapp") {
      const m = verifierEmail(champ("email").value);
      montrer("email", m);
      if (m && !premier) premier = "email";
    }
  }
  if (premier) {
    const el = champ(premier);
    (el instanceof RadioNodeList ? el[0] : el).focus();
    return;
  }
  // Un fichier refusé a déjà été retiré : la candidature part sans CV, l'ancien message n'a plus lieu d'être.
  document.getElementById("cv-erreur").textContent = "";
  const donnees = {};
  for (const n of [...Object.keys(MESSAGES), "motivation"]) {
    const el = champ(n);
    donnees[n] = n === "accord" ? el.checked : el.value.trim();
  }
  donnees.email = champ("email").value.trim();
  donnees.site_web = champ("site_web").value;
  donnees.cv = cv.files[0] || null;
  document.dispatchEvent(new CustomEvent("candidature-prete", { detail: donnees }));
});

// Envoi vers le script Google : adresse lue dans config.js (remplie à la publication).

const bouton = form.querySelector(".envoyer");
const etat = document.getElementById("envoi-etat");
const LIBELLE = bouton.textContent;

function afficherResultat(titre, texte) {
  const s = document.getElementById("resultat");
  s.querySelector("h2").textContent = titre;
  s.querySelector("p").textContent = texte;
  form.hidden = true;
  document.querySelector(".intro").hidden = true;
  s.hidden = false;
  s.querySelector("h2").focus();
  window.scrollTo(0, 0);
}

function lireBase64(fichier) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] || "");
    r.onerror = () => ko(r.error);
    r.readAsDataURL(fichier);
  });
}

// Candidatures closes : le formulaire est remplacé par le message, dès l'ouverture de la page
// ou au moment d'envoyer si la page avait été ouverte avant l'heure de fermeture.
const fermer = () => {
  document.getElementById("confidentialite").hidden = true; // plus rien n'est collecté
  afficherResultat(MESSAGE_FERME.titre, MESSAGE_FERME.texte);
};
if (estFerme()) fermer();

if (!ADRESSE_SCRIPT) {
  etat.textContent = "Formulaire en préparation : les candidatures ne sont pas encore ouvertes. Revenez un peu plus tard.";
  bouton.disabled = true;
}

let enCours = false;
document.addEventListener("candidature-prete", async (e) => {
  if (estFerme()) return fermer();
  if (!ADRESSE_SCRIPT || enCours) return;
  enCours = true;
  bouton.disabled = true;
  bouton.textContent = "Envoi en cours…";
  etat.textContent = "";
  const d = { ...e.detail };
  try {
    if (d.cv) d.cv = { nom: d.cv.name, base64: await lireBase64(d.cv) };
    const ctrl = new AbortController();
    const minuterie = setTimeout(() => ctrl.abort(), 60000);
    let rep;
    try {
      rep = await fetch(ADRESSE_SCRIPT, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" }, // requête simple : pas de pré-vérification CORS
        body: JSON.stringify(d),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(minuterie);
    }
    const r = await rep.json();
    if (r.code === "recu") {
      return afficherResultat("Candidature reçue. Merci !",
        (d.email ? "Un e-mail de confirmation vous a été envoyé (pensez à regarder dans les spams). " : "") +
        "Nous vous écrirons sur WhatsApp. Sans CV joint, vous pourrez nous l'envoyer en réponse à ce message.");
    }
    if (r.code === "doublon") {
      return afficherResultat("Candidature déjà reçue",
        "Une candidature avec ce numéro WhatsApp nous est déjà parvenue. Inutile de la renvoyer : nous vous écrirons sur WhatsApp.");
    }
    if (r.code === "cv-taille" || r.code === "cv-type") {
      document.getElementById("cv-erreur").textContent = r.code === "cv-taille"
        ? "Ce fichier dépasse 5 Mo. Choisissez un fichier plus léger, ou envoyez votre CV plus tard par WhatsApp."
        : "Ce fichier n'a pas pu être lu comme un PDF, Word ou photo. Choisissez un autre fichier, ou envoyez-le plus tard par WhatsApp.";
      cv.value = "";
      document.getElementById("cv-info").textContent = "";
      cv.focus();
      return;
    }
    throw new Error(r.code || "reponse");
  } catch {
    etat.textContent = "Envoi impossible pour le moment. Vérifiez votre connexion internet, puis appuyez de nouveau sur « Envoyer ma candidature ». Vos réponses sont conservées.";
  } finally {
    enCours = false;
    if (!form.hidden) {
      bouton.disabled = false;
      bouton.textContent = LIBELLE;
    }
  }
});
