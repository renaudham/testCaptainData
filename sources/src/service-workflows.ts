import { mkdir, readdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { Incident, traitementComplet } from "./contrat.ts";
import type { Etat, NombrePages } from "./contrat.ts";
import { PROFIL, RUNS } from "./installation.ts";
import { executer } from "./parcours.ts";
import { ouvrirNavigateur } from "./navigation-commune.ts";
import { executerSocietes, lireSociete, reconcilierSocietes } from "./parcours-societes.ts";
import { lireEtatSocietes, sauverEtatSocietes } from "./stockage-societes.ts";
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
  restaurerRelances?(): Promise<void>;
  lancerSocietes?(id: string, reenrichir?: boolean): Promise<{ statut: string }>;
  resultatsSocietes?(id: string): Promise<unknown>;
  fermer(): Promise<void>;
}

async function trouver(id: string, racine: string) {
  const entrees = await readdir(racine, { withFileTypes: true });
  let lectureIncomplete = false;
  for (const entree of entrees) {
    if (!entree.isDirectory() || entree.isSymbolicLink() || !/^run-\d{2,}$/.test(entree.name)) continue;
    const dossier = join(racine, entree.name);
    try {
      await dossierLocal(dossier);
      const etat = await lireEtat(dossier);
      if (etat?.identifiant === id) return { dossier, etat };
    } catch {
      lectureIncomplete = true;
      console.error("Un état de workflow n’a pas pu être lu.");
    }
  }
  if (lectureIncomplete) throw new ErreurWorkflow(500, "etat_workflow_illisible", "La recherche du workflow est incomplète.");
  throw new ErreurWorkflow(404, "workflow_introuvable", "Identifiant d’essai inconnu.");
}

async function reserverDossier(racine: string): Promise<string> {
  await mkdir(racine, { recursive: true });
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

export function creerServiceWorkflows(executable?: string, racine = RUNS, options: {
  profil?: string;
  executer?: typeof executer;
  ouvrirSocietes?: typeof ouvrirNavigateur;
  lireSociete?: typeof lireSociete;
} = {}): ServiceWorkflows {
  const profil = options.profil ?? PROFIL;
  const lancerParcours = options.executer ?? executer;
  const actifs = new Map<string, { interruption: AbortController; fin: Promise<void> }>();
  const preparations = new Set<Promise<unknown>>();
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
      await dossierLocal(profil);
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
    const libererProfil = await verrouillerOuRefuser(profil);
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
      const fin = lancerParcours(dossier, profil, executable, etat, interruption.signal, arreterApresPremiere, verifierVerrou)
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

  function suivrePreparation<T>(preparation: Promise<T>): Promise<T> {
    preparations.add(preparation);
    void preparation.then(() => preparations.delete(preparation), () => preparations.delete(preparation));
    return preparation;
  }

  function programmer(id?: string, arreterApresPremiere = false, nombrePages: NombrePages = 1) {
    return suivrePreparation(preparer(id, arreterApresPremiere, nombrePages));
  }

  async function restaurerRelances() {
    if (!executable || fermeture) return;
    await mkdir(racine, { recursive: true });
    const entrees = await readdir(racine, { withFileTypes: true });
    for (const entree of entrees) {
      if (fermeture) break;
      if (!entree.isDirectory() || entree.isSymbolicLink() || !/^run-\d{2,}$/.test(entree.name)) continue;
      try {
        const dossier = join(racine, entree.name);
        await dossierLocal(dossier);
        const etat = await lireEtat(dossier);
        const entreprises = await lireEtatSocietes(dossier);
        const relanceContacts = etat?.relance && etat.statut !== "termine" && etat.statut !== "bloque";
        if (!relanceContacts && (!entreprises?.relance || entreprises.blocage)) continue;
        if (actifs.size > 0) {
          console.error("Reprise automatique différée : un autre workflow utilise le navigateur.");
          break;
        }
        if (!etat) continue;
        if (relanceContacts) {
          await programmer(etat.identifiant);
          await actifs.get(etat.identifiant)?.fin;
        }
        if (!fermeture && entreprises?.relance && !entreprises.blocage) {
          await service.lancerSocietes!(etat.identifiant);
          await actifs.get(etat.identifiant)?.fin;
        }
      } catch {
        console.error("Une relance enregistrée n’a pas pu être reprise automatiquement.");
      }
    }
  }

  async function preparerCollecteSocietes(id: string, reenrichir: boolean) {
    if (!executable || fermeture) throw new ErreurWorkflow(503, "collecte_desactivee", "Collecte indisponible.");
    const verifierServiceOuvert = () => {
      if (fermeture) throw new ErreurWorkflow(503, "collecte_desactivee", "Le serveur est en cours de fermeture.");
    };
    if (actifs.size) throw new ErreurWorkflow(409, "workflow_actif", "Le profil navigateur est utilisé.");
    const { dossier } = await trouver(id, racine);
    verifierServiceOuvert();
    let perdu = false;
    const interruption = new AbortController();
    const verifier = () => { if (perdu) throw new Error("Verrou perdu."); };
    const compromis = () => { perdu = true; interruption.abort(); };
    const libererProfil = await verrouiller(profil, compromis);
    let libererRun: (() => Promise<void>) | undefined;
    const liberer = async () => {
      try {
        await libererRun?.();
      } finally {
        await libererProfil();
      }
    };
    const nettoyerVerrous = () => liberer().catch(() => {
      console.error("Un verrou de la collecte sociétés n’a pas pu être libéré immédiatement.");
    });
    try {
      libererRun = await verrouiller(dossier, compromis);
      const etat = await lireEtat(dossier);
      if (!etat || etat.identifiant !== id) {
        throw new ErreurWorkflow(409, "etat_modifie", "Le point de reprise de cet essai a changé.");
      }
      const entreprisesEnregistrees = await lireEtatSocietes(dossier);
      verifierServiceOuvert();
      if (entreprisesEnregistrees?.blocage) {
        throw new ErreurWorkflow(409, "societes_bloquees", "La collecte sociétés est bloquée.");
      }
      const entreprises = entreprisesEnregistrees ?? { societes: [] };
      const rattachementsModifies = reconcilierSocietes(etat, entreprises);
      if (reenrichir) {
        for (const societe of entreprises.societes) {
          if (societe.statut === "lue") societe.aReenrichir = true;
        }
      }
      await sauverEtatSocietes(dossier, entreprises, verifier);
      verifierServiceOuvert();
      const fin = (async () => {
        let navigateur: Awaited<ReturnType<typeof ouvrirNavigateur>> | undefined;
        const fermer = () => { void navigateur?.close().catch(() => undefined); };
        interruption.signal.addEventListener("abort", fermer, { once: true });
        try {
          const aTraiter = entreprises.societes.some((societe) => societe.statut === "a_traiter" || societe.aReenrichir);
          if (aTraiter && entreprisesEnregistrees && rattachementsModifies) {
            // Publier les rattachements acquis, même si les nouvelles sociétés restent à traiter.
            await ecrireBilan(dossier, etat);
          }
          while (aTraiter) {
            if (entreprises.relance) {
              let delai = Date.parse(entreprises.relance.prochaine) - Date.now();
              while (delai > 0) {
                await pause(Math.min(delai, 2_147_483_647), undefined, { signal: interruption.signal });
                delai = Date.parse(entreprises.relance.prochaine) - Date.now();
              }
            }
            try {
              interruption.signal.throwIfAborted();
              verifier();
              navigateur = await (options.ouvrirSocietes ?? ouvrirNavigateur)(executable, profil, false);
              interruption.signal.throwIfAborted();
              verifier();
              await executerSocietes(entreprises, options.lireSociete ?? lireSociete, navigateur, async () => {
                verifier();
                if (interruption.signal.aborted) throw new Error("Interruption");
                await sauverEtatSocietes(dossier, entreprises, verifier);
              });
              interruption.signal.throwIfAborted();
              delete entreprises.relance;
              await sauverEtatSocietes(dossier, entreprises, verifier);
              break;
            } catch (erreur) {
              if (!(erreur instanceof Incident) || erreur.code !== "rate_limited" || interruption.signal.aborted) throw erreur;
              const tentatives = (entreprises.relance?.tentatives ?? 0) + 1;
              const delai = Math.max(30_000 * 2 ** (tentatives - 1), erreur.limitationHttp?.retryApresMs ?? 0);
              const prochaine = new Date(Date.now() + delai);
              if (tentatives > 6 || !Number.isFinite(prochaine.getTime())) {
                delete entreprises.relance;
                throw erreur;
              }
              entreprises.relance = { tentatives, prochaine: prochaine.toISOString() };
              await sauverEtatSocietes(dossier, entreprises, verifier);
            } finally {
              await navigateur?.close().catch(() => undefined);
              navigateur = undefined;
            }
          }
          verifier();
          interruption.signal.throwIfAborted();
          await ecrireBilan(dossier, etat);
        } catch (erreur) {
          if (erreur instanceof Incident && ["auth_required", "access_restricted", "rate_limited"].includes(erreur.code)) {
            entreprises.blocage = erreur.code as "auth_required" | "access_restricted" | "rate_limited";
            await sauverEtatSocietes(dossier, entreprises, verifier);
          }
          console.error("Collecte sociétés interrompue.", erreur instanceof Incident ? erreur.code : "Erreur locale.");
        } finally {
          interruption.signal.removeEventListener("abort", fermer);
          await navigateur?.close().catch(() => undefined);
          await nettoyerVerrous();
          actifs.delete(id);
        }
      })().catch(() => console.error("L’arrêt de la collecte sociétés n’a pas pu être enregistré."));
      actifs.set(id, { interruption, fin });
      return { statut: "en_cours" };
    } catch (erreur) {
      await nettoyerVerrous();
      throw erreur;
    }
  }

  const service: ServiceWorkflows = {
    lancer: (arreterApresPremiere, nombrePages) => programmer(undefined, arreterApresPremiere, nombrePages),
    lancerSocietes: (id, reenrichir = false) => suivrePreparation(preparerCollecteSocietes(id, reenrichir)),
    async resultatsSocietes(id) {
      const { dossier } = await trouver(id, racine);
      const etat = await lireEtatSocietes(dossier);
      if (!etat) throw new ErreurWorkflow(404, "societes_introuvables", "Aucune collecte sociétés pour cet essai.");
      return { ...etat, actif: actifs.has(id) };
    },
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
    restaurerRelances,
    async fermer() {
      fermeture = true;
      for (const actif of actifs.values()) actif.interruption.abort();
      await Promise.allSettled([...preparations]);
      for (const actif of actifs.values()) actif.interruption.abort();
      await Promise.allSettled([...actifs.values()].map(({ fin }) => fin));
    },
  };
  return service;
}
