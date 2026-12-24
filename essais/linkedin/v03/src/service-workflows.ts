import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { traitementComplet } from "./contrat.ts";
import type { Etat, NombrePages } from "./contrat.ts";
import { PROFIL, VERSION } from "./installation.ts";
import { executer } from "./parcours.ts";
import { compteur, dossierLocal, ecrireBilan, ErreurTailleEtat, incidentPour, lireEtat, nouvelEtat, resultatsPour, sauverEtat, verrouiller } from "./stockage.ts";

async function enregistrerEchec(erreur: unknown, dossier: string, verifierVerrou: () => void): Promise<void> {
  const code = (erreur as NodeJS.ErrnoException | undefined)?.code;
  if (erreur instanceof ErreurTailleEtat) {
    console.error(erreur.message);
  } else if (typeof code === "string" && /^[A-Z][A-Z0-9_]{1,39}$/.test(code)) {
    console.error("Échec du traitement (" + code + ").");
  }
  // Une erreur de stockage peut elle-même empêcher l'écriture. Le dernier point reste exploitable.
  try {
    verifierVerrou();
    const dernierPoint = await lireEtat(dossier);
    if (dernierPoint?.statut !== "en_cours") return;
    dernierPoint.statut = compteur(dernierPoint).fichesLues > 0 ? "partiel" : "echec";
    dernierPoint.actualiseLe = new Date().toISOString();
    dernierPoint.incidents.push({
      code: "execution_error", etape: "navigateur", rang: null, date: dernierPoint.actualiseLe,
    });
    await sauverEtat(dossier, dernierPoint, verifierVerrou);
    await ecrireBilan(dossier, dernierPoint);
  } catch {
    console.error("Échec du traitement ou de l’écriture de l’état.");
  }
}

export class ErreurWorkflow extends Error {
  readonly statut: number;
  readonly code: string;

  constructor(statut: number, code: string, message: string) {
    super(message);
    this.statut = statut;
    this.code = code;
  }
}

function resumer(etat: Etat, actif: boolean) {
  const incident = etat.incidents.at(-1);
  return {
    workflowId: etat.identifiant,
    statut: etat.statut,
    actif,
    actualiseLe: etat.actualiseLe,
    dureeMs: etat.dureeMs,
    tentatives: etat.tentatives,
    relance: etat.relance ?? null,
    mesures: compteur(etat),
    dernierIncident: incident ? incidentPour(incident) : null,
  };
}

export interface ServiceWorkflows {
  lancer(arreterApresPremiere: boolean, nombrePages?: NombrePages): Promise<ReturnType<typeof resumer>>;
  statut(id: string): Promise<ReturnType<typeof resumer>>;
  resultats(id: string): Promise<ReturnType<typeof resultatsPour> & { isFinal: boolean }>;
  reprendre(id: string): Promise<ReturnType<typeof resumer>>;
  fermer(): Promise<void>;
}

async function trouver(id: string, racine: string) {
  const entrees = await readdir(racine, { withFileTypes: true });
  for (const entree of entrees) {
    if (!entree.isDirectory() || entree.isSymbolicLink() || !/^run-\d{2,}$/.test(entree.name)) continue;
    const dossier = join(racine, entree.name);
    await dossierLocal(dossier);
    const etat = await lireEtat(dossier);
    if (etat?.identifiant === id) return { dossier, etat };
  }
  throw new ErreurWorkflow(404, "workflow_introuvable", "Identifiant d’essai inconnu.");
}

async function reserverDossier(racine: string): Promise<string> {
  for (let numero = 1; numero <= 9999; numero++) {
    const dossier = join(racine, "run-" + String(numero).padStart(2, "0"));
    try {
      await mkdir(dossier);
      return dossier;
    } catch (erreur) {
      if (!(erreur instanceof Error && "code" in erreur && erreur.code === "EEXIST")) throw erreur;
    }
  }
  throw new ErreurWorkflow(409, "aucun_dossier_disponible", "Tous les numéros d’essai sont occupés.");
}

export function creerServiceWorkflows(executable?: string, racine = VERSION): ServiceWorkflows {
  const actifs = new Map<string, { interruption: AbortController; fin: Promise<void> }>();
  const preparations = new Set<Promise<ReturnType<typeof resumer>>>();
  let fermeture = false;

  async function preparer(id?: string, arreterApresPremiere = false, nombrePages: NombrePages = 1) {
    if (!executable || fermeture) {
      throw new ErreurWorkflow(503, "collecte_desactivee", "Le serveur ne permet pas de lancer une collecte.");
    }
    if (actifs.size > 0) {
      throw new ErreurWorkflow(409, "workflow_actif", "Le profil dédié est déjà utilisé par un essai.");
    }
    const ancien = id === undefined ? undefined : await trouver(id, racine);
    if (ancien?.etat.statut === "termine") {
      throw new ErreurWorkflow(409, "workflow_termine", "Cet essai est terminé.");
    }
    if (ancien?.etat.statut === "bloque" && ["access_restricted", "rate_limited"].includes(ancien.etat.incidents.at(-1)?.code ?? "")) {
      throw new ErreurWorkflow(409, "acces_restreint", "Cet essai s’est arrêté sur une restriction d’accès.");
    }
    try {
      await dossierLocal(PROFIL);
    } catch {
      throw new ErreurWorkflow(409, "session_dediee_absente", "Le profil navigateur dédié doit être préparé localement.");
    }

    const interruption = new AbortController();
    let verrouPerdu = false;
    const signalerPerte = () => {
      verrouPerdu = true;
      interruption.abort();
    };
    const verifierVerrou = () => {
      if (verrouPerdu) throw new Error("Verrou perdu.");
    };
    const verrouillerOuRefuser = (dossier: string) => verrouiller(dossier, signalerPerte).catch(() => {
      throw new ErreurWorkflow(409, "dossier_verrouille", "Un dossier de l’essai est verrouillé ou inaccessible.");
    });
    const libererProfil = await verrouillerOuRefuser(PROFIL);
    let libererRun: (() => Promise<void>) | undefined;
    let priseEnCharge = false;
    const liberer = async () => {
      try {
        await libererRun?.();
      } finally {
        await libererProfil();
      }
    };
    try {
      const dossier = ancien?.dossier ?? await reserverDossier(racine);
      libererRun = await verrouillerOuRefuser(dossier);
      const etat = ancien ? await lireEtat(dossier) : nouvelEtat(nombrePages);
      if (!etat || (id && etat.identifiant !== id)) {
        throw new ErreurWorkflow(409, "etat_modifie", "Le point de reprise de cet essai a changé.");
      }
      if (etat.statut === "termine") {
        throw new ErreurWorkflow(409, "workflow_termine", "Cet essai est terminé.");
      }
      if (etat.statut === "bloque" && ["access_restricted", "rate_limited"].includes(etat.incidents.at(-1)?.code ?? "")) {
        throw new ErreurWorkflow(409, "acces_restreint", "Cet essai s’est arrêté sur une restriction d’accès.");
      }
      if (fermeture) throw new ErreurWorkflow(503, "collecte_desactivee", "Le serveur est en cours de fermeture.");
      verifierVerrou();
      etat.statut = "en_cours";
      etat.actualiseLe = new Date().toISOString();
      try {
        await sauverEtat(dossier, etat, verifierVerrou);
      } catch (erreur) {
        if (erreur instanceof ErreurTailleEtat) throw new ErreurWorkflow(409, "taille_etat_depassee", erreur.message);
        throw erreur;
      }
      if (fermeture) interruption.abort();
      const fin = executer(dossier, PROFIL, executable, etat, interruption.signal, arreterApresPremiere, verifierVerrou)
        .then(() => undefined)
        .catch((erreur: unknown) => enregistrerEchec(erreur, dossier, verifierVerrou))
        .finally(async () => {
          await liberer().catch(() => console.error("Le verrou d’exécution n’a pas pu être libéré immédiatement."));
          actifs.delete(etat.identifiant);
        });
      actifs.set(etat.identifiant, { interruption, fin });
      priseEnCharge = true;
      return resumer(etat, true);
    } finally {
      if (!priseEnCharge) await liberer();
    }
  }

  function programmer(id?: string, arreterApresPremiere = false, nombrePages: NombrePages = 1) {
    const preparation = preparer(id, arreterApresPremiere, nombrePages);
    preparations.add(preparation);
    void preparation.then(() => preparations.delete(preparation), () => preparations.delete(preparation));
    return preparation;
  }

  return {
    lancer: (arreterApresPremiere, nombrePages) => programmer(undefined, arreterApresPremiere, nombrePages),
    async statut(id) {
      const { etat } = await trouver(id, racine);
      return resumer(etat, actifs.has(id));
    },
    async resultats(id) {
      const { etat } = await trouver(id, racine);
      return {
        ...resultatsPour(etat),
        isFinal: !actifs.has(id) && etat.statut !== "en_cours" && (etat.statut === "termine"
          || traitementComplet(etat)),
      };
    },
    reprendre: (id) => programmer(id),
    async fermer() {
      fermeture = true;
      for (const actif of actifs.values()) actif.interruption.abort();
      await Promise.allSettled([...preparations]);
      for (const actif of actifs.values()) actif.interruption.abort();
      await Promise.allSettled([...actifs.values()].map(({ fin }) => fin));
    },
  };
}
