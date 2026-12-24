import { join } from "node:path";
import { urlProfilCanonique } from "./contrat.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { fichierAtomique, lireJsonBorne, texteJson } from "./fichiers-locaux.ts";
import { urlSocieteCanonique } from "./url-societe.ts";

const ETAT = "etat-societes.json";
const TAILLE_MAX = 2_000_000;
const ETAT_INVALIDE = "État sociétés invalide.";

function objet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

function valide(valeur: unknown): valeur is EtatSocietes {
  if (!objet(valeur) || !Array.isArray(valeur.societes)) return false;
  if (valeur.blocage !== undefined && !["auth_required", "access_restricted", "rate_limited"].some((code) => code === valeur.blocage)) return false;
  if (valeur.relance !== undefined && (!objet(valeur.relance) || !Number.isSafeInteger(valeur.relance.tentatives)
    || Number(valeur.relance.tentatives) < 1 || Number(valeur.relance.tentatives) > 6
    || typeof valeur.relance.prochaine !== "string" || !Number.isFinite(Date.parse(valeur.relance.prochaine))
    || new Date(valeur.relance.prochaine).toISOString() !== valeur.relance.prochaine)) return false;
  return valeur.societes.every((s: unknown) => {
    if (!objet(s) || typeof s.cle !== "string" || typeof s.urlSource !== "string"
      || urlSocieteCanonique(s.urlSource) !== s.urlSource
      || !(s.urlFinale === null || (typeof s.urlFinale === "string" && urlSocieteCanonique(s.urlFinale) === s.urlFinale))
      || !["a_traiter", "lue", "indisponible"].some((statut) => statut === s.statut) || !Array.isArray(s.contacts)) return false;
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

export async function lireEtatSocietes(dossier: string): Promise<EtatSocietes | null> {
  const document = await lireJsonBorne(join(dossier, ETAT), TAILLE_MAX, ETAT_INVALIDE, ETAT_INVALIDE);
  if (!document) return null;
  if (!valide(document.valeur)) throw new Error(ETAT_INVALIDE);
  return document.valeur;
}

export async function ecrireEtatSocietes(dossier: string, etat: EtatSocietes, verifierVerrou?: () => void): Promise<void> {
  const texte = texteJson(etat);
  if (Buffer.byteLength(texte, "utf8") > TAILLE_MAX) throw new Error("État sociétés trop volumineux.");
  if (!valide(JSON.parse(texte))) throw new Error(ETAT_INVALIDE);
  await fichierAtomique(dossier, ETAT, texte, verifierVerrou);
}
