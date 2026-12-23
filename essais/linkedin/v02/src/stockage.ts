import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import verrou from "proper-lockfile";
import { MAX_TENTATIVES_FICHE, REQUETE, urlProfilCanonique } from "./contrat.ts";
import type { Etat } from "./contrat.ts";

function objet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

function entier(valeur: unknown, minimum = 0): valeur is number {
  return typeof valeur === "number" && Number.isSafeInteger(valeur) && valeur >= minimum;
}

function profilValide(valeur: unknown): boolean {
  return objet(valeur) && typeof valeur.nom === "string" && valeur.nom.length > 0
    && ["intitule", "employeurActuel", "localisation"].every((cle) => {
      const champ = valeur[cle];
      return champ === null || typeof champ === "string";
    });
}

function etatValide(valeur: unknown): valeur is Etat {
  if (
    !objet(valeur) || valeur.schema !== 1 || !objet(valeur.requete)
    || valeur.requete.url !== REQUETE.url || valeur.requete.motCle !== REQUETE.motCle
    || valeur.requete.numeroPage !== REQUETE.numeroPage
    || valeur.requete.maximumFiches !== REQUETE.maximumFiches
    || typeof valeur.identifiant !== "string"
    || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(valeur.identifiant)
    || typeof valeur.creeLe !== "string" || typeof valeur.actualiseLe !== "string"
    || !entier(valeur.tentatives) || !entier(valeur.dureeMs)
    || !["en_cours", "termine", "partiel", "bloque", "echec"].some((s) => s === valeur.statut)
    || !Array.isArray(valeur.fiches) || valeur.fiches.length > REQUETE.maximumFiches
    || !Array.isArray(valeur.incidents)
  ) return false;
  if (!valeur.incidents.every((incident: unknown) =>
    objet(incident) && ["auth_required", "access_restricted", "unavailable", "navigation_error",
      "temporarily_unavailable", "attempts_exhausted", "selector_mismatch", "redirect_unexpected",
      "interrupted", "incomplete", "execution_error"].some((code) => code === incident.code)
    && ["navigateur", "recherche", "profil"].some((etape) => etape === incident.etape)
    && typeof incident.date === "string" && (incident.rang === null || entier(incident.rang, 1))
  )) return false;
  if (valeur.recherche === null) {
    return valeur.fiches.length === 0 && valeur.statut !== "termine";
  }
  if (
    !objet(valeur.recherche) || !Array.isArray(valeur.recherche.cibles)
    || valeur.recherche.cibles.length !== valeur.fiches.length
    || !entier(valeur.recherche.liensDistincts) || valeur.recherche.liensDistincts < valeur.fiches.length
    || !entier(valeur.recherche.doublonsCartes)
    || typeof valeur.recherche.aucunResultatAffiche !== "boolean"
    || !(valeur.recherche.pageSuivanteProposee === null
      || typeof valeur.recherche.pageSuivanteProposee === "boolean")
  ) return false;
  const cibles = valeur.recherche.cibles;
  const liens = new Set<string>();
  let dernierRang = 0;
  for (const [index, cible] of cibles.entries()) {
    const fiche: unknown = valeur.fiches[index];
    if (
      !objet(cible) || typeof cible.urlProfil !== "string"
      || urlProfilCanonique(cible.urlProfil) !== cible.urlProfil
      || liens.has(cible.urlProfil) || !entier(cible.rang, dernierRang + 1)
      || !objet(fiche) || !objet(fiche.cible) || fiche.cible.urlProfil !== cible.urlProfil
      || fiche.cible.rang !== cible.rang
      || (fiche.tentatives !== undefined
        && (!entier(fiche.tentatives, 1) || fiche.tentatives > MAX_TENTATIVES_FICHE))
    ) return false;
    liens.add(cible.urlProfil);
    dernierRang = cible.rang;
    if (fiche.statut === "lue" && profilValide(fiche.profil)) continue;
    if (fiche.statut === "indisponible" && (fiche.code === "unavailable"
      || (fiche.tentatives === MAX_TENTATIVES_FICHE
        && (fiche.code === "temporarily_unavailable" || fiche.code === "attempts_exhausted")))) continue;
    if (fiche.statut !== "a_traiter") return false;
  }
  return valeur.statut !== "termine"
    || (cibles.length === REQUETE.maximumFiches && valeur.fiches.every((fiche) => fiche.statut === "lue"));
}

function absente(erreur: unknown): boolean {
  return erreur instanceof Error && "code" in erreur && erreur.code === "ENOENT";
}

export async function dossierLocal(chemin: string, creer = false): Promise<void> {
  if (creer) {
    await mkdir(chemin, { recursive: true });
  }
  const infos = await lstat(chemin);
  if (!infos.isDirectory() || infos.isSymbolicLink()) {
    throw new Error("Un dossier local ordinaire est requis.");
  }
}

export async function verrouiller(dossier: string, compromis: (erreur: Error) => void) {
  try {
    return await verrou.lock(dossier, { stale: 10_000, update: 3_000, onCompromised: compromis });
  } catch {
    throw new Error("Dossier verrouillé ou inaccessible. Vérifier la fin de l’exécution précédente.");
  }
}

export async function lireEtat(dossier: string): Promise<Etat | null> {
  let texte: string;
  try {
    const infos = await lstat(join(dossier, "etat.json"));
    if (!infos.isFile() || infos.isSymbolicLink() || infos.size > 1_000_000) {
      throw new Error("Fichier d’état inattendu.");
    }
    texte = await readFile(join(dossier, "etat.json"), "utf8");
  } catch (erreur) {
    if (absente(erreur)) return null;
    throw erreur;
  }
  let valeur: unknown;
  try {
    valeur = JSON.parse(texte);
  } catch {
    throw new Error("JSON d’état illisible. Le dossier est conservé.");
  }
  if (!etatValide(valeur)) {
    throw new Error("État incompatible avec le contrat P01. Le dossier est conservé.");
  }
  return valeur;
}

export function nouvelEtat(): Etat {
  const maintenant = new Date().toISOString();
  return {
    schema: 1,
    identifiant: randomUUID(),
    requete: REQUETE,
    creeLe: maintenant,
    actualiseLe: maintenant,
    tentatives: 0,
    dureeMs: 0,
    statut: "en_cours",
    recherche: null,
    fiches: [],
    incidents: [],
  };
}

async function fichierAtomique(dossier: string, nom: string, contenu: string): Promise<void> {
  const cible = join(dossier, nom);
  const temporaire = join(dossier, "." + nom + "-" + randomUUID() + ".tmp");
  try {
    const fichier = await open(temporaire, "wx", 0o600);
    try {
      await fichier.writeFile(contenu, "utf8");
      await fichier.sync();
    } finally {
      await fichier.close();
    }
    await rename(temporaire, cible);
  } finally {
    await rm(temporaire, { force: true });
  }
}

function json(valeur: unknown): string {
  return JSON.stringify(valeur, null, 2) + "\n";
}

export async function sauverEtat(dossier: string, etat: Etat): Promise<void> {
  await fichierAtomique(dossier, "etat.json", json(etat));
}

export function compteur(etat: Etat) {
  return {
    liensDistincts: etat.recherche?.liensDistincts ?? null,
    doublonsCartes: etat.recherche?.doublonsCartes ?? null,
    fichesSelectionnees: etat.fiches.length,
    fichesLues: etat.fiches.filter((fiche) => fiche.statut === "lue").length,
    fichesIndisponibles: etat.fiches.filter((fiche) => fiche.statut === "indisponible").length,
    fichesRestantes: etat.fiches.filter((fiche) => fiche.statut === "a_traiter").length,
  };
}

export function resultatsPour(etat: Etat) {
  const mesures = compteur(etat);
  const details = etat.fiches.flatMap((fiche) => {
    if (fiche.statut !== "lue") return [];
    return [{
      provenance: {
        motCle: REQUETE.motCle,
        urlRecherche: REQUETE.url,
        numeroPage: REQUETE.numeroPage,
        rang: fiche.cible.rang,
        urlProfil: fiche.cible.urlProfil,
      },
      nom: fiche.profil.nom,
      intitule: fiche.profil.intitule,
      employeurActuel: fiche.profil.employeurActuel,
      localisation: fiche.profil.localisation,
    }];
  });
  return {
    identifiant: etat.identifiant,
    statut: etat.statut,
    actualiseLe: etat.actualiseLe,
    requete: REQUETE,
    pageSuivanteProposee: etat.recherche?.pageSuivanteProposee ?? null,
    aucunResultatAffiche: etat.recherche?.aucunResultatAffiche ?? null,
    dureeMs: etat.dureeMs,
    tentatives: etat.tentatives,
    mesures,
    details,
    incidents: etat.incidents.map(({ date, code, etape, rang }) => ({ date, code, etape, rang })),
  };
}

export async function ecrireBilan(dossier: string, etat: Etat): Promise<void> {
  const resultats = resultatsPour(etat);
  const { mesures } = resultats;
  await fichierAtomique(dossier, "resultats.json", json(resultats));
  const bilan = [
    "# Bilan P01",
    "",
    "- Exécution " + etat.identifiant,
    "- Statut " + etat.statut,
    "- Dernier point durable " + etat.actualiseLe,
    "- Recherche CTO, page 1, jusqu’à trois profils",
    "- Fiches lues " + mesures.fichesLues + " sur " + REQUETE.maximumFiches,
    "- Fiches indisponibles " + mesures.fichesIndisponibles,
    "- Fiches à traiter " + mesures.fichesRestantes,
    "- Durée enregistrée " + etat.dureeMs + " ms sur " + etat.tentatives + " tentative(s)",
    "- Temps humain à consigner séparément",
    "- Concordance visuelle et reprise réelle à confirmer dans la preuve de recette",
    "",
    "## Incidents",
    "",
    ...etat.incidents.map(({ date, code, etape, rang }) =>
      "- " + date + " · " + etape + (rang === null ? "" : " " + rang) + " · " + code),
    ...(etat.incidents.length === 0 ? ["- Aucun incident consigné"] : []),
    "",
  ].join("\n");
  await fichierAtomique(dossier, "bilan.md", bilan);
}
