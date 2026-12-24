/* WARNING — RÈGLES DE STOCKAGE PROPRES À L’ÉTAT SOCIÉTÉS
 * CE MODULE APPLIQUE SA PROPRE VALIDATION ET SA LIMITE DE TAILLE.
 * LE RÉSUMÉ DERNIER-RUN UTILISE UNE LECTURE JSON DIRECTE.
 */

import { randomUUID } from "node:crypto";
import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { actualiserDernierRun } from "./dernier-run.ts";
import { setTimeout as pause } from "node:timers/promises";
import { bilanSocietesHtml } from "./bilan-societes.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { urlSocieteCanonique } from "./parcours-societes.ts";
import { urlProfilCanonique } from "./contrat.ts";

const ETAT = "etat-societes.json";
const TAILLE_MAX = 2_000_000;

function objet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

function valide(valeur: unknown): valeur is EtatSocietes {
  if (!objet(valeur) || !Array.isArray(valeur.societes)) return false;
  if (valeur.blocage !== undefined && !["auth_required", "access_restricted", "rate_limited"].includes(String(valeur.blocage))) return false;
  if (valeur.relance !== undefined && (!objet(valeur.relance) || !Number.isSafeInteger(valeur.relance.tentatives)
    || Number(valeur.relance.tentatives) < 1 || Number(valeur.relance.tentatives) > 6
    || typeof valeur.relance.prochaine !== "string" || !Number.isFinite(Date.parse(valeur.relance.prochaine))
    || new Date(valeur.relance.prochaine).toISOString() !== valeur.relance.prochaine)) return false;
  return valeur.societes.every((s: unknown) => {
    if (!objet(s) || typeof s.cle !== "string" || typeof s.urlSource !== "string"
      || urlSocieteCanonique(s.urlSource) !== s.urlSource
      || !(s.urlFinale === null || (typeof s.urlFinale === "string" && urlSocieteCanonique(s.urlFinale) === s.urlFinale))
      || !["a_traiter", "lue", "indisponible"].includes(String(s.statut)) || !Array.isArray(s.contacts)) return false;
    if (s.aliases !== undefined && (!Array.isArray(s.aliases)
      || !s.aliases.every((url: unknown) => typeof url === "string" && urlSocieteCanonique(url) === url))) return false;
    if (s.aReenrichir !== undefined && (s.aReenrichir !== true || s.statut !== "lue")) return false;
    if (s.statut === "lue" ? !objet(s.profil) || typeof s.profil.nom !== "string" : s.profil !== null) return false;
    if (objet(s.profil)) {
      const champs = ["slogan", "secteur", "description", "site", "taille", "membres", "siege", "type", "fondation", "specialites", "abonnes"];
      if (!champs.every((cle) => s.profil && objet(s.profil) && (s.profil[cle] === null || typeof s.profil[cle] === "string"))
        || !Array.isArray(s.profil.lieux) || !s.profil.lieux.every((lieu: unknown) => typeof lieu === "string")) return false;
    }
    return s.contacts.every((c: unknown) => objet(c) && typeof c.urlProfil === "string"
      && urlProfilCanonique(c.urlProfil) === c.urlProfil && Number.isSafeInteger(c.rang) && Number.isSafeInteger(c.numeroPage));
  });
}

async function ecrireAtomique(dossier: string, nom: string, texte: string, verifierVerrou?: () => void): Promise<void> {
  const temporaire = join(dossier, `.${nom}-${randomUUID()}.tmp`);
  try {
    await writeFile(temporaire, texte, { encoding: "utf8", flag: "wx", mode: 0o600 });
    for (let tentative = 0; ; tentative++) {
      try {
        verifierVerrou?.();
        await rename(temporaire, join(dossier, nom));
        break;
      } catch (erreur) {
        const code = (erreur as NodeJS.ErrnoException | undefined)?.code;
        if (process.platform !== "win32" || tentative >= 4 || !["EACCES", "EBUSY", "EPERM"].includes(code ?? "")) throw erreur;
        await pause(40 * 2 ** tentative);
      }
    }
  } finally {
    await rm(temporaire, { force: true });
  }
}

/* WARNING — LECTURE VALIDÉE DE L’ÉTAT SOCIÉTÉS
 * CE LECTEUR CONTRÔLE LE FICHIER ET VALIDE LES DONNÉES AVEC LE CONTRAT SOCIÉTÉS.
 * SEULE L’ABSENCE DU FICHIER EST CONVERTIE EN RÉSULTAT NUL.
 */
export async function lireEtatSocietes(dossier: string): Promise<EtatSocietes | null> {
  const chemin = join(dossier, ETAT);
  try {
    const infos = await lstat(chemin);
    if (!infos.isFile() || infos.isSymbolicLink() || infos.size > TAILLE_MAX) throw new Error("État sociétés invalide.");
    const valeur: unknown = JSON.parse(await readFile(chemin, "utf8"));
    if (!valide(valeur)) throw new Error("État sociétés invalide.");
    return valeur;
  } catch (erreur) {
    if (erreur instanceof Error && "code" in erreur && erreur.code === "ENOENT") return null;
    throw erreur;
  }
}

/* WARNING — ÉCRITURE DE L’ÉTAT SOCIÉTÉS
 * LA STRUCTURE EST VALIDÉE AVANT ÉCRITURE. LE FICHIER TEMPORAIRE EST RENOMMÉ
 * SANS LA SYNCHRONISATION DE FICHIER UTILISÉE POUR L’ÉTAT CONTACTS.
 */
export async function sauverEtatSocietes(dossier: string, etat: EtatSocietes, verifierVerrou?: () => void): Promise<void> {
  if (!valide(etat)) throw new Error("État sociétés invalide.");
  const texte = JSON.stringify(etat, null, 2) + "\n";
  if (Buffer.byteLength(texte, "utf8") > TAILLE_MAX) throw new Error("État sociétés trop volumineux.");
  await ecrireAtomique(dossier, ETAT, texte, verifierVerrou);
  await ecrireAtomique(dossier, "bilan-societes.html", bilanSocietesHtml(etat), verifierVerrou);
  await actualiserDernierRun(dirname(dossier)).catch(() => console.error("Mise à jour du dernier run indisponible."));
}
