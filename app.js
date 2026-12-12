// Comportement du formulaire : contrôles avec messages en texte, saisie conservée, CV facultatif.
// Quand tout est valide, la page émet l'événement « candidature-prete » (l'envoi est branché dessus).
import { verifierFichier, verifierWhatsApp, MESSAGES } from "./lib/validation.mjs";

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
  donnees.site_web = champ("site_web").value;
  donnees.cv = cv.files[0] || null;
  document.dispatchEvent(new CustomEvent("candidature-prete", { detail: donnees }));
});
