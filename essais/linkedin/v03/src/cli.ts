import { join } from "node:path";
import { parseArgs } from "node:util";
import { Incident, nombrePagesValide, PAGES_RECHERCHE } from "./contrat.ts";
import { navigateurChoisi, PROFIL, VERSION } from "./installation.ts";
import { executer } from "./parcours.ts";
import { ouvrirSessionDediee, URL_CONNEXION } from "./session.ts";
import { compteur, dossierLocal, incidentPour, lireEtat, nouvelEtat, verrouiller } from "./stockage.ts";

const MAX_PAGES = PAGES_RECHERCHE.at(-1);
const AIDE = [
  `P01 · 1 à ${MAX_PAGES} pages de recherche CTO.`,
  "",
  "  npm run crawler -- aide",
  "  npm run crawler -- statut [--dossier run-01]",
  "  npm run crawler -- session --autorise --navigateur CHEMIN",
  `  npm run crawler -- lancer --autorise --navigateur CHEMIN [--dossier run-01] [--pages 1..${MAX_PAGES}] [--arreter-apres-premiere]`,
  "  npm run crawler -- reprendre --autorise --navigateur CHEMIN --id IDENTIFIANT [--dossier run-01]",
  "",
  "L’aide et le statut lisent uniquement des fichiers locaux.",
  "La session ouvre la page de connexion LinkedIn dans un navigateur dédié. La connexion reste manuelle.",
  "Lancer et reprendre ouvrent LinkedIn et exigent l’autorisation déjà établie.",
].join("\n");

async function principal(): Promise<number> {
  const options = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      dossier: { type: "string" },
      navigateur: { type: "string" },
      autorise: { type: "boolean" },
      id: { type: "string" },
      pages: { type: "string" },
      "arreter-apres-premiere": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [commande = "aide", ...autres] = options.positionals;
  if (autres.length > 0) throw new Error("Arguments inattendus. Utilise la commande aide.");
  if (options.values.help || commande === "aide") {
    console.log(AIDE);
    return 0;
  }
  const pages = Number(options.values.pages ?? "1");
  if ((options.values.pages !== undefined && (commande !== "lancer" || String(pages) !== options.values.pages))
    || !nombrePagesValide(pages)) {
    throw new Error(`L’option --pages 1..${MAX_PAGES} est réservée à la commande lancer.`);
  }
  const nom = options.values.dossier ?? "run-01";
  if (!/^run-\d{2,}$/.test(nom)) throw new Error("Nom de dossier attendu : run-01, run-02, etc.");
  const dossier = join(VERSION, nom);
  if (commande === "statut") {
    const etat = await lireEtat(dossier);
    const incident = etat?.incidents.at(-1);
    console.log(JSON.stringify(etat ? {
      dossier: nom,
      identifiant: etat.identifiant,
      statut: etat.statut,
      mesures: compteur(etat),
      dernierIncident: incident ? incidentPour(incident) : null,
    } : { dossier: nom, statut: "pas_execute" }, null, 2));
    return 0;
  }
  if (!["session", "lancer", "reprendre"].includes(commande)) {
    throw new Error("Commande inconnue. Utilise la commande aide.");
  }
  if (!options.values.autorise) {
    throw new Error("L’option --autorise est réservée à une session et à un périmètre déjà autorisés.");
  }
  const executable = await navigateurChoisi(options.values.navigateur);
  const arreterApresPremiere = options.values["arreter-apres-premiere"] === true;
  if (commande !== "lancer" && arreterApresPremiere) {
    throw new Error("L’option --arreter-apres-premiere est réservée à la commande lancer.");
  }
  if (commande !== "reprendre" && options.values.id !== undefined) {
    throw new Error("L’option --id est réservée à la commande reprendre.");
  }

  const interruption = new AbortController();
  const interrompre = () => interruption.abort();
  let verrouPerdu = false;
  const signalerPerte = () => {
    verrouPerdu = true;
    interrompre();
  };
  const verifierVerrou = () => {
    if (verrouPerdu) throw new Error("Verrou perdu. Le dernier point déjà écrit est conservé.");
  };
  process.once("SIGINT", interrompre);
  process.once("SIGTERM", interrompre);
  try {
    if (commande === "session") {
      const { fin, pageConnexionChargee } = await ouvrirSessionDediee(executable, interruption.signal);
      if (!pageConnexionChargee) console.log(`Si la page ne s’affiche pas, ouvre ${URL_CONNEXION} dans cette fenêtre.`);
      console.log("Session dédiée. Termine la connexion manuellement puis ferme ce navigateur.");
      await fin;
      return interruption.signal.aborted ? 130 : 0;
    }
    await dossierLocal(PROFIL, true);
    const libererProfil = await verrouiller(PROFIL, signalerPerte);
    try {
      await dossierLocal(dossier, commande === "lancer");
      const libererRun = await verrouiller(dossier, signalerPerte);
      try {
        const precedent = await lireEtat(dossier);
        if (commande === "lancer" && precedent) {
          throw new Error("Cet essai existe déjà. Reprends son identifiant ou choisis un autre dossier.");
        }
        if (commande === "reprendre" && (!precedent || options.values.id !== precedent.identifiant)) {
          throw new Error("La reprise exige l’identifiant exact donné par statut pour ce dossier.");
        }
        if (precedent?.statut === "bloque" && ["access_restricted", "rate_limited"].includes(precedent.incidents.at(-1)?.code ?? "")) {
          throw new Error("Cet essai s’est arrêté sur une restriction d’accès.");
        }
        const etat = precedent ?? nouvelEtat(pages);
        console.log("Exécution " + etat.identifiant + " dans " + nom + ".");
        return await executer(
          dossier, PROFIL, executable, etat, interruption.signal, arreterApresPremiere, verifierVerrou,
        );
      } finally {
        await libererRun();
      }
    } finally {
      await libererProfil();
    }
  } finally {
    process.removeListener("SIGINT", interrompre);
    process.removeListener("SIGTERM", interrompre);
  }
}

try {
  process.exitCode = await principal();
} catch (erreur) {
  console.error(erreur instanceof Incident ? erreur.code : erreur instanceof Error ? erreur.message : "Erreur inattendue.");
  process.exitCode = 1;
}
