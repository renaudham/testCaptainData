import type { Browser } from "puppeteer-core";
import { fusionnerPages, Incident, MAX_TENTATIVES_FICHE, PAGES_RECHERCHE, pagesDemandees, pagesLues, REQUETE, traitementComplet } from "./contrat.ts";
import type { Etat, NombrePages } from "./contrat.ts";
import { lireProfil, lireRecherche, ouvrirNavigateur, surveiller429 } from "./navigateur.ts";
import { compteur, ecrireBilan, sauverEtat } from "./stockage.ts";

const lectures = { ouvrirNavigateur, lireRecherche, lireProfil };

export async function executer(
  dossier: string,
  dossierProfil: string,
  executable: string,
  etat: Etat,
  signal: AbortSignal,
  arreterApresPremiere: boolean,
  verifierVerrou: () => void,
  operations = lectures,
): Promise<number> {
  const origineDuree = etat.dureeMs;
  const debut = performance.now();
  let navigateur: Browser | undefined;
  let rang: number | null = null;
  let numeroPage: NombrePages | undefined;
  let tentativeFiche: number | undefined;
  let interrompu = false;
  const fermer = () => { void navigateur?.close().catch(() => undefined); };
  const sauvegarder = async () => {
    verifierVerrou();
    etat.actualiseLe = new Date().toISOString();
    etat.dureeMs = origineDuree + Math.round(performance.now() - debut);
    await sauverEtat(dossier, etat, verifierVerrou);
  };

  if (traitementComplet(etat)) {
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
      navigateur = await operations.ouvrirNavigateur(executable, dossierProfil);
      if (signal.aborted) throw new Error("interruption");
      const nombrePages = pagesDemandees(etat);
      if (pagesLues(etat) < nombrePages) {
        const dernierePageConsignee = etat.recherche?.pages?.at(-1)?.numeroPage;
        const onglet = await navigateur.newPage();
        const verifierLimitation = surveiller429(onglet, "recherche");
        try {
          for (const [index, suivante] of PAGES_RECHERCHE.slice(pagesLues(etat), nombrePages).entries()) {
            verifierLimitation();
            numeroPage = suivante;
            const page = await operations.lireRecherche(onglet, numeroPage, index === 0 ? dernierePageConsignee : undefined);
            verifierLimitation();
            if (signal.aborted) throw new Error("interruption");
            const precedentes = etat.recherche?.pages ?? [];
            etat.recherche = fusionnerPages([...precedentes, page], nombrePages);
            for (const cible of etat.recherche.cibles.slice(etat.fiches.length)) {
              etat.fiches.push({ cible, statut: "a_traiter" });
            }
            if (nombrePages === 1 && etat.fiches.length < REQUETE.maximumFiches) {
              etat.incidents.push({ code: "incomplete", etape: "recherche", rang: null, numeroPage, date: new Date().toISOString() });
            }
            // Chaque page validée et ses nouvelles cibles sont enregistrées ensemble.
            await sauvegarder();
          }
        } finally {
          await onglet.close().catch(() => undefined);
          verifierLimitation();
        }
      }
      for (const [index, fiche] of etat.fiches.entries()) {
        if (fiche.statut !== "a_traiter" && !(fiche.statut === "lue" && fiche.rubriquesEnAttente?.length)) continue;
        if (signal.aborted) throw new Error("interruption");
        rang = fiche.cible.rang;
        numeroPage = fiche.cible.numeroPage ?? 1;
        const consigner = (code: "unavailable" | "temporarily_unavailable" | "attempts_exhausted") => {
          etat.incidents.push({ code, etape: "profil", rang, numeroPage, tentativeFiche, date: new Date().toISOString() });
        };
        let tentatives = fiche.tentatives ?? 0;
        tentativeFiche = fiche.tentatives;
        const reprise = fiche.statut === "lue" && fiche.rubriquesEnAttente
          ? { profil: fiche.profil, rubriquesEnAttente: fiche.rubriquesEnAttente } : undefined;
        if (!reprise && tentatives === MAX_TENTATIVES_FICHE) {
          // Une interruption peut précéder l'enregistrement de l'issue de la dernière lecture.
          consigner("attempts_exhausted");
          etat.fiches[index] = { cible: fiche.cible, statut: "indisponible", code: "attempts_exhausted", tentatives };
        }
        while (etat.fiches[index].statut === "a_traiter"
          || (etat.fiches[index].statut === "lue" && reprise !== undefined)) {
          if (signal.aborted) throw new Error("interruption");
          if (!reprise) tentatives++;
          tentativeFiche = tentatives;
          if (!reprise) etat.fiches[index] = { cible: fiche.cible, statut: "a_traiter", tentatives };
          await sauvegarder();
          if (signal.aborted) throw new Error("interruption");
          try {
            const profil = await operations.lireProfil(navigateur, fiche.cible, reprise);
            if (signal.aborted) throw new Error("interruption");
            etat.fiches[index] = { cible: fiche.cible, statut: "lue", profil, tentatives };
            break;
          } catch (erreur) {
            if (erreur instanceof Incident && erreur.code === "auth_required" && !erreur.profilPartiel && !reprise) {
              tentatives--;
              etat.fiches[index] = {
                cible: fiche.cible, statut: "a_traiter", ...(tentatives ? { tentatives } : {}),
              };
              throw erreur;
            }
            if (erreur instanceof Incident && erreur.profilPartiel
              && (erreur.code === "auth_required" || erreur.code === "access_restricted")) {
              const rubriquesEnAttente = erreur.code === "auth_required"
                ? erreur.rubriquesEnAttente ?? reprise?.rubriquesEnAttente ?? [] : [];
              etat.fiches[index] = { cible: fiche.cible, statut: "lue", profil: erreur.profilPartiel, tentatives,
                ...(rubriquesEnAttente.length ? { rubriquesEnAttente } : {}) };
              throw erreur;
            }
            if (!(erreur instanceof Incident) || signal.aborted
              || (erreur.code !== "unavailable" && erreur.code !== "temporarily_unavailable")) throw erreur;
            if (reprise) throw erreur;
            consigner(erreur.code);
            if (erreur.code === "unavailable" || tentatives === MAX_TENTATIVES_FICHE) {
              etat.fiches[index] = { cible: fiche.cible, statut: "indisponible", code: erreur.code, tentatives };
            } else {
              await sauvegarder();
            }
          }
        }
        await sauvegarder();
        console.log("Point enregistré pour " + etat.identifiant + " en page " + numeroPage + " au rang " + rang + ".");
        if (arreterApresPremiere && etat.fiches[index].statut === "lue") {
          interrompu = true;
          break;
        }
      }
      etat.statut = statutFinal(etat);
    } catch (erreur) {
      if (!signal.aborted && !(erreur instanceof Incident)) throw erreur;
      if (signal.aborted && !(erreur instanceof Incident && erreur.limitationHttp)) {
        interrompu = true;
        etat.statut = statutFinal(etat);
      } else if (erreur instanceof Incident) {
        etat.incidents.push({
          code: erreur.code, etape: erreur.etape, rang, numeroPage, tentativeFiche, date: new Date().toISOString(),
          ...erreur.limitationHttp,
        });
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
      numeroPage,
      tentativeFiche,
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
  const ciblesAttendues = pagesDemandees(etat) === 1 ? REQUETE.maximumFiches : etat.fiches.length;
  if (traitementComplet(etat) && ciblesAttendues > 0 && mesures.fichesLues === ciblesAttendues) return "termine";
  return mesures.fichesLues > 0 ? "partiel" : "echec";
}
