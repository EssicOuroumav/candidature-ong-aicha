# Progrès

## 2026-12-12 : démarrage
- Décisions du propriétaire : page sur mesure sur GitHub Pages (dépôt `candidature-ong-aicha`), réponses dans son compte Gmail connecté (Sheets + Drive + e-mail), lot complet (6 tickets).
- Google Forms écarté : une question de téléversement, même facultative, impose une connexion Google pour ouvrir tout le formulaire.
- Le site de l'ONG (en reconstruction) n'est ni utilisé ni modifié.
- `.claude/verifier.sh` écrit par le propriétaire (le garde-fou réserve ce fichier au propriétaire).

## 2026-12-12 : lot candidature-ong-aicha (6 tickets)
- Page mobile (10 questions, CV facultatif sans compte Google), script Google (Sheets, Drive, e-mail), score et classement, guide, messages WhatsApp.
- Choix : l'adresse du script n'est jamais dans le dépôt ; la publication l'écrit dans `config.js` depuis la variable `ADRESSE_SCRIPT`.
- Piège trouvé : un `node --test` lancé depuis un test hérite de `NODE_TEST_CONTEXT` et sort toujours avec 0 ; on retire la variable.
- Piège trouvé : un test qui attend une promesse jamais résolue bloque sans fin ; délai par test (`--test-timeout`) et repli dans le test.
- Reste au propriétaire : installer le script (guide), activer Pages, créer la variable, essai ZZTEST.
