import assert from "node:assert/strict";
import test from "node:test";
import { creerApi } from "./api.ts";
import { creerServiceWorkflows, ErreurWorkflow } from "./service-workflows.ts";
import type { ServiceWorkflows } from "./service-workflows.ts";
import { compteur, nouvelEtat, resultatsPour } from "./stockage.ts";

const BASE = "/api/v1/workflows";

test("refuse collecte et entrées imprévues dans la configuration par défaut", async (t) => {
  const api = creerApi(creerServiceWorkflows());
  t.after(() => api.close());
  const bonneDemande = { keywords: "CTO", pages: 1 };
  const demande = await api.inject({ method: "POST", url: BASE, payload: bonneDemande });
  assert.equal(demande.statusCode, 503);
  assert.equal(demande.json().code, "collecte_desactivee");
  for (const payload of [
    { ...bonneDemande, pages: 2 },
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
    mesures: compteur(etat),
    dernierIncident: null,
  };
  const appels: string[] = [];
  const lire = (identifiant: string) => {
    if (identifiant !== id) throw new ErreurWorkflow(404, "workflow_introuvable", "Identifiant inconnu.");
    return resume;
  };
  const inerte: ServiceWorkflows = {
    async lancer(arreterApresPremiere) {
      appels.push("lancer:" + String(arreterApresPremiere));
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
  assert.deepEqual(appels, ["lancer:true", "reprendre:" + id]);
  const inconnu = await api.inject({ url: BASE + "/" + nouvelEtat().identifiant });
  assert.equal(inconnu.statusCode, 404);
  const invalide = await api.inject({ url: BASE + "/hors-format" });
  assert.equal(invalide.statusCode, 400);
});
