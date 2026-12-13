// Faux services Google (Sheets, Drive, Gmail, verrou, cache) pour tester apps-script/Code.gs dans node.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { RACINE } from "./navigateur.mjs";

export function environnement() {
  const etat = { lignes: [], fichiers: [], mails: [], journal: [], verrou: [], props: {}, cache: {}, validations: [] };
  const plage = (feuille, ligne, col, nl = 1, nc = 1) => ({
    setValues(v) {
      v.forEach((r, i) => r.forEach((x, j) => ((feuille.cellules[ligne - 1 + i] ||= [])[col - 1 + j] = x)));
      return this;
    },
    getValues() {
      const out = [];
      for (let i = 0; i < nl; i++) {
        const r = [];
        for (let j = 0; j < nc; j++) r.push(feuille.cellules[ligne - 1 + i]?.[col - 1 + j] ?? "");
        out.push(r);
      }
      return out;
    },
    setFontWeight() { return this; },
    setDataValidation(v) { etat.validations.push({ ligne, col, nl, nc, v }); return this; },
    setFormula(f) { (feuille.cellules[ligne - 1] ||= [])[col - 1] = f; return this; },
    getFormula() { return feuille.cellules[ligne - 1]?.[col - 1] ?? ""; },
  });
  const feuille = {
    nom: "Feuille 1",
    cellules: [],
    setName(n) { this.nom = n; },
    getName() { return this.nom; },
    getRange(l, c, nl, nc) { return plage(this, l, c, nl, nc); },
    setFrozenRows() {},
    getLastRow() { return this.cellules.length; },
    appendRow(r) {
      etat.verrou.push("ecriture");
      this.cellules.push([...r]);
      etat.lignes.push([...r]);
    },
  };
  const autres = {};
  const classeur = {
    getId: () => "feuille-1",
    getSpreadsheetLocale: () => etat.locale || "en_US",
    getUrl: () => "https://docs.google.com/spreadsheets/d/feuille-1",
    getSheets: () => [feuille],
    getSheetByName: (n) => (n === feuille.nom ? feuille : autres[n] || null),
    insertSheet(n) {
      const f = { ...feuille, nom: n, cellules: [], getName() { return n; } };
      f.getRange = (l, c, nl, nc) => plage(f, l, c, nl, nc);
      autres[n] = f;
      return f;
    },
  };
  const ctx = {
    console: { error: (m) => etat.journal.push(String(m)), log() {} },
    Date, JSON, Math, String, Number, Object, Array, RegExp,
    Logger: { log: (m) => etat.journal.push(String(m)) },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => etat.props[k] ?? null, setProperty: (k, v) => (etat.props[k] = v) }),
    },
    SpreadsheetApp: {
      create: () => classeur,
      openById: (id) => {
        if (id !== "feuille-1") throw new Error("introuvable");
        return classeur;
      },
      newDataValidation: () => ({ requireValueInList(l) { this.l = l; return this; }, setAllowInvalid() { return this; }, build() { return { liste: this.l }; } }),
    },
    DriveApp: {
      createFolder: () => ({ getId: () => "dossier-1", getUrl: () => "https://drive.google.com/drive/folders/dossier-1" }),
      getFolderById: (id) => {
        if (id !== "dossier-1") throw new Error("introuvable");
        return {
          createFile(blob) {
            etat.fichiers.push(blob);
            return { getUrl: () => "https://drive.google.com/file/d/f" + etat.fichiers.length };
          },
        };
      },
    },
    Utilities: {
      base64Decode: (s) => {
        if (!/^[A-Za-z0-9+/=]*$/.test(s)) throw new Error("base64 invalide");
        return [...Buffer.from(s, "base64")].map((x) => (x > 127 ? x - 256 : x));
      },
      newBlob: (octets, type, nom) => ({ octets, type, nom }),
    },
    MailApp: {
      sendEmail: (a, sujet, corps) => {
        if (etat.mailEnPanne) throw new Error("quota");
        if (etat.accuseEnPanne && a !== "proprietaire@exemple.test") throw new Error("quota");
        etat.mails.push({ a, sujet, corps });
      },
    },
    Session: { getEffectiveUser: () => ({ getEmail: () => "proprietaire@exemple.test" }) },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => (etat.verrou.push("pris"), !etat.verrouOccupe),
        releaseLock: () => etat.verrou.push("rendu"),
      }),
    },
    CacheService: { getScriptCache: () => ({ get: (k) => etat.cache[k] ?? null, put: (k, v) => (etat.cache[k] = v) }) },
    ContentService: {
      MimeType: { JSON: "application/json" },
      createTextOutput: (t) => ({ texte: t, setMimeType() { return this; } }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(RACINE + "apps-script/Code.gs", "utf8"), ctx, { filename: "Code.gs" });
  const post = (objet) => JSON.parse(ctx.doPost({ postData: { contents: typeof objet === "string" ? objet : JSON.stringify(objet) } }).texte);
  return { ctx, etat, feuille, classeur, post };
}

const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(1000, 32)]);
export const pdf = (taille = PDF.length) => Buffer.concat([PDF, Buffer.alloc(Math.max(0, taille - PDF.length), 32)]).toString("base64");

export const candidature = (plus = {}) => ({
  nom: "Awa Koné",
  whatsapp: "07 00 00 00 00",
  commune: "Yopougon",
  etudes: "BTS / Licence",
  experience: "Moins de 6 mois",
  bureautique: "Intermédiaire",
  disponibilite: "Temps plein",
  motivation: "J'aime organiser.",
  benevolat: "Oui",
  accord: true,
  site_web: "",
  ...plus,
});
