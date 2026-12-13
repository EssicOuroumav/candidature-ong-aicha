// Règles de validation partagées par la page (navigateur) et les tests (node).
// Le script Google refait les mêmes contrôles côté serveur : la page ne suffit jamais.

export const TAILLE_MAX_CV = 5 * 1024 * 1024; // 5 Mo
export const EXTENSIONS_CV = [".pdf", ".doc", ".docx", ".jpg", ".jpeg", ".png", ".heic", ".heif"];

const extension = (nom) => {
  const i = String(nom || "").lastIndexOf(".");
  return i < 0 ? "" : String(nom).slice(i).toLowerCase();
};

// Renvoie un message d'erreur en texte, ou null si le fichier convient (ou s'il n'y a pas de fichier).
export function verifierFichier(f) {
  if (!f) return null;
  if (!EXTENSIONS_CV.includes(extension(f.name))) return "Ce type de fichier n'est pas accepté. Envoyez un PDF, Word ou photo (JPG, PNG, HEIC).";
  if (!f.size) return "Ce fichier est vide. Choisissez un autre fichier.";
  if (f.size > TAILLE_MAX_CV) return "Ce fichier dépasse 5 Mo. Choisissez un fichier plus léger, ou envoyez votre CV plus tard par WhatsApp.";
  return null;
}

export const chiffres = (v) => String(v || "").replace(/\D/g, "");

// Numéro WhatsApp : 8 à 15 chiffres, espaces, points, tirets et « + » initial tolérés.
export function verifierWhatsApp(v) {
  const s = String(v || "").trim();
  if (!s) return "Indiquez votre numéro WhatsApp.";
  if (!/^\+?[\d\s.\-]+$/.test(s)) return "Ce numéro n'est pas valide : utilisez seulement des chiffres (exemple : 07 00 00 00 00).";
  const n = chiffres(s).length;
  if (n < 8 || n > 15) return "Ce numéro n'est pas valide : il doit compter au moins 8 chiffres (exemple : 07 00 00 00 00).";
  return null;
}

// E-mail facultatif : vide accepté ; sinon une adresse plausible (le script Google refait le contrôle).
export const MOTIF_EMAIL = /^[^\s@<>"',;:()\[\]\\]+@[^\s@<>"',;:()\[\]\\]+\.[A-Za-z]{2,}$/;
export function verifierEmail(v) {
  const s = String(v || "").trim();
  if (!s) return null;
  if (s.length > 254 || !MOTIF_EMAIL.test(s)) return "Cette adresse e-mail n'est pas valide (exemple : nom@exemple.com). Corrigez-la, ou laissez la case vide.";
  return null;
}

// Messages des questions obligatoires, dans l'ordre du formulaire.
export const MESSAGES = {
  nom: "Indiquez votre nom et vos prénoms.",
  whatsapp: "Indiquez votre numéro WhatsApp.",
  commune: "Indiquez votre commune ou votre quartier.",
  etudes: "Choisissez votre niveau d'études.",
  experience: "Choisissez votre expérience en secrétariat ou administration.",
  bureautique: "Choisissez votre niveau sur Word et Excel.",
  disponibilite: "Choisissez votre disponibilité.",
  benevolat: "Répondez oui ou non à la question sur le bénévolat.",
  accord: "Cochez la case pour accepter d'être contacté(e) par WhatsApp.",
};
