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
  var feuille = SpreadsheetApp.openById(props.getProperty('FEUILLE_ID')).getSheetByName('Candidatures');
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

  feuille.appendRow([new Date(), cellule(c.nom), "'" + c.whatsapp, cellule(c.commune), c.etudes, c.experience,
    c.bureautique, c.disponibilite, cellule(c.motivation), lienCv, c.benevolat, '', STATUTS[0]]);
  ligneAjoutee(feuille);

  try {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(),
      'Nouvelle candidature secrétaire – ' + c.nom,
      'Nouvelle candidature reçue.\n\nNom : ' + c.nom + '\nCommune : ' + c.commune + '\nÉtudes : ' + c.etudes +
      '\nExpérience : ' + c.experience + '\nWord et Excel : ' + c.bureautique + '\nDisponibilité : ' + c.disponibilite +
      '\nBénévolat : ' + c.benevolat + '\nCV : ' + (cv ? 'joint (dans le dossier Drive)' : 'à envoyer par WhatsApp') +
      '\n\nToutes les réponses : ' + SpreadsheetApp.openById(props.getProperty('FEUILLE_ID')).getUrl());
  } catch (err) {
    console.error("E-mail non envoyé : " + (err && err.name)); // la candidature reste enregistrée
  }
  return { ok: true, code: 'recu' };
}

// Point d'accroche pour le calcul du score (ticket suivant). Ne fait rien ici.
function ligneAjoutee(feuille) {}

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
