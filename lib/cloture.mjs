// Fermeture automatique des candidatures (heure d'Abidjan = heure UTC, « Z »).
// Pour rouvrir : mettre une date plus tard, ou "" (formulaire toujours ouvert).
export const CLOTURE = "2026-12-15T15:00:00Z";

export function estFerme(maintenant = Date.now(), cloture = CLOTURE) {
  if (!cloture) return false;
  const fin = Date.parse(cloture);
  return Number.isFinite(fin) && maintenant >= fin;
}

export const MESSAGE_FERME = {
  titre: "Candidatures closes",
  texte: "Les candidatures pour le poste de secrétaire bénévole (stage) sont closes. Merci de votre intérêt. " +
    "Suivez la page Facebook de l'ONG AICHA pour nos prochaines offres.",
};
