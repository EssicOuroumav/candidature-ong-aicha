# Installer le formulaire (environ 10 minutes, sans terminal)

Le formulaire est une page publiée par GitHub. Les candidatures arrivent dans **votre** compte Google :
une feuille Google Sheets pour les réponses, un dossier Google Drive pour les CV, et un e-mail Gmail à chaque candidature.

## Étape 1 : installer le script dans votre compte Google (5 minutes)

1. Ouvrez **script.google.com** avec votre compte Gmail, puis cliquez sur **Nouveau projet**.
2. Renommez le projet (en haut à gauche) : `Candidatures ONG AICHA`.
3. Effacez le texte présent dans `Code.gs`, puis collez **tout** le contenu du fichier `Code.gs` : sur github.com, ouvrez le dépôt **candidature-ong-aicha**, dossier **apps-script**, fichier **Code.gs**, puis le bouton **Copy raw file** (deux carrés superposés, en haut à droite du fichier). Cliquez sur l'icône de disquette pour enregistrer.
4. Dans la liste en haut, choisissez la fonction **setup**, puis cliquez sur **Exécuter**.
   Google demande une autorisation : choisissez votre compte, cliquez sur **Paramètres avancés**, puis **Accéder à Candidatures ONG AICHA**, puis **Autoriser**.
   C'est normal : le script est le vôtre, il crée la feuille et le dossier dans votre Drive et vous envoie les e-mails.
5. En bas, le **Journal d'exécution** affiche le lien de la feuille des réponses et celui du dossier des CV. Ouvrez-les : ils sont privés, rien n'est partagé.

## Étape 2 : publier le script comme « application Web »

1. En haut à droite : **Déployer**, puis **Nouveau déploiement**.
2. Roue dentée à côté de « Sélectionner le type » : choisissez **Application Web**.
3. Réglez :
   - **Exécuter en tant que** : *Moi*
   - **Qui a accès** : *Tout le monde* (c'est ce qui permet aux candidats de postuler sans compte Google ; ils ne voient ni la feuille ni le dossier).
4. Cliquez sur **Déployer**, puis copiez l'**URL de l'application Web** (elle se termine par `/exec`).

## Étape 3 : donner cette adresse à GitHub (2 minutes)

1. Sur github.com, ouvrez le dépôt **candidature-ong-aicha**.
2. **Settings**, puis **Pages** : dans *Source*, choisissez **GitHub Actions** (une seule fois).
3. **Settings**, puis **Secrets and variables**, puis **Actions**, onglet **Variables**, bouton **New repository variable** :
   - *Name* : `ADRESSE_SCRIPT`
   - *Value* : l'URL copiée à l'étape 2
4. Onglet **Actions**, puis **Publication GitHub Pages**, puis **Run workflow**. Attendez la coche verte (environ 1 minute).

Adresse du formulaire : **https://essicouroumav.github.io/candidature-ong-aicha/**

## Étape 4 : essai avant la publicité

1. Ouvrez l'adresse du formulaire sur votre téléphone, en navigation privée.
2. Envoyez une candidature d'essai avec le nom **ZZTEST** et un faux numéro (exemple : `01 00 00 00 01`), avec un petit PDF.
3. Vérifiez : l'écran « Candidature reçue » s'affiche ; une ligne apparaît dans la feuille avec un score ; le PDF est dans le dossier Drive ; vous recevez un e-mail.
4. Renvoyez la même candidature : l'écran « Candidature déjà reçue » s'affiche.
5. Supprimez ensuite la ligne ZZTEST de la feuille et le PDF du dossier.

## Ensuite

- **Lien pour la publicité Facebook** : `https://essicouroumav.github.io/candidature-ong-aicha/?src=fb`
- **Trier** : onglet **Classement** (les 15 meilleurs scores), puis colonne **Statut** de l'onglet Candidatures : *Retenu secrétaire*, *Vivier bénévole* ou *Écarté*.
- **Changer le barème** : onglet **Barème**, colonne *Points*. Tous les scores se recalculent.
- **Fermeture automatique** : la date est dans `lib/cloture.mjs` (15 décembre 2026 à 15 h, heure d'Abidjan). À partir de cette heure, la page affiche « Candidatures closes » et n'envoie plus rien ; la feuille et les CV restent dans votre Drive. Pour rouvrir, changer la date (ou la vider) et publier.
- **Fermer les candidatures à la main** : dans script.google.com, **Déployer**, **Gérer les déploiements**, puis archivez le déploiement. La page affiche alors une erreur d'envoi ; supprimez aussi la variable `ADRESSE_SCRIPT` et relancez la publication pour afficher « Formulaire en préparation ».
- **Modifier le script** : après un changement de `Code.gs`, faites **Déployer**, **Gérer les déploiements**, crayon, *Version : Nouvelle version*. L'adresse ne change pas.

## Mise à jour : e-mail facultatif et accusé de réception automatique

Faites cette étape **avant** d'accepter la mise à jour du formulaire sur GitHub. Sinon, les candidats qui donnent leur e-mail verraient « un e-mail de confirmation vous a été envoyé » sans le recevoir. Le lien de la publicité ne change pas.

1. Ouvrez votre projet sur **script.google.com**.
2. Remplacez tout le contenu de `Code.gs` par la nouvelle version (fichier `apps-script/Code.gs` du dépôt), puis enregistrez (icône disquette).
3. **Déployer**, **Gérer les déploiements**, crayon sur le déploiement existant, *Version : Nouvelle version*, puis **Déployer**. Ne créez surtout pas un « Nouveau déploiement » : l'adresse changerait et le formulaire ne recevrait plus rien.
4. Si Google redemande l'autorisation, acceptez avec votre compte, comme la première fois.
5. Essai : envoyez une candidature **ZZTEST** avec un faux numéro et **votre propre adresse e-mail**. Vous devez recevoir l'alerte (avec la ligne « E-mail : … ») et l'accusé de réception « Votre candidature à l'ONG AICHA a bien été reçue ». Supprimez ensuite la ligne ZZTEST de la feuille.

## Réparation : score et Classement en erreur (feuille en français)

Les premières versions du script écrivaient les formules avec des virgules. Une feuille réglée en français attend des points-virgules : la colonne **Score** et l'onglet **Classement** affichaient une erreur. Les scores des e-mails d'alerte, eux, étaient justes. Le script adapte maintenant les formules à la langue de la feuille. Ne changez pas la langue de la feuille.

1. Dans **script.google.com**, remplacez tout le contenu de `Code.gs` par la nouvelle version, puis enregistrez.
2. En haut, choisissez la fonction **reparerScores** dans la liste à côté de **Exécuter**, puis cliquez sur **Exécuter** (une seule fois). Le journal affiche « Scores réparés : … ligne(s) ».
3. **Déployer**, **Gérer les déploiements**, crayon, *Version : Nouvelle version*, puis **Déployer** (même adresse, ne créez pas de nouveau déploiement).
4. Ouvrez la feuille : chaque ligne a un score, et l'onglet Classement affiche le rang et la liste.
