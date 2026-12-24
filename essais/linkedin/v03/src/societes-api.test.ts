import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser } from "puppeteer-core";
import { nouvelEtat, sauverEtat } from "./stockage.ts";
import { fusionnerPages } from "./contrat.ts";
import { creerApi } from "./api.ts";
import { creerServiceWorkflows } from "./service-workflows.ts";
import type { ProfilSociete } from "./societes-extraction.ts";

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
    assert.match(await readFile(join(dossier, "bilan.html"), "utf8"), /Bilan société/);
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
