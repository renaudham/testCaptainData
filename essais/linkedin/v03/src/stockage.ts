import { randomUUID } from "node:crypto";
import { lstat, mkdir, open, readdir, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import verrou from "proper-lockfile";
import { bilanHtml, comparaisonHtml, comparaisonMarkdown, FICHIERS_BILAN } from "./bilans-html.ts";
import type { LigneComparaison } from "./bilans-html.ts";
import {
  pagesDemandees, pagesLues, REQUETE, requetePour, urlRecherchePage,
} from "./contrat.ts";
import type { Etat, IncidentConsigne, MesureSousPageProfil, NombrePages } from "./contrat.ts";
import { mesurerEnrichissement } from "./enrichissement.ts";
import { etatValide } from "./validation-etat.ts";

// Pour 200 profils, les deux budgets de 12 Kio d’ajout par rubrique représentent
// jusqu’à 4,7 Mio de contenu. Le reste couvre les fiches de base et la mise en forme JSON.
const TAILLE_ETAT_MAX_OCTETS = 8_000_000;

export class ErreurTailleEtat extends Error {
  constructor() {
    super("État supérieur à 8 000 000 octets. Le dernier point enregistré est conservé.");
  }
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
    if (!infos.isFile() || infos.isSymbolicLink() || infos.size > TAILLE_ETAT_MAX_OCTETS) {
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

export function nouvelEtat(nombrePages: NombrePages = 1): Etat {
  const maintenant = new Date().toISOString();
  return {
    schema: 1,
    identifiant: randomUUID(),
    requete: requetePour(nombrePages),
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

async function fichierAtomique(dossier: string, nom: string, contenu: string, verifierVerrou?: () => void): Promise<void> {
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
    for (let tentative = 0; ; tentative++) {
      try {
        verifierVerrou?.();
        await rename(temporaire, cible);
        break;
      } catch (erreur) {
        const code = (erreur as NodeJS.ErrnoException | undefined)?.code;
        // Windows peut retenir brièvement le fichier pendant une lecture concurrente.
        if (process.platform !== "win32" || tentative >= 4
          || !["EACCES", "EBUSY", "EPERM"].includes(code ?? "")) throw erreur;
        await pause(40 * 2 ** tentative);
      }
    }
  } finally {
    await rm(temporaire, { force: true });
  }
}

function json(valeur: unknown): string {
  return JSON.stringify(valeur, null, 2) + "\n";
}

export async function sauverEtat(dossier: string, etat: Etat, verifierVerrou?: () => void): Promise<void> {
  const contenu = json(etat);
  if (Buffer.byteLength(contenu, "utf8") > TAILLE_ETAT_MAX_OCTETS) {
    throw new ErreurTailleEtat();
  }
  await fichierAtomique(dossier, "etat.json", contenu, verifierVerrou);
}

export function compteur(etat: Etat) {
  return {
    pagesDemandees: pagesDemandees(etat),
    pagesLues: pagesLues(etat),
    liensDistincts: etat.recherche?.liensDistincts ?? null,
    doublonsCartes: etat.recherche?.doublonsCartes ?? null,
    doublonsEntrePages: etat.recherche ? etat.recherche.doublonsEntrePages ?? 0 : null,
    fichesSelectionnees: etat.fiches.length,
    fichesLues: etat.fiches.filter((fiche) => fiche.statut === "lue").length,
    fichesIndisponibles: etat.fiches.filter((fiche) => fiche.statut === "indisponible").length,
    fichesRestantes: etat.fiches.filter((fiche) => fiche.statut === "a_traiter").length,
    tentativesFiches: etat.fiches.reduce((total, fiche) => total + (fiche.tentatives ?? 0), 0),
    relancesFiches: etat.fiches.reduce((total, fiche) => total + Math.max(0, (fiche.tentatives ?? 0) - 1), 0),
    enrichissement: mesurerEnrichissement(etat.fiches),
  };
}

export function incidentPour({ date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche }: IncidentConsigne) {
  return { date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche };
}

function mesureSousPagePour({
  statut, dureeMs, entreesAvant, entreesApres, champsAjoutes, doublonsEcartes, totalAnnonce, motifPartiel,
}: MesureSousPageProfil): MesureSousPageProfil {
  return { statut, dureeMs, entreesAvant, entreesApres, champsAjoutes, doublonsEcartes, totalAnnonce,
    ...(motifPartiel ? { motifPartiel } : {}) };
}

export function resultatsPour(etat: Etat) {
  const mesures = compteur(etat);
  const details = etat.fiches.flatMap((fiche) => {
    if (fiche.statut !== "lue") return [];
    const numeroPage = fiche.cible.numeroPage ?? 1;
    const lectureDetail = fiche.profil.lectureDetail;
    return [{
      provenance: {
        motCle: REQUETE.motCle,
        urlRecherche: urlRecherchePage(numeroPage),
        numeroPage,
        rang: fiche.cible.rang,
        urlProfil: fiche.cible.urlProfil,
      },
      nom: fiche.profil.nom,
      rubriquesEnAttente: fiche.rubriquesEnAttente ?? [],
      intitule: fiche.profil.intitule,
      employeurActuel: fiche.profil.employeurActuel,
      localisation: fiche.profil.localisation,
      urlEmployeurActuel: fiche.profil.urlEmployeurActuel ?? null,
      posteActuel: fiche.profil.posteActuel ?? null,
      formation: fiche.profil.formation ?? null,
      aPropos: fiche.profil.aPropos ?? null,
      degreRelation: fiche.profil.degreRelation ?? null,
      ville: fiche.profil.ville ?? null,
      region: fiche.profil.region ?? null,
      pays: fiche.profil.pays ?? null,
      zoneLocalisation: fiche.profil.zoneLocalisation ?? null,
      experiences: fiche.profil.experiences?.map(({ poste, employeur, periode, lieuTravail, typeContrat, description }) => ({
        poste, employeur, periode,
        ...(lieuTravail !== undefined ? { lieuTravail } : {}),
        ...(typeContrat !== undefined ? { typeContrat } : {}),
        ...(description !== undefined ? { description } : {}),
      })) ?? null,
      formations: fiche.profil.formations?.map(({ etablissement, diplomeDomaine, periode }) => ({
        etablissement, diplomeDomaine, periode,
      })) ?? null,
      competences: fiche.profil.competences ?? null,
      lectureDetail: lectureDetail ? {
        ficheMs: lectureDetail.ficheMs,
        experiences: mesureSousPagePour(lectureDetail.experiences),
        competences: mesureSousPagePour(lectureDetail.competences),
      } : null,
    }];
  });
  return {
    identifiant: etat.identifiant,
    statut: etat.statut,
    actualiseLe: etat.actualiseLe,
    requete: etat.requete,
    pageSuivanteProposee: etat.recherche?.pageSuivanteProposee ?? null,
    aucunResultatAffiche: etat.recherche?.aucunResultatAffiche ?? null,
    dureeMs: etat.dureeMs,
    tentatives: etat.tentatives,
    mesures,
    details,
    incidents: etat.incidents.map(incidentPour),
  };
}

export async function ecrireBilan(dossier: string, etat: Etat): Promise<void> {
  const mesures = compteur(etat);
  const archives = await fichiersBilan(dossier);
  const lienArchive = archives.includes("resultats.json") ? " · [Résultats JSON archivés](resultats.json)" : "";
  const bilan = [
    "# Bilan P01",
    "",
    "[Bilan HTML détaillé](bilan.html)" + lienArchive + " · [État JSON](etat.json) · [Comparatif des essais](../bilans.md)",
    `Résultats API : GET /api/v1/workflows/${etat.identifiant}/results (serveur local actif).`,
    "",
    "- Exécution " + etat.identifiant,
    "- Statut " + etat.statut,
    "- Dernier point durable " + etat.actualiseLe,
    "- Recherche CTO, " + mesures.pagesLues + " page(s) lue(s) sur " + mesures.pagesDemandees,
    "- Fiches lues " + mesures.fichesLues + " sur " + mesures.fichesSelectionnees,
    "- Doublons entre pages " + (mesures.doublonsEntrePages ?? 0),
    "- Fiches indisponibles " + mesures.fichesIndisponibles,
    "- Fiches à traiter " + mesures.fichesRestantes,
    "- Durée enregistrée " + etat.dureeMs + " ms sur " + etat.tentatives + " tentative(s) de workflow",
    "- Tentatives de fiche enregistrées " + mesures.tentativesFiches + ", dont " + mesures.relancesFiches + " relance(s)",
    "- Temps humain à consigner séparément",
    "- Concordance visuelle et reprise réelle à confirmer dans la preuve de recette",
    "",
    "## Incidents",
    "",
    ...etat.incidents.map(({ date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche }) =>
      ["- " + date, etape, numeroPage ? "page " + numeroPage : "", rang ? "rang " + rang : "", code,
        statutHttp ? "HTTP " + statutHttp + " (" + typeRequete + ")" : "",
        tentativeFiche ? "tentative de fiche " + tentativeFiche : ""].filter(Boolean).join(" · ")),
    ...(etat.incidents.length === 0 ? ["- Aucun incident consigné"] : []),
    "",
  ].join("\n");
  await fichierAtomique(dossier, "bilan.md", bilan);
  await ecrireBilanHtml(dossier, etat);
  await actualiserComparaison(dirname(dossier));
}

async function fichiersBilan(dossier: string) {
  const presents = await Promise.all(FICHIERS_BILAN.map(async (nom) => {
    try {
      return (await lstat(join(dossier, nom))).isFile() ? nom : null;
    } catch (erreur) {
      if (absente(erreur)) return null;
      throw erreur;
    }
  }));
  return presents.filter((fichier) => fichier !== null);
}

async function dossiersEssais(racine: string) {
  return (await readdir(racine, { withFileTypes: true }))
    .filter((entree) => entree.isDirectory() && /^run-\d{2,}$/.test(entree.name))
    .map((entree) => entree.name)
    .sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
}

async function lireLigneComparaison(racine: string, nom: string): Promise<LigneComparaison> {
  const dossier = join(racine, nom);
  const fichiers = await fichiersBilan(dossier);
  try {
    const etat = await lireEtat(dossier);
    return etat ? { nom, fichiers, etat, mesures: compteur(etat) } : { nom, fichiers, diagnostic: "État absent" };
  } catch {
    return { nom, fichiers, diagnostic: "État illisible" };
  }
}

async function ecrireBilanHtml(dossier: string, etat: Etat) {
  const contenu = bilanHtml(basename(dossier), etat, compteur(etat), await fichiersBilan(dossier));
  await fichierAtomique(dossier, "bilan.html", contenu);
}

async function actualiserComparaison(racine: string) {
  // Sérialise la publication entre le serveur, la CLI et la reconstruction des bilans.
  const liberer = await verrou.lock(racine, {
    lockfilePath: join(racine, ".bilans.lock"),
    stale: 10_000,
    retries: { retries: 5, minTimeout: 100 },
  });
  try {
    const lignes = await Promise.all((await dossiersEssais(racine)).map((nom) => lireLigneComparaison(racine, nom)));
    await fichierAtomique(racine, "bilans.md", comparaisonMarkdown(lignes));
    await fichierAtomique(racine, "bilans.html", comparaisonHtml(lignes));
  } finally {
    await liberer();
  }
}

export async function regenererBilans(racine: string) {
  const bilan = { htmlGeneres: 0, sansEtat: 0, etatIllisible: 0, indisponibles: 0 };
  for (const nom of await dossiersEssais(racine)) {
    const dossier = join(racine, nom);
    try {
      let verrouPerdu = false;
      const liberer = await verrouiller(dossier, () => { verrouPerdu = true; });
      try {
        const ligne = await lireLigneComparaison(racine, nom);
        if ("diagnostic" in ligne) {
          if (ligne.diagnostic === "État absent") bilan.sansEtat++;
          else bilan.etatIllisible++;
          continue;
        }
        if (verrouPerdu) throw new Error("Verrou du bilan perdu.");
        await ecrireBilanHtml(dossier, ligne.etat);
        bilan.htmlGeneres++;
      } finally {
        await liberer();
      }
    } catch {
      bilan.indisponibles++;
    }
  }
  await actualiserComparaison(racine);
  return bilan;
}
