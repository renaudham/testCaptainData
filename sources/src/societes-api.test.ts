import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser } from "puppeteer-core";
import { ecrireBilan, nouvelEtat, sauverEtat } from "./stockage.ts";
import { fusionnerPages } from "./contrat.ts";
import { creerApi } from "./api.ts";
import { creerServiceWorkflows } from "./service-workflows.ts";
import type { ProfilSociete } from "./societes-extraction.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { ancreSociete } from "./bilan-societes.ts";

test("l'API lance la collecte de sociétés puis expose le résultat et le bilan lié", async () => {
  const racine = await mkdtemp(join(tmpdir(), "societes-http-"));
  const dossier = join(racine, "run-01");
  const navigateur = join(racine, "profil");
  await mkdir(dossier);
  await mkdir(navigateur);
  const etat = nouvelEtat();
  const cible = { rang: 1, numeroPage: 1 as const, urlProfil: "https://www.linkedin.com/in/contact/" };
  etat.recherche = fusionnerPages([{ numeroPage: 1, liens: [cible], doublonsCartes: 0,
    aucunResultatAffiche: false, pageSuivanteProposee: false }], 1);
  etat.fiches = [{ statut: "lue", cible, profil: { nom: "Nom", intitule: null, employeurActuel: "Acme",
    localisation: null, urlEmployeurActuel: "https://www.linkedin.com/company/acme/" } }];
  etat.statut = "partiel";
  await sauverEtat(dossier, etat);
  const profil: ProfilSociete = { nom: "Acme", slogan: null, secteur: null, description: null, site: null, taille: null, membres: null,
    siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] };
  let lectures = 0;
  const service = creerServiceWorkflows("chrome", racine, { profil: navigateur,
    ouvrirSocietes: async () => ({ close: async () => {} }) as Browser,
    lireSociete: async (_browser, url) => { lectures++; return { urlFinale: url, profil }; },
  });
  const api = creerApi(service, true);
  try {
    const chemin = `/api/v1/workflows/${etat.identifiant}/companies`;
    assert.equal((await api.inject({ method: "POST", url: chemin, payload: {} })).statusCode, 202);
    let resultat;
    for (let tentative = 0; tentative < 100; tentative++) {
      resultat = (await api.inject({ url: chemin })).json();
      if (!resultat.actif) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(resultat.actif, false);
    assert.equal(resultat.societes[0].profil.nom, "Acme");
    assert.match(await readFile(join(dossier, "bilan.html"), "utf8"), /Bilan organisation/);
    assert.equal((await api.inject({ method: "POST", url: `${chemin}/refresh`, payload: {} })).statusCode, 202);
    for (let tentative = 0; tentative < 100; tentative++) {
      resultat = (await api.inject({ url: chemin })).json();
      if (!resultat.actif) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(resultat.actif, false);
    assert.equal(lectures, 2);
    assert.equal(resultat.societes[0].aReenrichir, undefined);
  } finally {
    await api.close();
    await rm(racine, { recursive: true, force: true });
  }
});

test("le POST sociétés réconcilie les contacts lus après reprise et ne relit que les nouvelles sociétés", async () => {
  const racine = await mkdtemp(join(tmpdir(), "societes-reconciliation-"));
  const dossier = join(racine, "run-01");
  const navigateur = join(racine, "profil");
  await mkdir(dossier);
  await mkdir(navigateur);
  const etat = nouvelEtat();
  const cibles = [1, 2, 3].map((rang) => ({
    rang, numeroPage: 1 as const, urlProfil: `https://www.linkedin.com/in/contact-fictif-${rang}/`,
  }));
  const urls = ["https://www.linkedin.com/company/acme/",
    "https://www.linkedin.com/company/ACME/", "https://www.linkedin.com/company/%C3%89cole.Tech/"];
  const fiches = cibles.map((cible, i) => ({ statut: "lue" as const, cible,
    profil: { nom: `Contact fictif ${i + 1}`, intitule: null, employeurActuel: null,
      localisation: null, urlEmployeurActuel: urls[i] } }));
  etat.recherche = fusionnerPages([{ numeroPage: 1, liens: cibles, doublonsCartes: 0,
    aucunResultatAffiche: false, pageSuivanteProposee: false }], 1);
  etat.fiches = [fiches[0], ...cibles.slice(1).map((cible) => ({ statut: "a_traiter" as const, cible }))];
  etat.statut = "partiel";
  await sauverEtat(dossier, etat);
  const profil: ProfilSociete = { nom: "Organisation fictive", slogan: null, secteur: null, description: null, site: null,
    taille: null, membres: null, siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] };
  const lectures: string[] = [];
  let ouvertures = 0;
  const service = creerServiceWorkflows("local", racine, {
    profil: navigateur,
    async executer(dossierReprise, _profil, _executable, etatRepris, _signal, _arreter, verifier) {
      etatRepris.fiches = fiches;
      etatRepris.statut = "partiel";
      await sauverEtat(dossierReprise, etatRepris, verifier);
      await ecrireBilan(dossierReprise, etatRepris);
      return 2;
    },
    ouvrirSocietes: async () => {
      ouvertures++;
      return { close: async () => {} } as Browser;
    },
    lireSociete: async (_browser, url) => { lectures.push(url); return { urlFinale: url, profil }; },
  });
  const api = creerApi(service, true);
  const workflow = `/api/v1/workflows/${etat.identifiant}`;
  const chemin = workflow + "/companies";
  async function attendre<T extends { actif: boolean }>(url: string): Promise<T> {
    for (let tentative = 0; tentative < 100; tentative++) {
      const reponse = await api.inject({ url });
      assert.equal(reponse.statusCode, 200);
      const resultat = reponse.json<T>();
      if (!resultat.actif) return resultat;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    return assert.fail("Le workflow fictif est resté actif.");
  }
  async function collecter() {
    assert.equal((await api.inject({ method: "POST", url: chemin, payload: {} })).statusCode, 202);
    return attendre<EtatSocietes & { actif: boolean }>(chemin);
  }
  try {
    const avant = await collecter();
    assert.equal(avant.societes.length, 1);
    assert.deepEqual(lectures, [urls[0]]);
    assert.equal((await api.inject({ method: "POST", url: workflow + "/resume", payload: {} })).statusCode, 202);
    await attendre(workflow);

    const apres = await collecter();
    assert.deepEqual(lectures, [urls[0], urls[2]]);
    assert.equal(apres.societes.length, 2);
    assert.deepEqual({ ...apres.societes[0], contacts: avant.societes[0].contacts }, avant.societes[0]);
    assert.deepEqual(apres.societes[0].contacts, cibles.slice(0, 2));
    assert.deepEqual(apres.societes[1].contacts, cibles.slice(2));
    const bilan = await readFile(join(dossier, "bilan.html"), "utf8");
    const ancre = encodeURIComponent(ancreSociete(avant.societes[0].cle));
    assert.equal(bilan.split(`href="bilan-societes.html#${ancre}"`).length - 1, 2);
    assert.ok(bilan.includes(`href="${urls[2]}"`));
    assert.deepEqual(await collecter(), apres);
    assert.deepEqual(lectures, [urls[0], urls[2]]);
    assert.equal(ouvertures, 2);
  } finally {
    await api.close();
    await rm(racine, { recursive: true, force: true });
  }
});
