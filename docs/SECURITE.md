# Sécurité et données personnelles

## Actifs à protéger
- Données des candidats : nom, numéro WhatsApp, e-mail (facultatif), commune, niveau d'études, CV (données personnelles).
- Feuille Google et dossier Drive du propriétaire (privés, jamais partagés).

## Frontières et routes publiques
| Route | Qui l'appelle | Protection | Preuve |
|---|---|---|---|
| Page `https://essicouroumav.github.io/candidature-ong-aicha/` (statique) | tout le monde | aucune donnée dedans, aucun traceur, aucune requête vers un autre site | `tests/socle.test.mjs` |
| `doPost` du script Google (application Web, « Tout le monde ») | la page, ou n'importe qui connaissant l'adresse | contrôles refaits côté serveur (champs, choix, numéro, 200 caractères, accord) ; CV : extension + premiers octets + 5 Mo, taille vérifiée avant décodage ; champ piège ; doublon par numéro WhatsApp (10 derniers chiffres) ; verrou du script autour de lecture + écriture ; plafond de 30 candidatures valides par minute ; texte commençant par = + - @ neutralisé (pas de formule injectée) ; e-mail facultatif : adresse douteuse ignorée, accusé de réception au **texte fixe** sans aucune donnée saisie (personne ne peut faire envoyer son propre texte depuis le Gmail de l'ONG), envoyé seulement pour une candidature valide et nouvelle ; adresse non écrite dans la feuille, seulement dans l'alerte au propriétaire | `tests/apps-script.test.mjs` |
| Variable `ADRESSE_SCRIPT` (publication) | administrateur du dépôt | contrôlée par motif strict `https://script.google.com/macros/s/[A-Za-z0-9_-]+/exec` avant d'être écrite dans `config.js` | `tests/envoi.test.mjs` |

## Données personnelles (loi ivoirienne n° 2013-450)
- Finalité : ce recrutement et le vivier de bénévoles, rien d'autre (mention sur la page, case d'accord obligatoire).
- Conservation : suppression 6 mois après la fin du recrutement (à faire par le propriétaire : supprimer la feuille et le dossier).
- Accès : le compte Google du propriétaire, qui peut partager la feuille avec l'équipe chargée du recrutement (et elle seule) ; rien n'est partagé par le script (aucun appel de partage, `tests/apps-script.test.mjs`).
- Journal du script : seulement le nom de l'erreur, jamais une donnée de candidat (`tests/apps-script.test.mjs`, e-mail en panne).
- Le dépôt ne contient aucun secret ni numéro réel (`tests/secrets.test.mjs`).

## À vérifier (non prouvé ici)
- Formules du score et du classement : écrites dans la langue de la feuille (« ; » en français), prouvé dans `tests/score.test.mjs` ; à confirmer dans la vraie feuille après `reparerScores`.
- Comportement réel dans Google (e-mail, dossier) : essai ZZTEST du guide `docs/INSTALLATION.md`.
- Plafonds Google d'un compte Gmail gratuit : environ 100 destinataires d'e-mails par jour. Chaque candidature avec e-mail en consomme 2 (alerte + accusé), soit environ 50 candidatures par jour avant que les e-mails s'arrêtent ; les candidatures restent enregistrées dans la feuille. Une personne malveillante pourrait épuiser ce quota avec de fausses candidatures (limité par le plafond de 30 par minute et le contrôle des doublons) : à surveiller.
- Texte de la mention de confidentialité : à faire relire par un juriste.
