/**
 * Réception des candidatures ONG AICHA (secrétaire en stage, vivier de bénévoles).
 * À coller dans script.google.com, dans le compte Google du propriétaire (voir docs/INSTALLATION.md).
 *
 * - setup()  : à lancer UNE fois ; crée la feuille des réponses et le dossier Drive des CV (privés).
 * - doPost() : reçoit une candidature de la page, la contrôle, l'enregistre, dépose le CV, envoie un e-mail.
 *
 * Tous les contrôles de la page sont refaits ici : un visiteur peut envoyer n'importe quoi à cette adresse.
 */

var REGLES = {
  tailleMaxCv: 5 * 1024 * 1024,
  extensionsCv: ['.pdf', '.doc', '.docx', '.jpg', '.jpeg', '.png', '.heic', '.heif'],
  choix: {
    etudes: ['BEPC', 'BAC', 'BTS / Licence', 'Master et plus'],
    experience: ['Aucune', 'Moins de 6 mois', '6 à 12 mois', "Plus d'un an"],
    bureautique: ['Débutant', 'Intermédiaire', 'Avancé'],
    disponibilite: ['Temps plein', 'Mi-temps', 'Week-end'],
    benevolat: ['Oui', 'Non']
  },
  longueurs: { nom: 80, commune: 60, motivation: 200 },
  envoisParMinute: 30
};

var COLONNES = ['Date', 'Nom et prénoms', 'WhatsApp', 'Commune / quartier', "Niveau d'études", 'Expérience',
  'Word et Excel', 'Disponibilité', 'Pourquoi ce poste', 'CV', 'Bénévolat', 'Score', 'Statut'];
var STATUTS = ['À trier', 'Retenu secrétaire', 'Vivier bénévole', 'Écarté'];
var COL_WHATSAPP = 3;
// Même règle que lib/validation.mjs (MOTIF_EMAIL).
var MOTIF_EMAIL = /^[^\s@<>"',;:()\[\]\\]+@[^\s@<>"',;:()\[\]\\]+\.[A-Za-z]{2,}$/;

function setup() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('FEUILLE_ID')) {
    Logger.log('Déjà installé. Feuille : ' + SpreadsheetApp.openById(props.getProperty('FEUILLE_ID')).getUrl());
    return;
  }
  var classeur = SpreadsheetApp.create('Candidatures – Secrétaire – ONG AICHA');
  var feuille = classeur.getSheets()[0];
  feuille.setName('Candidatures');
  feuille.getRange(1, 1, 1, COLONNES.length).setValues([COLONNES]).setFontWeight('bold');
  feuille.setFrozenRows(1);
  var regle = SpreadsheetApp.newDataValidation().requireValueInList(STATUTS, true).setAllowInvalid(false).build();
  feuille.getRange(2, COLONNES.length, 1000, 1).setDataValidation(regle);
  installerScore(classeur);
  var dossier = DriveApp.createFolder('CV – Candidatures ONG AICHA');
  props.setProperty('FEUILLE_ID', classeur.getId());
  props.setProperty('DOSSIER_ID', dossier.getId());
  Logger.log('Feuille des réponses : ' + classeur.getUrl());
  Logger.log('Dossier des CV : ' + dossier.getUrl());
}

function doPost(e) {
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(20000)) return reponse({ ok: false, code: 'occupe' });
  try {
    var donnees;
    try {
      donnees = JSON.parse(e && e.postData ? e.postData.contents : '');
    } catch (err) {
      return reponse({ ok: false, code: 'invalide' });
    }
    return reponse(traiter(donnees));
  } catch (err) {
    console.error('Erreur de traitement : ' + (err && err.name));
    return reponse({ ok: false, code: 'erreur' });
  } finally {
    verrou.releaseLock();
  }
}

function reponse(objet) {
  return ContentService.createTextOutput(JSON.stringify(objet)).setMimeType(ContentService.MimeType.JSON);
}

function texte(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

// Une cellule qui commence par = + - @ serait lue comme une formule : on la neutralise.
function cellule(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function chiffres(v) {
  return String(v == null ? '' : v).replace(/\D/g, '');
}

// Les 10 derniers chiffres identifient un numéro avec ou sans indicatif (+225).
function cleNumero(v) {
  var c = chiffres(v);
  return c.slice(-10);
}

function traiter(d) {
  if (!d || typeof d !== 'object') return { ok: false, code: 'invalide' };
  // Champ piège rempli : réponse neutre, rien n'est écrit.
  if (texte(d.site_web, 200)) return { ok: true, code: 'recu' };

  var c = {
    nom: texte(d.nom, REGLES.longueurs.nom),
    whatsapp: texte(d.whatsapp, 20),
    commune: texte(d.commune, REGLES.longueurs.commune),
    motivation: texte(d.motivation, REGLES.longueurs.motivation + 1)
  };
  if (!c.nom || !c.commune) return { ok: false, code: 'invalide' };
  if (!/^\+?[\d\s.\-]+$/.test(c.whatsapp)) return { ok: false, code: 'invalide' };
  var nb = chiffres(c.whatsapp).length;
  if (nb < 8 || nb > 15) return { ok: false, code: 'invalide' };
  if (c.motivation.length > REGLES.longueurs.motivation) return { ok: false, code: 'invalide' };
  for (var q in REGLES.choix) {
    if (REGLES.choix[q].indexOf(d[q]) < 0) return { ok: false, code: 'invalide' };
    c[q] = d[q];
  }
  if (d.accord !== true) return { ok: false, code: 'invalide' };
  // E-mail facultatif : une adresse douteuse est ignorée (pas d'accusé), la candidature n'est jamais perdue pour autant.
  var email = texte(d.email, 254);
  c.email = email && MOTIF_EMAIL.test(email) ? email : '';

  var cv = null;
  if (d.cv) {
    cv = verifierCv(d.cv);
    if (!cv.ok) return { ok: false, code: cv.code };
  }

  // Plafond global compté seulement pour les candidatures valides : des envois invalides ne bloquent personne.
  var compte = CacheService.getScriptCache();
  var cleMinute = 'envois-' + Math.floor(Date.now() / 60000);
  var n = Number(compte.get(cleMinute) || 0);
  if (n >= REGLES.envoisParMinute) return { ok: false, code: 'occupe' };
  compte.put(cleMinute, String(n + 1), 120);

  var props = PropertiesService.getScriptProperties();
  var classeur = SpreadsheetApp.openById(props.getProperty('FEUILLE_ID'));
  var feuille = classeur.getSheetByName('Candidatures');
  var derniere = feuille.getLastRow();
  if (derniere > 1) {
    var numeros = feuille.getRange(2, COL_WHATSAPP, derniere - 1, 1).getValues();
    var cle = cleNumero(c.whatsapp);
    for (var i = 0; i < numeros.length; i++) {
      if (cleNumero(numeros[i][0]) === cle) return { ok: false, code: 'doublon' };
    }
  }

  var lienCv = 'À envoyer par WhatsApp';
  if (cv) {
    var dossier = DriveApp.getFolderById(props.getProperty('DOSSIER_ID'));
    var nomFichier = (c.nom.replace(/[^\wÀ-ÿ' -]/g, '').slice(0, 40) || 'candidat') + ' – CV' + cv.extension;
    var fichier = dossier.createFile(Utilities.newBlob(cv.octets, cv.type, nomFichier));
    lienCv = fichier.getUrl();
  }

  var ligne = feuille.getLastRow() + 1;
  feuille.appendRow([new Date(), cellule(c.nom), "'" + c.whatsapp, cellule(c.commune), c.etudes, c.experience,
    c.bureautique, c.disponibilite, cellule(c.motivation), lienCv, c.benevolat, formuleScore(ligne, classeur.getSpreadsheetLocale()), STATUTS[0]]);

  try {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
      'Nouvelle candidature secrétaire – ' + c.nom,
      'Nouvelle candidature reçue.\n\nNom : ' + c.nom + '\nCommune : ' + c.commune + '\nÉtudes : ' + c.etudes +
      '\nExpérience : ' + c.experience + '\nWord et Excel : ' + c.bureautique + '\nDisponibilité : ' + c.disponibilite +
      '\nBénévolat : ' + c.benevolat + '\nE-mail : ' + (c.email ? c.email + ' (accusé de réception envoyé)' : 'non fourni') + '\nScore : ' + scoreSelonBareme(c, !!cv, lireBareme()) + ' / ' + maxBareme(lireBareme()) + '\nCV : ' + (cv ? 'joint (dans le dossier Drive)' : 'à envoyer par WhatsApp') +
      '\n\nToutes les réponses : ' + SpreadsheetApp.openById(props.getProperty('FEUILLE_ID')).getUrl());
  } catch (err) {
    console.error("E-mail non envoyé : " + (err && err.name)); // la candidature reste enregistrée
  }

  if (c.email) {
    try {
      MailApp.sendEmail(c.email, ACCUSE.sujet, ACCUSE.corps, { name: 'ONG AICHA' });
    } catch (err) {
      console.error('Accusé de réception non envoyé : ' + (err && err.name)); // la candidature reste enregistrée
    }
  }
  return { ok: true, code: 'recu' };
}

// Accusé de réception au candidat. Texte fixe, sans aucune donnée saisie : l'adresse étant libre,
// personne ne peut se servir du formulaire pour faire envoyer son propre texte depuis le Gmail de l'ONG.
var ACCUSE = {
  sujet: 'Votre candidature à l\'ONG AICHA a bien été reçue',
  corps: 'Bonjour,\n\n' +
    'L\'ONG AICHA vous remercie de l\'intérêt que vous portez à notre organisation et vous confirme la bonne réception ' +
    'de votre candidature au poste de secrétaire bénévole (stage).\n\n' +
    'Votre dossier est en cours d\'étude. Si votre profil est retenu, nous vous recontacterons sur votre numéro WhatsApp ' +
    'pour la suite. Restez attentif(ve) à vos messages dans les prochains jours.\n\n' +
    'Cordialement,\n\nL\'équipe de l\'ONG AICHA\nSoutenir pour soulager\nSiège : Port-Bouët, Abidjan\n\n' +
    '---\nCeci est un message automatique d\'accusé de réception. Merci de ne pas y répondre.'
};


function verifierCv(f) {
  var nom = texte(f.nom, 120);
  var i = nom.lastIndexOf('.');
  var extension = i < 0 ? '' : nom.slice(i).toLowerCase();
  if (REGLES.extensionsCv.indexOf(extension) < 0) return { ok: false, code: 'cv-type' };
  if (typeof f.base64 !== 'string' || !f.base64) return { ok: false, code: 'cv-type' };
  // Taille contrôlée avant le décodage : 4 caractères base64 = 3 octets.
  if (f.base64.length > Math.ceil(REGLES.tailleMaxCv / 3) * 4 + 8) return { ok: false, code: 'cv-taille' };
  var octets;
  try {
    octets = Utilities.base64Decode(f.base64);
  } catch (err) {
    return { ok: false, code: 'cv-type' };
  }
  if (!octets.length) return { ok: false, code: 'cv-type' };
  if (octets.length > REGLES.tailleMaxCv) return { ok: false, code: 'cv-taille' };
  if (!contenuConforme(extension, octets)) return { ok: false, code: 'cv-type' };
  var types = { '.pdf': 'application/pdf', '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.heic': 'image/heic', '.heif': 'image/heif' };
  return { ok: true, octets: octets, type: types[extension], extension: extension };
}

// Le début du fichier doit correspondre à son extension (un programme renommé en .pdf est refusé).
function contenuConforme(extension, octets) {
  var o = [];
  for (var i = 0; i < 12 && i < octets.length; i++) o.push(octets[i] & 255);
  var debut = function (attendu, decalage) {
    for (var j = 0; j < attendu.length; j++) if (o[(decalage || 0) + j] !== attendu[j]) return false;
    return true;
  };
  switch (extension) {
    case '.pdf': return debut([0x25, 0x50, 0x44, 0x46]); // %PDF
    case '.png': return debut([0x89, 0x50, 0x4e, 0x47]);
    case '.jpg': case '.jpeg': return debut([0xff, 0xd8, 0xff]);
    case '.docx': return debut([0x50, 0x4b, 0x03, 0x04]); // archive ZIP
    case '.doc': return debut([0xd0, 0xcf, 0x11, 0xe0]); // ancien format Office
    case '.heic': case '.heif': return debut([0x66, 0x74, 0x79, 0x70], 4); // « ftyp »
    default: return false;
  }
}

// ---- Score de présélection (aide au tri : la décision reste humaine, colonne Statut) ----

// Barème par défaut, recopié dans l'onglet « Barème » à l'installation ; on le modifie ensuite dans la feuille.
var BAREME = [
  ["Niveau d'études", 'BEPC', 0], ["Niveau d'études", 'BAC', 1], ["Niveau d'études", 'BTS / Licence', 3], ["Niveau d'études", 'Master et plus', 2],
  ['Expérience', 'Aucune', 0], ['Expérience', 'Moins de 6 mois', 1], ['Expérience', '6 à 12 mois', 2], ['Expérience', "Plus d'un an", 3],
  ['Word et Excel', 'Débutant', 0], ['Word et Excel', 'Intermédiaire', 2], ['Word et Excel', 'Avancé', 3],
  ['Disponibilité', 'Temps plein', 3], ['Disponibilité', 'Mi-temps', 1], ['Disponibilité', 'Week-end', 0],
  ['CV', 'Joint', 1]
];
// Question du barème -> colonne de la feuille Candidatures (E à H).
var COLONNES_SCORE = [["Niveau d'études", 'E'], ['Expérience', 'F'], ['Word et Excel', 'G'], ['Disponibilité', 'H']];

// Google lit les formules écrites par le script dans la langue de la feuille : en français, les arguments
// sont séparés par « ; » et les colonnes d'un tableau {…} par « \ ». Les formules sont écrites ici à l'anglaise
// (virgules), puis adaptées à la langue de la feuille par localiser().
var LANGUES_VIRGULE_DECIMALE = /^(fr|de|es|it|pt|nl|ru|pl|tr|sv|da|nb|nn|no|fi|cs|sk|hu|ro|el|uk|id|vi|bg|hr|sl|sr|lt|lv|et|ca|az|kk)(_|$)/;
function separateurPointVirgule(locale) {
  var l = String(locale || '');
  if (/_CH$/.test(l)) return false; // Suisse : décimales avec un point
  return LANGUES_VIRGULE_DECIMALE.test(l);
}
function localiser(formule, locale) {
  if (!separateurPointVirgule(locale)) return formule;
  var out = '', guillemets = false, accolades = 0;
  for (var i = 0; i < formule.length; i++) {
    var ch = formule.charAt(i);
    if (ch === '"') guillemets = !guillemets;
    else if (!guillemets && ch === '{') accolades++;
    else if (!guillemets && ch === '}') accolades--;
    else if (!guillemets && ch === ',') ch = accolades > 0 ? '\\' : ';';
    out += ch;
  }
  return out;
}

// Formule du score d'une ligne : lit l'onglet Barème, donc un changement de barème recalcule tout.
function formuleScore(n, locale) {
  var parts = COLONNES_SCORE.map(function (q) {
    return 'SUMIFS(\'Barème\'!$C:$C,\'Barème\'!$A:$A,"' + q[0].replace(/"/g, '""') + '",\'Barème\'!$B:$B,' + q[1] + n + ')';
  });
  parts.push('IF(LEFT(J' + n + ',4)="http",SUMIFS(\'Barème\'!$C:$C,\'Barème\'!$A:$A,"CV",\'Barème\'!$B:$B,"Joint"),0)');
  return localiser('=' + parts.join('+'), locale);
}

// Même calcul en JavaScript (pour l'e-mail de notification et les tests).
function scoreSelonBareme(c, cvJoint, bareme) {
  var b = bareme || BAREME;
  var points = function (q, r) {
    for (var i = 0; i < b.length; i++) if (b[i][0] === q && b[i][1] === r) return Number(b[i][2]) || 0;
    return 0;
  };
  return points("Niveau d'études", c.etudes) + points('Expérience', c.experience) + points('Word et Excel', c.bureautique) +
    points('Disponibilité', c.disponibilite) + (cvJoint ? points('CV', 'Joint') : 0);
}

function installerScore(classeur) {
  var bar = classeur.insertSheet('Barème');
  bar.getRange(1, 1, 1, 3).setValues([['Question', 'Réponse', 'Points']]).setFontWeight('bold');
  bar.getRange(2, 1, BAREME.length, 3).setValues(BAREME);
  var cl = classeur.insertSheet('Classement');
  cl.getRange(1, 1, 1, 6).setValues([['Rang', 'Nom et prénoms', 'WhatsApp', 'Score', 'Statut', 'Date']]).setFontWeight('bold');
  ecrireClassement(cl, classeur.getSpreadsheetLocale());
}

function ecrireClassement(cl, locale) {
  // Rang : deux scores égaux ont le même rang, marqué « ex æquo ».
  for (var i = 2; i <= 16; i++) {
    cl.getRange(i, 1).setFormula(localiser('=IF(D' + i + '="","",(COUNTIF($D$2:$D$16,">"&D' + i + ')+1)&IF(COUNTIF($D$2:$D$16,D' + i + ')>1," (ex æquo)",""))', locale));
  }
  // 15 meilleurs profils : score décroissant, puis arrivée la plus ancienne d'abord.
  // Ordre : 0 = décroissant, 1 = croissant (des nombres plutôt que FALSE / TRUE, dont le nom change selon la langue).
  cl.getRange(2, 2).setFormula(localiser('=IFERROR(ARRAY_CONSTRAIN(SORT(FILTER({Candidatures!B2:B,Candidatures!C2:C,Candidatures!L2:L,Candidatures!M2:M,Candidatures!A2:A},Candidatures!B2:B<>""),3,0,5,1),15,5),"Aucune candidature pour le moment")', locale));
}

// À lancer UNE fois à la main (menu Exécuter) pour réparer une feuille déjà créée : réécrit le score de chaque
// candidature et les formules du Classement dans la langue de la feuille. Ne touche à aucune réponse ni aucun statut.
function reparerScores() {
  var verrou = LockService.getScriptLock();
  if (!verrou.tryLock(30000)) throw new Error('Script occupé, réessayez dans une minute.');
  try {
    var classeur = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('FEUILLE_ID'));
    var locale = classeur.getSpreadsheetLocale();
    var feuille = classeur.getSheetByName('Candidatures');
    var derniere = feuille.getLastRow();
    for (var n = 2; n <= derniere; n++) feuille.getRange(n, COLONNES.indexOf('Score') + 1).setFormula(formuleScore(n, locale));
    ecrireClassement(classeur.getSheetByName('Classement'), locale);
    Logger.log('Scores réparés : ' + Math.max(0, derniere - 1) + ' ligne(s), langue de la feuille ' + locale + '.');
  } finally {
    verrou.releaseLock();
  }
}

// Barème actuel de l'onglet (modifié par l'association), sinon barème par défaut.
function lireBareme() {
  var id = PropertiesService.getScriptProperties().getProperty('FEUILLE_ID');
  var bar = id && SpreadsheetApp.openById(id).getSheetByName('Barème');
  if (!bar || bar.getLastRow() < 2) return BAREME;
  return bar.getRange(2, 1, bar.getLastRow() - 1, 3).getValues();
}

// Total possible : meilleure réponse de chaque question.
function maxBareme(b) {
  var max = {};
  for (var i = 0; i < b.length; i++) max[b[i][0]] = Math.max(max[b[i][0]] || 0, Number(b[i][2]) || 0);
  var t = 0;
  for (var q in max) t += max[q];
  return t;
}
