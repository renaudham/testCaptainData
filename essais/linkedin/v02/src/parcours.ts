import type { Browser } from "puppeteer-core";
import { Incident, MAX_TENTATIVES_FICHE, REQUETE } from "./contrat.ts";
import type { Etat } from "./contrat.ts";
import { lireProfil, lireRecherche, ouvrirNavigateur } from "./navigateur.ts";
import { compteur, ecrireBilan, sauverEtat } from "./stockage.ts";

export async function executer(
  dossier: string,
  dossierProfil: string,
  executable: string,
  etat: Etat,
  signal: AbortSignal,
  arreterApresPremiere: boolean,
  verifierVerrou: () => void,
): Promise<number> {
  const origineDuree = etat.dureeMs;
  const debut = performance.now();
  let navigateur: Browser | undefined;
  let rang: number | null = null;
  let interrompu = false;
  const fermer = () => { void navigateur?.close().catch(() => undefined); };
  const sauvegarder = async () => {
    verifierVerrou();
    etat.actualiseLe = new Date().toISOString();
    etat.dureeMs = origineDuree + Math.round(performance.now() - debut);
    await sauverEtat(dossier, etat);
  };

  if (etat.recherche && etat.fiches.every((fiche) => fiche.statut !== "a_traiter")) {
    // Répare l'export si le processus s'est arrêté entre le dernier point et sa restitution.
    etat.statut = statutFinal(etat);
    await sauvegarder();
    verifierVerrou();
    await ecrireBilan(dossier, etat);
    return etat.statut === "termine" ? 0 : 2;
  }

  etat.statut = "en_cours";
  etat.tentatives++;
  await sauvegarder();

  signal.addEventListener("abort", fermer, { once: true });
  try {
    try {
      if (signal.aborted) throw new Error("interruption");
      navigateur = await ouvrirNavigateur(executable, dossierProfil);
      if (signal.aborted) throw new Error("interruption");
      if (!etat.recherche) {
        etat.recherche = await lireRecherche(navigateur);
        if (signal.aborted) throw new Error("interruption");
        etat.fiches = etat.recherche.cibles.map((cible) => ({ cible, statut: "a_traiter" }));
        if (etat.fiches.length < REQUETE.maximumFiches) {
          etat.incidents.push({ code: "incomplete", etape: "recherche", rang: null, date: new Date().toISOString() });
        }
        // Un seul checkpoint contient les cibles ordonnées et l’état initial correspondant.
        await sauvegarder();
      }
      for (const [index, fiche] of etat.fiches.entries()) {
        if (fiche.statut !== "a_traiter") continue;
        if (signal.aborted) throw new Error("interruption");
        rang = fiche.cible.rang;
        const consigner = (code: "unavailable" | "temporarily_unavailable" | "attempts_exhausted") => {
          etat.incidents.push({ code, etape: "profil", rang, date: new Date().toISOString() });
        };
        let tentatives = fiche.tentatives ?? 0;
        if (tentatives === MAX_TENTATIVES_FICHE) {
          // Une interruption peut précéder l'enregistrement de l'issue de la dernière lecture.
          consigner("attempts_exhausted");
          etat.fiches[index] = { cible: fiche.cible, statut: "indisponible", code: "attempts_exhausted", tentatives };
        }
        while (etat.fiches[index].statut === "a_traiter") {
          if (signal.aborted) throw new Error("interruption");
          tentatives++;
          etat.fiches[index] = { cible: fiche.cible, statut: "a_traiter", tentatives };
          await sauvegarder();
          if (signal.aborted) throw new Error("interruption");
          try {
            const profil = await lireProfil(navigateur, fiche.cible);
            if (signal.aborted) throw new Error("interruption");
            etat.fiches[index] = { cible: fiche.cible, statut: "lue", profil, tentatives };
          } catch (erreur) {
            if (!(erreur instanceof Incident) || signal.aborted
              || (erreur.code !== "unavailable" && erreur.code !== "temporarily_unavailable")) throw erreur;
            consigner(erreur.code);
            if (erreur.code === "unavailable" || tentatives === MAX_TENTATIVES_FICHE) {
              etat.fiches[index] = { cible: fiche.cible, statut: "indisponible", code: erreur.code, tentatives };
            } else {
              await sauvegarder();
            }
          }
        }
        await sauvegarder();
        console.log("Point enregistré pour " + etat.identifiant + " au rang " + rang + ".");
        if (arreterApresPremiere && etat.fiches[index].statut === "lue") {
          interrompu = true;
          break;
        }
      }
      etat.statut = statutFinal(etat);
    } catch (erreur) {
      if (!signal.aborted && !(erreur instanceof Incident)) throw erreur;
      if (signal.aborted) {
        interrompu = true;
        etat.statut = statutFinal(etat);
      } else if (erreur instanceof Incident) {
        etat.incidents.push({ code: erreur.code, etape: erreur.etape, rang, date: new Date().toISOString() });
        etat.statut = erreur.code === "auth_required" || erreur.code === "access_restricted"
          ? "bloque"
          : statutFinal(etat);
      }
    }
  } finally {
    signal.removeEventListener("abort", fermer);
    await navigateur?.close().catch(() => undefined);
  }

  if (interrompu) {
    etat.incidents.push({
      code: "interrupted",
      etape: rang === null ? "recherche" : "profil",
      rang,
      date: new Date().toISOString(),
    });
  }
  await sauvegarder();
  verifierVerrou();
  await ecrireBilan(dossier, etat);
  return interrompu ? 130 : etat.statut === "termine" ? 0 : 2;
}

function statutFinal(etat: Etat): Etat["statut"] {
  const mesures = compteur(etat);
  if (mesures.fichesLues === REQUETE.maximumFiches) return "termine";
  return mesures.fichesLues > 0 ? "partiel" : "echec";
}
