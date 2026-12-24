import { compteur } from "./resultats.ts";
export { compteur, incidentPour, resultatsPour } from "./resultats.ts";
import { lstat, mkdir } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import verrou from "proper-lockfile";
import { bilanHtml, comparaisonHtml, comparaisonMarkdown, FICHIERS_BILAN } from "./bilans-html.ts";
import type { LigneComparaison } from "./bilans-html.ts";
import type { Etat } from "./contrat.ts";
import { lireEtat } from "./etat-contacts-local.ts";
import { lireEtatSocietes } from "./etat-societes-local.ts";
import { dossiersEssais, fichierAtomique, fichierOrdinaire } from "./fichiers-locaux.ts";
import { actualiserDernierRun } from "./dernier-run.ts";
export { ErreurTailleEtat, lireEtat, nouvelEtat, sauverEtat } from "./etat-contacts-local.ts";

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
    ...etat.incidents.map(({ date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche, diagnosticSelecteur }) =>
      ["- " + date, etape, numeroPage ? "page " + numeroPage : "", rang ? "rang " + rang : "", code,
        diagnosticSelecteur ?? "",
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
  const presents = await Promise.all(FICHIERS_BILAN.map(async (nom) => (await fichierOrdinaire(join(dossier, nom))) ? nom : null));
  return presents.filter((fichier) => fichier !== null);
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
  const contenu = bilanHtml(basename(dossier), etat, compteur(etat), await fichiersBilan(dossier), await lireEtatSocietes(dossier));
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
    await actualiserDernierRun(racine).catch(() => console.error("Mise à jour du dernier run indisponible."));
  } finally {
    await liberer();
  }
}

export async function regenererBilans(racine: string) {
  await dossierLocal(racine, true);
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
