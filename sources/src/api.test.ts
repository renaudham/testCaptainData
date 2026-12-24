import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { TestContext } from "node:test";
import verrou from "proper-lockfile";
import { creerApi } from "./api.ts";
import { fusionnerPages, Incident, REQUETE, traitementComplet, urlRecherchePage } from "./contrat.ts";
import type { NombrePages, Profil, RecherchePage } from "./contrat.ts";
import type { Browser, Page } from "puppeteer-core";
import { executer } from "./parcours.ts";
import { creerServiceWorkflows, ErreurWorkflow } from "./service-workflows.ts";
import type { ServiceWorkflows } from "./service-workflows.ts";
import { compteur, lireEtat, nouvelEtat, resultatsPour, sauverEtat } from "./stockage.ts";

const BASE = "/api/v1/workflows";
const SESSION = "/api/v1/session";

test("les routes sociétés transmettent l'identifiant et protègent le corps", async () => {
  const id = nouvelEtat().identifiant;
  const appels: string[] = [];
  const service: ServiceWorkflows = {
    lancer: async () => { throw new Error("inutilisé"); },
    statut: async () => { throw new Error("inutilisé"); },
    resultats: async () => { throw new Error("inutilisé"); },
    reprendre: async () => { throw new Error("inutilisé"); },
    lancerSocietes: async (valeur) => { appels.push(valeur); return { statut: "en_cours" }; },
    resultatsSocietes: async (valeur) => { appels.push(valeur); return { societes: [], actif: false }; },
    fermer: async () => {},
  };
  const api = creerApi(service, true);
  try {
    const chemin = `${BASE}/${id}/companies`;
    assert.equal((await api.inject({ method: "POST", url: chemin, payload: { inconnu: 1 } })).statusCode, 400);
    assert.equal((await api.inject({ method: "POST", url: chemin, payload: {} })).statusCode, 202);
    const resultat = await api.inject({ method: "GET", url: chemin });
    assert.equal(resultat.statusCode, 200);
    assert.deepEqual(resultat.json().societes, []);
    assert.deepEqual(appels, [id, id]);
  } finally { await api.close(); }
});

async function preparerEssai(t: TestContext) {
  const racine = await mkdtemp(join(tmpdir(), "captain-data-429-"));
  const dossier = join(racine, "run-01");
  await mkdir(dossier);
  t.after(async () => {
    for (const nom of ["etat.json", "resultats.json", "bilan.md", "bilan.html", "etat-societes.json", "bilan-societes.html"]) {
      await unlink(join(dossier, nom)).catch(() => undefined);
    }
    for (const nom of ["bilans.md", "bilans.html", "dernier-run.js"]) {
      await unlink(join(racine, nom)).catch(() => undefined);
    }
    await rmdir(dossier);
    await rmdir(racine);
  });
  const etat = nouvelEtat();
  const cibles = [1, 2, 3].map((rang) => ({
    numeroPage: 1 as const, rang, urlProfil: "https://www.linkedin.com/in/fixture-" + rang + "/",
  }));
  etat.recherche = fusionnerPages([{
    numeroPage: 1, liens: cibles, doublonsCartes: 0, pageSuivanteProposee: false, aucunResultatAffiche: false,
  }], 1);
  etat.fiches = cibles.map((cible) => ({ cible, statut: "a_traiter" }));
  return { racine, dossier, etat };
}

test("un état illisible ne masque pas un workflow valide et le diagnostic reste générique", async (t) => {
  const { racine, dossier } = await preparerEssai(t);
  const dossierValide = join(racine, "run-02");
  await mkdir(dossierValide);
  const etat = nouvelEtat();
  await sauverEtat(dossierValide, etat);
  const cheminInvalide = join(dossier, "etat.json");
  const contenuInvalide = "contenu fixture invalide";
  await writeFile(cheminInvalide, contenuInvalide);
  const diagnostic = t.mock.method(console, "error", () => {});
  const api = creerApi(creerServiceWorkflows(undefined, racine));
  try {
    const url = `${BASE}/${etat.identifiant}`;
    const statut = await api.inject({ method: "GET", url });
    assert.equal(statut.statusCode, 200);
    assert.equal(statut.json().workflowId, etat.identifiant);
    assert.equal((await api.inject({ method: "GET", url: url + "/results" })).statusCode, 200);
    const urlInconnue = `${BASE}/${nouvelEtat().identifiant}`;
    const incomplet = await api.inject({ method: "GET", url: urlInconnue });
    assert.equal(incomplet.statusCode, 500);
    assert.deepEqual(incomplet.json(), {
      code: "etat_workflow_illisible", message: "La recherche du workflow est incomplète.",
    });
    assert.ok(diagnostic.mock.callCount() > 0);
    for (const appel of diagnostic.mock.calls) {
      assert.deepEqual(appel.arguments, ["Un état de workflow n’a pas pu être lu."]);
    }
    assert.equal(await readFile(cheminInvalide, "utf8"), contenuInvalide);
    await unlink(cheminInvalide);
    assert.equal((await api.inject({ method: "GET", url: urlInconnue })).statusCode, 404);
  } finally {
    await api.close();
    await unlink(join(dossierValide, "etat.json"));
    await rmdir(dossierValide);
  }
});

test("la fermeture attend une préparation sociétés et libère ses verrous sans ouvrir le navigateur", { timeout: 5000 }, async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  await sauverEtat(dossier, etat);
  const verrouEnCours = Promise.withResolvers<void>();
  const poursuivre = Promise.withResolvers<void>();
  const deverrouilles: string[] = [];
  t.mock.method(verrou, "lock", async (chemin: string) => {
    if (chemin === dossier) {
      verrouEnCours.resolve();
      await poursuivre.promise;
    }
    return async () => { deverrouilles.push(chemin); };
  });
  let ouvertures = 0;
  const service = creerServiceWorkflows("inutilise", racine, {
    profil: racine,
    ouvrirSocietes: async () => { ouvertures++; return { async close() {} } as Browser; },
  });
  const lancement = service.lancerSocietes!(etat.identifiant);
  const refus = assert.rejects(lancement, { statut: 503, code: "collecte_desactivee" });
  await verrouEnCours.promise;
  const fermeture = service.fermer();
  try {
    const terminee = await Promise.race([fermeture.then(() => true), new Promise<boolean>((resolve) => setImmediate(() => resolve(false)))]);
    assert.equal(terminee, false);
  } finally {
    poursuivre.resolve();
    await fermeture;
  }
  await refus;
  assert.equal(ouvertures, 0);
  assert.deepEqual(deverrouilles, [dossier, racine]);
  await assert.rejects(readFile(join(dossier, "etat-societes.json")), { code: "ENOENT" });
});

test("le workflow sociétés devient inactif et libère le profil même si le verrou du run échoue", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  await sauverEtat(dossier, etat);
  const urlSociete = "https://www.linkedin.com/company/fixture/";
  await writeFile(join(dossier, "etat-societes.json"), JSON.stringify({
    societes: [{ cle: urlSociete, urlSource: urlSociete, urlFinale: null, statut: "a_traiter", profil: null, contacts: [] }],
  }));
  const deverrouilles: string[] = [];
  t.mock.method(verrou, "lock", async (chemin: string) => async () => {
    if (chemin === dossier || chemin === racine) deverrouilles.push(chemin);
    if (chemin === dossier) throw new Error("Détail privé de la fixture");
  });
  const diagnostic = t.mock.method(console, "error", () => {});
  const navigateur = Promise.withResolvers<Browser>();
  let ferme = false;
  let lectures = 0;
  const service = creerServiceWorkflows("inutilise", racine, {
    profil: racine,
    ouvrirSocietes: async () => navigateur.promise,
    lireSociete: async () => { lectures++; throw new Error("Lecture inattendue"); },
  });
  await service.lancerSocietes!(etat.identifiant);
  assert.equal((await service.statut(etat.identifiant)).actif, true);
  const fermeture = service.fermer();
  navigateur.resolve({ async close() { ferme = true; } } as Browser);
  await fermeture;
  assert.equal(ferme, true);
  assert.equal(lectures, 0);
  assert.equal((await service.statut(etat.identifiant)).actif, false);
  assert.deepEqual(deverrouilles, [dossier, racine]);
  assert.ok(diagnostic.mock.calls.some((appel) => appel.arguments[0] === "Un verrou de la collecte sociétés n’a pas pu être libéré immédiatement."));
});

test("un 429 planifie une reprise durable respectant Retry-After et conserve les fiches", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  const controleur = new AbortController();
  let appels = 0;
  const avant = Date.now();
  const code = await executer(dossier, racine, "inutilise", etat, controleur.signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("Recherche déjà lue"),
    lireProfil: async () => {
      appels++;
      setTimeout(() => controleur.abort(), 50);
      throw new Incident("rate_limited", "profil", { statutHttp: 429, typeRequete: "fetch", retryApresMs: 120_000 });
    },
  });
  assert.equal(code, 130);
  assert.equal(appels, 1);
  const sauvegarde = await lireEtat(dossier);
  assert.ok(sauvegarde?.relance);
  assert.equal(sauvegarde.relance.tentatives, 1);
  assert.ok(Date.parse(sauvegarde.relance.prochaine) >= avant + 120_000);
  assert.equal(sauvegarde.fiches[0].statut, "a_traiter");
  assert.equal(sauvegarde.fiches[0].tentatives, undefined);
});

test("au redémarrage une relance enregistrée attend son échéance et conserve le workflow", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  const profil = await mkdtemp(join(tmpdir(), "captain-data-profil-"));
  t.after(() => rmdir(profil));
  const echeance = Date.now() + 1200;
  etat.statut = "partiel";
  etat.relance = { tentatives: 1, prochaine: new Date(echeance).toISOString(), etape: "profil", rang: 1, numeroPage: 1 };
  await sauverEtat(dossier, etat);
  let ouvert = 0;
  const lancer: typeof executer = (dossier, profil, executable, etat, signal, arreter, verifier) => executer(dossier, profil, executable, etat, signal, arreter, verifier, {
    ouvrirNavigateur: async () => { ouvert++; return { async close() {} } as Browser; },
    lireRecherche: async () => assert.fail("Recherche déjà lue"),
    lireProfil: async () => ({ nom: "Fixture locale", intitule: null, localisation: null, employeurActuel: null }),
  });
  const premier = creerServiceWorkflows("local", racine, { profil, executer: lancer });
  const attente = premier.restaurerRelances!();
  await new Promise((resolve) => setTimeout(resolve, 100));
  assert.equal(ouvert, 0);
  await premier.fermer();
  await attente;
  assert.equal(ouvert, 0);
  assert.ok((await lireEtat(dossier))?.relance);
  const second = creerServiceWorkflows("local", racine, { profil, executer: lancer });
  await second.restaurerRelances!();
  assert.equal(ouvert, 1);
  assert.ok(Date.now() >= echeance);
  const resultat = await lireEtat(dossier);
  assert.equal(resultat?.identifiant, etat.identifiant);
  assert.equal(resultat?.statut, "termine");
  await second.fermer();
});

test("le plafond de six relances arrête le workflow sans nouvelle attente", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  etat.relance = { tentatives: 6, prochaine: new Date(0).toISOString(), etape: "profil", rang: 1, numeroPage: 1 };
  let appels = 0;
  const code = await executer(dossier, racine, "inutilise", etat, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("Recherche déjà lue"),
    lireProfil: async () => {
      appels++;
      throw new Incident("rate_limited", "profil", { statutHttp: 429, typeRequete: "xhr" });
    },
  });
  assert.equal(code, 2);
  assert.equal(appels, 1);
  const sauvegarde = await lireEtat(dossier);
  assert.equal(sauvegarde?.relance, undefined);
  assert.equal(sauvegarde?.fiches[0].statut, "a_traiter");
});

test("une fiche relancée une fois puis bloquée par HTTP 429 conserve les résultats et interdit la reprise", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  const rangsAppeles: number[] = [];
  let ferme = false;
  const navigateurLocal = { async close() { ferme = true; } } as Browser;
  const code = await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => navigateurLocal,
    lireRecherche: async () => assert.fail("La page déjà sauvegardée ne doit pas être relue."),
    lireProfil: async (_navigateur, cible) => {
      rangsAppeles.push(cible.rang);
      if (cible.rang === 1) return { nom: "Fixture locale", intitule: null, localisation: null, employeurActuel: null };
      if (rangsAppeles.length === 2) throw new Incident("temporarily_unavailable", "profil");
      throw new Incident("access_restricted", "profil", { statutHttp: 429, typeRequete: "fetch" });
    },
  });
  assert.equal(code, 2);
  assert.equal(ferme, true);
  assert.deepEqual(rangsAppeles, [1, 2, 2]);
  const sauvegarde = await lireEtat(dossier);
  assert.equal(sauvegarde?.statut, "bloque");
  assert.equal(sauvegarde?.fiches[0].statut, "lue");
  assert.equal(sauvegarde?.fiches[1].tentatives, 1);
  assert.equal(sauvegarde?.fiches[2].tentatives, undefined);
  assert.deepEqual(sauvegarde?.incidents.map(({ code, tentativeFiche }) => [code, tentativeFiche]), [
    ["temporarily_unavailable", 1], ["access_restricted", 1],
  ]);
  assert.match(await readFile(join(dossier, "bilan.md"), "utf8"), /HTTP 429 \(fetch\)/);
  assert.match(await readFile(join(dossier, "bilan.html"), "utf8"), /HTTP 429 · fetch/);

  const api = creerApi(creerServiceWorkflows("executable-inutilise", racine), true);
  t.after(() => api.close());
  const adresse = BASE + "/" + etat.identifiant;
  const suivi = await api.inject({ url: adresse });
  assert.equal(suivi.statusCode, 200);
  const resume = suivi.json();
  assert.equal(resume.statut, "bloque");
  assert.equal(resume.tentatives, 2);
  assert.equal(resume.mesures.tentativesFiches, 2);
  assert.equal(resume.mesures.relancesFiches, 0);
  assert.equal(resume.dernierIncident.statutHttp, 429);
  assert.equal(resume.dernierIncident.typeRequete, "fetch");
  const resultat = await api.inject({ url: adresse + "/results" });
  assert.equal(resultat.statusCode, 200);
  assert.equal(resultat.json().details.length, 1);
  assert.equal(resultat.json().incidents.at(-1).statutHttp, 429);
  const reprise = await api.inject({ method: "POST", url: adresse + "/resume", payload: {} });
  assert.equal(reprise.statusCode, 409);
  assert.equal(reprise.json().code, "acces_restreint");
});

test("un HTTP 429 sur une sous-page conserve la fiche principale sans lancer la suivante", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  const rangsAppeles: number[] = [];
  const code = await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("La page déjà sauvegardée ne doit pas être relue."),
    lireProfil: async (_navigateur, cible) => {
      rangsAppeles.push(cible.rang);
      const restriction = new Incident("access_restricted", "profil", { statutHttp: 429, typeRequete: "document" });
      restriction.profilPartiel = { nom: "Fiche principale", intitule: null, localisation: null, employeurActuel: null };
      throw restriction;
    },
  });
  assert.equal(code, 2);
  assert.deepEqual(rangsAppeles, [1]);
  const sauvegarde = await lireEtat(dossier);
  assert.equal(sauvegarde?.statut, "bloque");
  assert.equal(sauvegarde?.fiches[0].statut, "lue");
  assert.equal(sauvegarde?.fiches[1].statut, "a_traiter");
  assert.equal(sauvegarde?.incidents.at(-1)?.statutHttp, 429);

  const api = creerApi(creerServiceWorkflows("executable-inutilise", racine), true);
  t.after(() => api.close());
  const adresse = BASE + "/" + etat.identifiant;
  const resultat = await api.inject({ url: adresse + "/results" });
  assert.equal(resultat.statusCode, 200);
  assert.equal(resultat.json().details[0].nom, "Fiche principale");
  const reprise = await api.inject({ method: "POST", url: adresse + "/resume", payload: {} });
  assert.equal(reprise.statusCode, 409);
  assert.equal(reprise.json().code, "acces_restreint");
});

test("une session expirée conserve la fiche partielle et arrête les lectures suivantes", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  const rangsAppeles: number[] = [];
  const resultat = await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("La recherche est déjà enregistrée."),
    lireProfil: async (_navigateur, cible) => {
      rangsAppeles.push(cible.rang);
      const incident = new Incident("auth_required", "profil");
      incident.profilPartiel = { nom: "Fiche partielle", intitule: null, localisation: null, employeurActuel: null };
      throw incident;
    },
  });
  assert.equal(resultat, 2);
  assert.deepEqual(rangsAppeles, [1]);
  const sauvegarde = await lireEtat(dossier);
  assert.equal(sauvegarde?.statut, "bloque");
  assert.equal(sauvegarde?.fiches[0].statut, "lue");
  assert.equal(sauvegarde?.fiches[1].statut, "a_traiter");
  assert.equal(sauvegarde?.incidents.at(-1)?.code, "auth_required");
  assert.equal(resultatsPour(sauvegarde!).details[0].nom, "Fiche partielle");
});

test("après expiration la reprise conserve la fiche et ne relance que la rubrique en attente", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  const partiel = { nom: "Fiche partielle", intitule: null, localisation: null, employeurActuel: null };
  let lectures = 0;
  const operations = {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("Recherche déjà enregistrée."),
    lireProfil: async (_navigateur: Browser, cible: typeof etat.fiches[number]["cible"],
      reprise?: { profil: Profil; rubriquesEnAttente: ("experiences" | "competences")[] }) => {
      lectures++;
      if (cible.rang === 1 && !reprise) {
        const incident = new Incident("auth_required", "profil");
        incident.profilPartiel = partiel;
        incident.rubriquesEnAttente = ["competences"];
        throw incident;
      }
      if (cible.rang === 1) {
        assert.deepEqual(reprise?.rubriquesEnAttente, ["competences"]);
        assert.equal(reprise?.profil.nom, partiel.nom);
        return { ...partiel, competences: ["TypeScript"] };
      }
      return { ...partiel, nom: "Autre fiche" };
    },
  };
  await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, operations);
  const sauvegarde = await lireEtat(dossier);
  assert.ok(sauvegarde);
  assert.equal(sauvegarde.statut, "bloque");
  assert.equal(traitementComplet(sauvegarde), false);
  assert.deepEqual(sauvegarde.fiches[0].statut === "lue" ? sauvegarde.fiches[0].rubriquesEnAttente : null, ["competences"]);
  await executer(dossier, racine, "executable-inutilise", sauvegarde, new AbortController().signal, false, () => {}, operations);
  const fini = await lireEtat(dossier);
  assert.ok(fini);
  assert.equal(fini.statut, "termine");
  assert.equal(fini.fiches[0].tentatives, 1);
  assert.equal(fini.fiches[0].statut, "lue");
  assert.deepEqual(fini.fiches[0].statut === "lue" ? fini.fiches[0].profil.competences : null, ["TypeScript"]);
  assert.equal(lectures, 4);
});

test("des expirations avant la fiche ne consomment pas ses tentatives techniques", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  let erreurs = 0;
  const operations = {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("Recherche déjà enregistrée."),
    lireProfil: async () => {
      if (erreurs++ < 2) throw new Incident("auth_required", "profil");
      return { nom: "Fiche", intitule: null, localisation: null, employeurActuel: null };
    },
  };
  await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, operations);
  await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, operations);
  assert.equal(etat.fiches[0].tentatives, undefined);
  await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, operations);
  assert.equal(etat.statut, "termine");
  assert.equal(etat.fiches[0].tentatives, 1);
});

test("une fiche partielle reste durable si sa reprise est temporairement indisponible", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  etat.relance = { tentatives: 6, prochaine: new Date(0).toISOString(), etape: "profil", rang: 1, numeroPage: 1 };
  etat.fiches[0] = {
    cible: etat.fiches[0].cible, statut: "lue", tentatives: 1,
    profil: { nom: "Fiche partielle", intitule: null, localisation: null, employeurActuel: null },
    rubriquesEnAttente: ["competences"],
  };
  let lectures = 0;
  await executer(dossier, racine, "executable-inutilise", etat, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("Recherche déjà enregistrée."),
    lireProfil: async () => { lectures++; throw new Incident("temporarily_unavailable", "profil"); },
  });
  const sauvegarde = await lireEtat(dossier);
  assert.ok(sauvegarde);
  assert.equal(lectures, 1);
  assert.equal(sauvegarde.statut, "partiel");
  assert.equal(sauvegarde.fiches[0].statut, "lue");
  assert.deepEqual(sauvegarde.fiches[0].statut === "lue" ? sauvegarde.fiches[0].rubriquesEnAttente : null, ["competences"]);
  assert.equal(sauvegarde.fiches[0].tentatives, 1);
});

test("une erreur temporaire de sous-page conserve le profil partiel et sa rubrique", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  etat.relance = { tentatives: 6, prochaine: new Date(0).toISOString(), etape: "profil", rang: 1, numeroPage: 1 };
  await executer(dossier, racine, "inutilise", etat, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("Recherche déjà lue"),
    lireProfil: async () => {
      const incident = new Incident("temporarily_unavailable", "profil");
      incident.profilPartiel = { nom: "Fiche", intitule: null, localisation: null, employeurActuel: null };
      incident.rubriquesEnAttente = ["competences"];
      throw incident;
    },
  });
  const sauvegarde = await lireEtat(dossier);
  const fiche = sauvegarde?.fiches[0];
  assert.equal(fiche?.statut, "lue");
  assert.deepEqual(fiche?.statut === "lue" ? fiche.rubriquesEnAttente : null, ["competences"]);
});

test("une reprise respecte le plafond enregistré et ignore les fiches durables", async (t) => {
  const { racine, dossier, etat } = await preparerEssai(t);
  etat.tentatives = 1;
  etat.fiches[0].tentatives = 1;
  etat.fiches[1].tentatives = 2;
  etat.fiches[2] = {
    cible: etat.fiches[2].cible, statut: "lue", tentatives: 1,
    profil: { nom: "Fixture locale", intitule: null, localisation: null, employeurActuel: null },
  };
  await sauverEtat(dossier, etat);
  const checkpoint = await lireEtat(dossier);
  assert.ok(checkpoint);
  const rangsAppeles: number[] = [];
  const code = await executer(dossier, racine, "executable-inutilise", checkpoint, new AbortController().signal, false, () => {}, {
    ouvrirNavigateur: async () => ({ async close() {} }) as Browser,
    lireRecherche: async () => assert.fail("La page déjà sauvegardée ne doit pas être relue."),
    lireProfil: async (_navigateur, cible) => {
      rangsAppeles.push(cible.rang);
      throw new Incident("unavailable", "profil");
    },
  });
  assert.equal(code, 2);
  assert.deepEqual(rangsAppeles, [1]);
  const sauvegarde = await lireEtat(dossier);
  assert.equal(sauvegarde?.tentatives, 2);
  assert.deepEqual(sauvegarde?.fiches.map(({ statut, tentatives }) => [statut, tentatives]), [
    ["indisponible", 2], ["indisponible", 2], ["lue", 1],
  ]);
  assert.deepEqual(sauvegarde?.incidents.map(({ code, tentativeFiche }) => [code, tentativeFiche]), [
    ["unavailable", 2], ["attempts_exhausted", 2],
  ]);
});

test("un 429 XHR en recherche arrête avant tout traitement de fiche", async (t) => {
  const { racine, dossier } = await preparerEssai(t);
  const etat = nouvelEtat(2);
  const cadrePrincipal = {};
  const reponses = new EventEmitter();
  const onglet = Object.assign(reponses, {
    mainFrame: () => cadrePrincipal,
    close: async () => {},
  }) as unknown as Page;
  const navigateurLocal = { async newPage() { return onglet; }, async close() {} } as Browser;
  const controleur = new AbortController();
  const resultat = await executer(dossier, racine, "executable-inutilise", etat, controleur.signal, false, () => {}, {
    ouvrirNavigateur: async () => navigateurLocal,
    lireRecherche: async (_page, numeroPage) => {
      assert.equal(numeroPage, 1);
      reponses.emit("response", {
        status: () => 429,
        headers: () => ({}),
        url: () => "https://www.linkedin.com/__fixture_locale",
        request: () => ({ resourceType: () => "xhr", frame: () => cadrePrincipal }),
      });
      setTimeout(() => controleur.abort(), 50);
      return { numeroPage, liens: [], doublonsCartes: 0, pageSuivanteProposee: false, aucunResultatAffiche: true };
    },
    lireProfil: async () => assert.fail("Aucune fiche ne doit être ouverte après la limitation."),
  });
  assert.equal(resultat, 130);
  const sauvegarde = await lireEtat(dossier);
  assert.equal(sauvegarde?.statut, "echec");
  assert.equal(sauvegarde?.recherche, null);
  assert.deepEqual(sauvegarde?.fiches, []);
  assert.ok(sauvegarde?.incidents[0]);
  const { etape, numeroPage, statutHttp, typeRequete } = sauvegarde.incidents[0];
  assert.deepEqual({ etape, numeroPage, statutHttp, typeRequete }, {
    etape: "recherche", numeroPage: 1, statutHttp: 429, typeRequete: "xhr",
  });
});

test("refuse collecte et entrées imprévues dans la configuration par défaut", async (t) => {
  const api = creerApi(creerServiceWorkflows());
  t.after(() => api.close());
  const accueil = await api.inject({ url: "/" });
  assert.equal(accueil.statusCode, 200);
  assert.equal(accueil.json().collecte, "desactivee");
  assert.equal(accueil.json().session, "navigateur_non_configure");
  assert.equal(accueil.json().routes.ouvrirSession, "POST " + SESSION);
  assert.equal(accueil.json().routes.lancer, "POST " + BASE);
  const sessionNonConfiguree = await api.inject({ method: "POST", url: SESSION, payload: {} });
  assert.equal(sessionNonConfiguree.statusCode, 503);
  assert.equal(sessionNonConfiguree.json().code, "navigateur_non_configure");
  const bonneDemande = { keywords: "CTO", pages: 1 };
  const demande = await api.inject({ method: "POST", url: BASE, payload: bonneDemande });
  assert.equal(demande.statusCode, 503);
  assert.equal(demande.json().code, "collecte_desactivee");
  const demandeDeuxPages = await api.inject({ method: "POST", url: BASE, payload: { ...bonneDemande, pages: 2 } });
  assert.equal(demandeDeuxPages.statusCode, 503);
  const demandeDixPages = await api.inject({
    method: "POST", url: BASE, payload: { ...bonneDemande, pages: 10, arreterApresPremiere: false },
  });
  assert.equal(demandeDixPages.statusCode, 503);
  assert.equal(demandeDixPages.json().code, "collecte_desactivee");
  for (const payload of [
    { ...bonneDemande, pages: 0 },
    { ...bonneDemande, pages: 11 },
    { ...bonneDemande, pages: 2.5 },
    { ...bonneDemande, pages: "1" },
    { ...bonneDemande, keywords: "autre" },
    { ...bonneDemande, url: "https://example.test/" },
  ]) {
    const reponse = await api.inject({ method: "POST", url: BASE, payload });
    assert.equal(reponse.statusCode, 400);
  }
  const autreHote = await api.inject({
    method: "POST", url: BASE, headers: { host: "example.test" }, payload: bonneDemande,
  });
  assert.equal(autreHote.statusCode, 403);
  const origineNavigateur = await api.inject({
    method: "POST", url: BASE, headers: { origin: "https://example.test" }, payload: bonneDemande,
  });
  assert.equal(origineNavigateur.statusCode, 403);
  const typeInattendu = await api.inject({
    method: "POST", url: BASE, headers: { "content-type": "text/plain" }, payload: JSON.stringify(bonneDemande),
  });
  assert.equal(typeInattendu.statusCode, 415);
  const repriseDesactivee = await api.inject({
    method: "POST", url: BASE + "/" + nouvelEtat().identifiant + "/resume", payload: {},
  });
  assert.equal(repriseDesactivee.statusCode, 503);
});

test("ouvre la session locale par Postman sans activer la collecte", async () => {
  let ouverte = false;
  let pageConnexionChargee = true;
  const api = creerApi(creerServiceWorkflows(), false, {
    async ouvrir() {
      assert.equal(ouverte, false);
      ouverte = true;
      return pageConnexionChargee;
    },
    async fermer() { ouverte = false; },
  });
  try {
    const accueil = await api.inject({ url: "/" });
    assert.equal(accueil.json().session, "disponible");
    const requete = { method: "POST" as const, url: SESSION, payload: {} };
    const corpsInvalide = await api.inject({ ...requete, payload: { url: "https://example.test/" } });
    assert.equal(corpsInvalide.statusCode, 400);
    const autreHote = await api.inject({ ...requete, headers: { host: "example.test" } });
    assert.equal(autreHote.statusCode, 403);
    const origineNavigateur = await api.inject({ ...requete, headers: { origin: "https://example.test" } });
    assert.equal(origineNavigateur.statusCode, 403);
    assert.equal(ouverte, false);

    const ouverture = await api.inject(requete);
    assert.equal(ouverture.statusCode, 202);
    assert.equal(ouverture.json().statut, "ouverte");
    assert.equal(ouverture.json().pageConnexionChargee, true);
    assert.equal(ouverte, true);
    const collecte = await api.inject({ method: "POST", url: BASE, payload: { keywords: "CTO", pages: 1 } });
    assert.equal(collecte.statusCode, 503);
    assert.equal(collecte.json().code, "collecte_desactivee");

    // Imiter la fermeture manuelle avant une seconde ouverture de session.
    ouverte = false;
    pageConnexionChargee = false;
    const ouvertureSansPage = await api.inject(requete);
    assert.equal(ouvertureSansPage.statusCode, 202);
    assert.equal(ouvertureSansPage.json().pageConnexionChargee, false);
    assert.match(ouvertureSansPage.json().message, /https:\/\/www\.linkedin\.com\/login/);
    assert.equal(ouverte, true);
  } finally {
    await api.close();
  }
  assert.equal(ouverte, false);
});

test("transmet le même identifiant et sert un JSON vide sans moteur navigateur", async (t) => {
  const etat = nouvelEtat();
  const id = etat.identifiant;
  const resume = {
    workflowId: id,
    statut: etat.statut,
    actif: true,
    actualiseLe: etat.actualiseLe,
    dureeMs: etat.dureeMs,
    tentatives: etat.tentatives,
    relance: null,
    mesures: compteur(etat),
    dernierIncident: null,
  };
  const appels: string[] = [];
  const lire = (identifiant: string) => {
    if (identifiant !== id) throw new ErreurWorkflow(404, "workflow_introuvable", "Identifiant inconnu.");
    return resume;
  };
  const inerte: ServiceWorkflows = {
    async lancer(arreterApresPremiere, pages) {
      appels.push("lancer:" + pages + ":" + String(arreterApresPremiere));
      return resume;
    },
    async statut(identifiant) { return lire(identifiant); },
    async resultats(identifiant) {
      lire(identifiant);
      return { ...resultatsPour(etat), isFinal: false };
    },
    async reprendre(identifiant) {
      appels.push("reprendre:" + identifiant);
      return lire(identifiant);
    },
    async fermer() {},
  };

  const api = creerApi(inerte);
  t.after(() => api.close());
  const creation = await api.inject({
    method: "POST", url: BASE, payload: { keywords: "CTO", pages: 1, arreterApresPremiere: true },
  });
  const statusUrl = BASE + "/" + id;
  assert.equal(creation.statusCode, 202);
  assert.equal(creation.headers.location, statusUrl);
  assert.equal(creation.json().workflowId, id);
  assert.equal(creation.json().statusUrl, statusUrl);
  const suivi = await api.inject({ url: statusUrl });
  assert.equal(suivi.statusCode, 200);
  assert.equal(suivi.json().workflowId, id);
  const resultats = await api.inject({ url: statusUrl + "/results" });
  assert.equal(resultats.statusCode, 200);
  assert.match(String(resultats.headers["content-type"]), /^application\/json/);
  assert.equal(resultats.json().identifiant, id);
  assert.equal(resultats.json().isFinal, false);
  assert.deepEqual(resultats.json().details, []);
  const reprise = await api.inject({ method: "POST", url: statusUrl + "/resume", payload: {} });
  assert.equal(reprise.statusCode, 202);
  assert.equal(reprise.json().workflowId, id);
  const lancementContinu = await api.inject({
    method: "POST", url: BASE, payload: { keywords: "CTO", pages: 5, arreterApresPremiere: false },
  });
  assert.equal(lancementContinu.statusCode, 202);
  assert.deepEqual(appels, ["lancer:1:true", "reprendre:" + id, "lancer:5:false"]);
  const inconnu = await api.inject({ url: BASE + "/" + nouvelEtat().identifiant });
  assert.equal(inconnu.statusCode, 404);
  const invalide = await api.inject({ url: BASE + "/hors-format" });
  assert.equal(invalide.statusCode, 400);
});

test("la reprise paginée conserve la première provenance et les anciennes fiches", async (t) => {
  const dossier = await mkdtemp(join(tmpdir(), "captain-data-etat-"));
  t.after(async () => {
    await unlink(join(dossier, "etat.json"));
    await rmdir(dossier);
  });
  const url = (suffixe: string) => "https://www.linkedin.com/in/" + suffixe + "/";
  const page = (numeroPage: NombrePages, suffixes: string[]): RecherchePage => ({
    numeroPage,
    liens: suffixes.map((suffixe, index) => ({ numeroPage, urlProfil: url(suffixe), rang: index + 1 })),
    doublonsCartes: 0,
    pageSuivanteProposee: numeroPage === 1,
    aucunResultatAffiche: false,
  });
  const premiere = page(1, ["profil-a", "profil-b"]);
  const deuxieme = page(2, ["profil-a", "profil-c"]);
  const profil = { nom: "Exemple", intitule: null, employeurActuel: null, localisation: null };
  const etat = nouvelEtat(2);
  etat.recherche = fusionnerPages([premiere], 2);
  etat.fiches = etat.recherche.cibles.map((cible) => ({ cible, statut: "lue", profil, tentatives: 1 }));
  await sauverEtat(dossier, etat);

  const repris = await lireEtat(dossier);
  assert.ok(repris?.recherche?.pages);
  assert.equal(traitementComplet(repris), false);
  assert.equal(compteur(repris).pagesLues, 1);
  repris.recherche = fusionnerPages([...repris.recherche.pages, deuxieme], 2);
  const enrichi = {
    ...profil,
    ville: "Paris",
    region: "Île-de-France",
    pays: "France",
    experiences: [{ poste: "Ingénierie", employeur: null, periode: "2024 – présent", cleInterne: "Non exportée" }],
    formations: [{ etablissement: "École Exemple", diplomeDomaine: null, periode: "2017", cleInterne: "Non exportée" }],
    competences: ["Architecture"],
  };
  repris.fiches.push(...repris.recherche.cibles.slice(repris.fiches.length)
    .map((cible) => ({ cible, statut: "lue" as const, profil: enrichi, tentatives: 1 })));
  repris.statut = "termine";
  await sauverEtat(dossier, repris);

  const fini = await lireEtat(dossier);
  assert.ok(fini);
  assert.equal(traitementComplet(fini), true);
  assert.equal(compteur(fini).doublonsEntrePages, 1);
  assert.deepEqual(resultatsPour(fini).details.map(({ provenance }) => provenance), [
    { motCle: "CTO", numeroPage: 1, urlRecherche: urlRecherchePage(1), urlProfil: url("profil-a"), rang: 1 },
    { motCle: "CTO", numeroPage: 1, urlRecherche: urlRecherchePage(1), urlProfil: url("profil-b"), rang: 2 },
    { motCle: "CTO", numeroPage: 2, urlRecherche: urlRecherchePage(2), urlProfil: url("profil-c"), rang: 2 },
  ]);
  assert.deepEqual(fini.fiches.slice(0, 2), etat.fiches);
  const detailEnrichi = resultatsPour(fini).details[2];
  assert.equal(detailEnrichi.ville, "Paris");
  assert.equal(detailEnrichi.region, "Île-de-France");
  assert.equal(detailEnrichi.pays, "France");
  assert.deepEqual(detailEnrichi.experiences, [{ poste: "Ingénierie", employeur: null, periode: "2024 – présent" }]);
  assert.deepEqual(detailEnrichi.formations, [{ etablissement: "École Exemple", diplomeDomaine: null, periode: "2017" }]);
  assert.deepEqual(detailEnrichi.competences, ["Architecture"]);

  const ancien = nouvelEtat();
  const cibles = [{ rang: 1, urlProfil: url("ancien") }];
  ancien.recherche = { cibles, liensDistincts: 2, doublonsCartes: 0, pageSuivanteProposee: true, aucunResultatAffiche: false };
  ancien.fiches = cibles.map((cible) => ({ cible, statut: "lue", profil, tentatives: 1 }));
  ancien.statut = "partiel";
  await sauverEtat(dossier, ancien);
  const ancienRecharge = await lireEtat(dossier);
  assert.ok(ancienRecharge);
  const ancienResultat = resultatsPour(ancienRecharge);
  assert.deepEqual(ancienResultat.requete, REQUETE);
  assert.equal(ancienResultat.details[0].provenance.numeroPage, 1);
  assert.equal(ancienResultat.details[0].urlEmployeurActuel, null);
  assert.equal(ancienResultat.details[0].degreRelation, null);
  assert.equal(ancienResultat.details[0].ville, null);
  assert.equal(ancienResultat.details[0].experiences, null);
  assert.equal(ancienResultat.details[0].formations, null);
  assert.equal(ancienResultat.details[0].competences, null);
});

test("reprend la recherche jusqu’à la dixième page et garde la première provenance", async (t) => {
  const { racine, dossier } = await preparerEssai(t);
  const page = (numeroPage: NombrePages, profils: string[]): RecherchePage => ({
    numeroPage,
    liens: profils.map((profil, index) => ({
      numeroPage,
      urlProfil: "https://www.linkedin.com/in/" + profil + "/",
      rang: index + 1,
    })),
    doublonsCartes: 0,
    pageSuivanteProposee: numeroPage < 10,
    aucunResultatAffiche: false,
  });
  const pages = [page(1, ["a"]), page(2, ["b"]), page(3, ["c"])];
  const profil = { nom: "Exemple", intitule: null, employeurActuel: null, localisation: null, degreRelation: 3 as const };
  const initial = nouvelEtat(10);
  initial.recherche = fusionnerPages(pages, 10);
  initial.fiches = initial.recherche.cibles.map((cible) => ({ cible, statut: "lue", profil, tentatives: 1 }));
  initial.statut = "partiel";
  await sauverEtat(dossier, initial);

  const repris = await lireEtat(dossier);
  assert.ok(repris?.recherche?.pages);
  assert.equal(compteur(repris).pagesLues, 3);
  assert.equal(compteur(repris).pagesDemandees, 10);
  assert.equal(traitementComplet(repris), false);

  const pagesDemandees: NombrePages[] = [];
  const pointsDeReprise: (NombrePages | undefined)[] = [];
  const profilsLus: number[] = [];
  const onglet = Object.assign(new EventEmitter(), { async close() {} }) as unknown as Page;
  const navigateurLocal = { async newPage() { return onglet; }, async close() {} } as Browser;
  const code = await executer(dossier, racine, "executable-inutilise", repris,
    new AbortController().signal, false, () => {}, {
      ouvrirNavigateur: async () => navigateurLocal,
      lireRecherche: async (_onglet, numero, dernierePageConsignee) => {
        pagesDemandees.push(numero);
        pointsDeReprise.push(dernierePageConsignee);
        return page(numero, [numero === 4 ? "c" : "b", "profil-" + numero]);
      },
      lireProfil: async (_navigateur, cible) => {
        profilsLus.push(cible.numeroPage ?? 1);
        return profil;
      },
    });
  assert.equal(code, 0);
  assert.deepEqual(pagesDemandees, [4, 5, 6, 7, 8, 9, 10]);
  assert.deepEqual(pointsDeReprise, [3, undefined, undefined, undefined, undefined, undefined, undefined]);
  assert.deepEqual(profilsLus, [4, 5, 6, 7, 8, 9, 10]);

  const fini = await lireEtat(dossier);
  assert.ok(fini);
  assert.equal(fini.identifiant, initial.identifiant);
  assert.equal(traitementComplet(fini), true);
  assert.equal(compteur(fini).pagesLues, 10);
  assert.equal(compteur(fini).doublonsEntrePages, 7);
  assert.deepEqual(fini.fiches.slice(0, 3), initial.fiches);
  const { details } = resultatsPour(fini);
  assert.deepEqual(details.map(({ provenance }) => provenance.numeroPage), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.ok(details[9].provenance.urlRecherche.endsWith("&page=10"));
  assert.equal(details[9].provenance.rang, 2);
  assert.equal(details[9].degreRelation, 3);
});
