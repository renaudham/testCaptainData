import type { Browser } from "puppeteer-core";
import { ORIGINE } from "./contrat.ts";
import { PROFIL } from "./installation.ts";
import { attendreFermeture, ouvrirNavigateur } from "./navigateur.ts";
import { ErreurWorkflow } from "./service-workflows.ts";
import { dossierLocal, verrouiller } from "./stockage.ts";

export const URL_CONNEXION = ORIGINE + "/login";
const DELAI_CONNEXION_MS = 15_000;

export interface ServiceSession {
  ouvrir(): Promise<boolean>;
  fermer(): Promise<void>;
}

async function ouvrirPageConnexion(navigateur: Browser): Promise<boolean> {
  try {
    const onglets = await navigateur.pages();
    const onglet = onglets.find((page) => page.url() === "about:blank") ?? await navigateur.newPage();
    await onglet.bringToFront();
    const reponse = await onglet.goto(URL_CONNEXION, { waitUntil: "domcontentloaded", timeout: DELAI_CONNEXION_MS });
    return reponse?.ok() ?? false;
  } catch {
    // Garder le navigateur ouvert pour que l’utilisateur puisse ouvrir la page lui-même.
    return false;
  }
}

export async function ouvrirSessionDediee(
  executable: string,
  signal: AbortSignal,
): Promise<{ fin: Promise<void>; pageConnexionChargee: boolean }> {
  let navigateur: Browser | undefined;
  let verrouPerdu = false;
  const fermer = () => {
    void navigateur?.close().catch(() => console.error("Le navigateur dédié n’a pas pu être fermé."));
  };

  await dossierLocal(PROFIL, true).catch(() => {
    throw new ErreurWorkflow(409, "profil_inaccessible", "Le profil navigateur dédié est inaccessible.");
  });
  const liberer = await verrouiller(PROFIL, () => {
    verrouPerdu = true;
    fermer();
  }).catch(() => {
    throw new ErreurWorkflow(409, "dossier_verrouille", "Le profil dédié est déjà utilisé ou inaccessible.");
  });
  const verifierOuverture = () => {
    if (signal.aborted) throw new ErreurWorkflow(503, "serveur_en_fermeture", "Le serveur est en cours de fermeture.");
    if (verrouPerdu) throw new ErreurWorkflow(409, "dossier_verrouille", "Le verrou du profil dédié a été perdu.");
  };
  try {
    verifierOuverture();
    navigateur = await ouvrirNavigateur(executable, PROFIL, false).catch(() => {
      throw new ErreurWorkflow(503, "navigateur_indisponible", "Le navigateur dédié n’a pas pu démarrer.");
    });
  } catch (erreur) {
    await liberer();
    throw erreur;
  }

  signal.addEventListener("abort", fermer, { once: true });
  const fin = attendreFermeture(navigateur).finally(async () => {
    signal.removeEventListener("abort", fermer);
    await liberer().catch(() => console.error("Le verrou du profil dédié n’a pas pu être libéré immédiatement."));
  });
  let pageConnexionChargee: boolean;
  try {
    verifierOuverture();
    pageConnexionChargee = await ouvrirPageConnexion(navigateur);
    verifierOuverture();
    if (!navigateur.connected) {
      throw new ErreurWorkflow(503, "navigateur_indisponible", "Le navigateur dédié a été fermé avant la fin de l’ouverture.");
    }
  } catch (erreur) {
    fermer();
    await fin;
    throw erreur;
  }
  return { fin, pageConnexionChargee };
}

export function creerServiceSession(executable: string): ServiceSession {
  let session: { interruption: AbortController; fin: Promise<void> } | undefined;
  let fermeture = false;
  return {
    async ouvrir() {
      if (fermeture) throw new ErreurWorkflow(503, "serveur_en_fermeture", "Le serveur est en cours de fermeture.");
      if (session) throw new ErreurWorkflow(409, "session_deja_ouverte", "Ferme d’abord le navigateur dédié.");

      const interruption = new AbortController();
      const ouverture = ouvrirSessionDediee(executable, interruption.signal);
      const fin = ouverture.then((ouverte) => ouverte.fin, () => undefined).finally(() => { session = undefined; });
      session = { interruption, fin };
      return (await ouverture).pageConnexionChargee;
    },
    async fermer() {
      fermeture = true;
      session?.interruption.abort();
      await session?.fin;
    },
  };
}
