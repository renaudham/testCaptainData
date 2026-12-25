import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Browser } from "puppeteer-core";
import { nouvelEtat, sauverEtat } from "./stockage.ts";
import { creerServiceWorkflows } from "./service-workflows.ts";
import { compteur } from "./resultats.ts";
import { bilanHtml } from "./bilans-html.ts";
import { ancreSociete, bilanSocietesHtml } from "./bilan-societes.ts";
import { Incident } from "./contrat.ts";
import { executerSocietes, preparerSocietes, reconcilierSocietes, urlSocieteCanonique } from "./parcours-societes.ts";
import { fusionnerRendusSociete } from "./societes-extraction.ts";
import type { ProfilSociete } from "./societes-extraction.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { lireEtatSocietes, sauverEtatSocietes } from "./stockage-societes.ts";

test("une limite 429 société survit au redémarrage et respecte Retry-After", async () => {
  const racine = await mkdtemp(join(tmpdir(), "societes-reprise-"));
  const dossier = join(racine, "run-01");
  const profil = join(racine, "profil");
  await mkdir(dossier);
  await mkdir(profil);
  const contacts = nouvelEtat();
  const entreprises: EtatSocietes = { societes: [{ cle: "https://www.linkedin.com/company/acme/",
    urlSource: "https://www.linkedin.com/company/acme/", urlFinale: null, statut: "a_traiter", profil: null, contacts: [] }] };
  await sauverEtat(dossier, contacts);
  await sauverEtatSocietes(dossier, entreprises);
  let appels = 0;
  const options = {
    profil,
    ouvrirSocietes: async () => ({ async close() {} }) as Browser,
    lireSociete: async () => {
      appels++;
      throw new Incident("rate_limited", "profil", { statutHttp: 429, typeRequete: "document", retryApresMs: 120_000 });
    },
  };
  const premier = creerServiceWorkflows("local", racine, options);
  try {
    const avant = Date.now();
    await premier.lancerSocietes!(contacts.identifiant);
    let sauvegarde: EtatSocietes | null = null;
    for (let i = 0; i < 100; i++) {
      sauvegarde = await lireEtatSocietes(dossier);
      if (sauvegarde?.relance) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.ok(sauvegarde?.relance);
    assert.ok(Date.parse(sauvegarde.relance.prochaine) >= avant + 120_000);
    await premier.fermer();
    const second = creerServiceWorkflows("local", racine, options);
    const restauration = second.restaurerRelances!();
    await new Promise((resolve) => setTimeout(resolve, 100));
    assert.equal(appels, 1);
    await second.fermer();
    await restauration;
    assert.equal(appels, 1);
    assert.ok((await lireEtatSocietes(dossier))?.relance);
  } finally {
    await premier.fermer();
    await rm(racine, { recursive: true, force: true });
  }
});

test("les contacts partagent une société et les URL étrangères sont refusées", () => {
  const etat = nouvelEtat();
  const profil = { nom: "Nom", intitule: null, employeurActuel: null, localisation: null, urlEmployeurActuel: "https://www.linkedin.com/company/acme/?trk=test" };
  etat.fiches = [1, 2].map((rang) => ({
    statut: "lue" as const, profil, cible: { rang, numeroPage: 1 as const, urlProfil: `https://www.linkedin.com/in/personne-${rang}/` },
  }));
  const selection = preparerSocietes(etat);
  assert.equal(selection.societes.length, 1);
  assert.equal(selection.societes[0].contacts.length, 2);
  assert.equal(selection.societes[0].urlSource, "https://www.linkedin.com/company/acme/");
  assert.equal(urlSocieteCanonique("https://www.linkedin.com/company/acme/home/"), "https://www.linkedin.com/company/acme/");
  assert.equal(urlSocieteCanonique("https://www.linkedin.com/company/acme/about/"), "https://www.linkedin.com/company/acme/");
  assert.equal(urlSocieteCanonique("https://www.linkedin.com/company/acme/posts/"), null);
  assert.equal(urlSocieteCanonique("https://autre.example/company/acme/"), null);
  assert.equal(urlSocieteCanonique("https://www.linkedin.com/company/École.Tech/about/?trk=test#infos"),
    "https://www.linkedin.com/company/%C3%89cole.Tech/");
  for (const url of [
    "https://www.linkedin.com:8080/company/acme/",
    "https://user@www.linkedin.com/company/acme/",
    "https://www.linkedin.com/company/acme%2Fautre/",
    "https://www.linkedin.com/company/%2E%2E/company/acme/",
    "https://www.linkedin.com/company/%ZZ/",
  ]) assert.equal(urlSocieteCanonique(url), null);
});

test("les URL finales et les alias historiques conservent leurs sociétés et leurs statuts", () => {
  const urlSociete = (identifiant: string) => `https://www.linkedin.com/company/${identifiant}/`;
  const ancienContact = { urlProfil: "https://www.linkedin.com/in/contact-historique/", numeroPage: 1, rang: 1 };
  const entreprises: EtatSocietes = { societes: [
    { cle: "ancre-historique", urlSource: urlSociete("ancien"), urlFinale: urlSociete("nouveau"),
      aliases: [urlSociete("123")], statut: "lue", contacts: [ancienContact],
      profil: { nom: "Organisation fictive", slogan: null, secteur: null, description: null, site: null,
        taille: null, membres: null, siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] } },
    { cle: "societe-indisponible", urlSource: urlSociete("absente"), urlFinale: null,
      statut: "indisponible", contacts: [], profil: null },
  ] };
  const etat = nouvelEtat();
  etat.fiches = ["nouveau", "123", "absente"].map((identifiant, index) => ({
    statut: "lue", cible: { urlProfil: `https://www.linkedin.com/in/contact-${index}/`, numeroPage: 2, rang: index + 1 },
    profil: { nom: "Fiche fictive", intitule: null, employeurActuel: null, localisation: null,
      urlEmployeurActuel: urlSociete(identifiant) },
  }));
  const etatAvant = structuredClone(entreprises);
  assert.equal(reconcilierSocietes(etat, entreprises), true);
  const fusion = entreprises;
  assert.equal(fusion.societes.length, 2);
  assert.deepEqual(fusion.societes[0].contacts, [ancienContact, etat.fiches[0].cible, etat.fiches[1].cible]);
  assert.deepEqual(fusion.societes[1].contacts, [etat.fiches[2].cible]);
  assert.deepEqual(fusion.societes.map(({ contacts: _contacts, ...societe }) => societe),
    etatAvant.societes.map(({ contacts: _contacts, ...societe }) => societe));
  const etatApres = structuredClone(fusion);
  assert.equal(reconcilierSocietes(etat, fusion), false);
  assert.deepEqual(fusion, etatApres);
});

test("la lecture enregistre chaque société et réunit les alias confirmés", async () => {
  const entree = (cle: string) => ({ cle, urlSource: `https://www.linkedin.com/company/${cle}/`, urlFinale: null,
    statut: "a_traiter" as const, profil: null, contacts: [{ urlProfil: `https://www.linkedin.com/in/${cle}/`, numeroPage: 1, rang: 1 }] });
  const etat: EtatSocietes = { societes: [entree("123"), entree("acme"), entree("autre")] };
  const profil: ProfilSociete = { nom: "Nom", slogan: null, secteur: null, description: null, site: null, taille: null, membres: null,
    siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] };
  let sauvegardes = 0;
  await executerSocietes(etat, async (_browser, url) => ({
    urlFinale: url.includes("autre") ? url : "https://www.linkedin.com/company/acme/", profil,
  }), {} as Browser, async () => { sauvegardes++; });
  assert.equal(sauvegardes, 3);
  assert.equal(etat.societes.length, 2);
  assert.equal(etat.societes[0].contacts.length, 2);
  assert.deepEqual(etat.societes[0].aliases, ["https://www.linkedin.com/company/acme/"]);
  assert.equal(etat.societes[1].statut, "lue");
});

test("l'état sociétés et le bilan restent relisibles après sauvegarde", async () => {
  const dossier = await mkdtemp(join(tmpdir(), "societes-test-"));
  const etat = preparerSocietes(nouvelEtat());
  try {
    await sauverEtatSocietes(dossier, etat);
    assert.deepEqual(await lireEtatSocietes(dossier), etat);
    assert.match(await readFile(join(dossier, "bilan-societes.html"), "utf8"), /Bilan organisations/);
    await assert.rejects(sauverEtatSocietes(dossier, etat, () => { throw new Error("verrou perdu"); }));
    assert.deepEqual(await lireEtatSocietes(dossier), etat);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

test("une limitation HTTP arrête la lecture et conserve le dernier point", async () => {
  const dossier = await mkdtemp(join(tmpdir(), "societes-limite-"));
  const entree = (cle: string) => ({ cle, urlSource: `https://www.linkedin.com/company/${cle}/`, urlFinale: null,
    statut: "a_traiter" as const, profil: null, contacts: [] });
  const etat = { societes: [entree("a"), entree("b")] };
  const profil: ProfilSociete = { nom: "Nom", slogan: null, secteur: null, description: null, site: null, taille: null, membres: null,
    siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] };
  let appels = 0;
  try {
    await sauverEtatSocietes(dossier, etat);
    await assert.rejects(executerSocietes(etat, async (_browser, url) => {
      appels++;
      if (appels === 2) throw new Incident("rate_limited", "profil", { statutHttp: 429, typeRequete: "document" });
      return { urlFinale: url, profil };
    }, {} as Browser, (valeur) => sauverEtatSocietes(dossier, valeur)));
    const sauvegarde = await lireEtatSocietes(dossier);
    assert.equal(sauvegarde?.societes[0].statut, "lue");
    assert.equal(sauvegarde?.societes[1].statut, "a_traiter");
    assert.equal(appels, 2);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

test("les sociétés définitivement indisponibles n'arrêtent pas le lot et le point est durable", async () => {
  const dossier = await mkdtemp(join(tmpdir(), "societes-indisponibles-"));
  const entree = (cle: string) => ({ cle, urlSource: `https://www.linkedin.com/company/${cle}/`, urlFinale: null,
    statut: "a_traiter" as const, profil: null, contacts: [] });
  const profil: ProfilSociete = { nom: "Nom", slogan: "Ancien", secteur: null, description: null, site: null, taille: null,
    membres: null, siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] };
  const absente = entree("absente");
  const ancien = entree("ancienne");
  const ancienne = { ...ancien, statut: "lue" as const, urlFinale: ancien.urlSource, profil, aReenrichir: true };
  const suivante = entree("suivante");
  const etat: EtatSocietes = { societes: structuredClone([absente, ancienne, suivante]) };
  try {
    await executerSocietes(etat, async (_browser, url) => {
      if (url !== suivante.urlSource) throw new Incident("unavailable", "profil");
      const point = await lireEtatSocietes(dossier);
      assert.deepEqual(point?.societes, [{ ...absente, statut: "indisponible" }, ancienne, suivante]);
      return { urlFinale: url, profil: { ...profil, nom: "Suivante" } };
    }, {} as Browser, (valeur) => sauverEtatSocietes(dossier, valeur));
    const sauvegarde = await lireEtatSocietes(dossier);
    assert.deepEqual(sauvegarde?.societes, [{ ...absente, statut: "indisponible" }, ancienne,
      { ...suivante, statut: "lue", urlFinale: suivante.urlSource, profil: { ...profil, nom: "Suivante" } }]);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

test("l'authentification, les restrictions et les incidents ambigus arrêtent le lot de sociétés", async () => {
  const incidents = ["auth_required", "access_restricted", "temporarily_unavailable", "redirect_unexpected", "selector_mismatch"] as const;
  const entree = (cle: string) => ({ cle, urlSource: `https://www.linkedin.com/company/${cle}/`, urlFinale: null,
    statut: "a_traiter" as const, profil: null, contacts: [] });
  const etat: EtatSocietes = { societes: [entree("a"), entree("b")] };
  for (const code of incidents) {
    let appels = 0;
    const incident = new Incident(code, "profil");
    await assert.rejects(executerSocietes(etat, async () => {
      appels++;
      throw incident;
    }, {} as Browser, async () => assert.fail("Sauvegarde inattendue")), (erreur) => erreur === incident);
    assert.equal(appels, 1);
    assert.deepEqual(etat.societes, [entree("a"), entree("b")]);
  }
});

test("le réenrichissement conserve le profil avant échec et les champs absents après succès", async () => {
  const ancien: ProfilSociete = { nom: "Nom", slogan: "Ancien", secteur: null, description: null, site: null, taille: null,
    membres: null, siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: ["Paris"] };
  const url = "https://www.linkedin.com/company/acme/";
  const etat: EtatSocietes = { societes: [{ cle: url, urlSource: url, urlFinale: url, statut: "lue",
    profil: ancien, contacts: [], aReenrichir: true }] };
  await assert.rejects(executerSocietes(etat, async () => { throw new Incident("rate_limited", "profil"); }, {} as Browser, async () => {}));
  assert.equal(etat.societes[0].profil?.slogan, "Ancien");
  assert.equal(etat.societes[0].aReenrichir, true);
  await executerSocietes(etat, async () => ({ urlFinale: url, profil: { ...ancien, slogan: null, secteur: "Logiciel", lieux: [] } }),
    {} as Browser, async () => {});
  assert.equal(etat.societes[0].profil?.slogan, "Ancien");
  assert.deepEqual(etat.societes[0].profil?.lieux, ["Paris"]);
  assert.equal(etat.societes[0].profil?.secteur, "Logiciel");
  assert.equal(etat.societes[0].aReenrichir, undefined);
});

test("le contact pointe vers l'ancre de sa société lue", () => {
  const etat = nouvelEtat();
  const urlProfil = "https://www.linkedin.com/in/contact/";
  etat.fiches = [{ statut: "lue", cible: { rang: 1, numeroPage: 1, urlProfil }, profil: {
    nom: "Nom", intitule: null, employeurActuel: "Acme", localisation: null,
  } }];
  const cle = "https://www.linkedin.com/company/acme/";
  const societes: EtatSocietes = { societes: [{ cle, urlSource: cle, urlFinale: cle, statut: "lue",
    profil: { nom: "Acme", slogan: null, secteur: null, description: null, site: null, taille: null, membres: null,
      siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] },
    contacts: [{ urlProfil, rang: 1, numeroPage: 1 }] }] };
  const bilan = bilanHtml("run-01", etat, compteur(etat), [], societes);
  assert.ok(bilan.includes(`href="bilan-societes.html#${encodeURIComponent(ancreSociete(cle))}">Bilan organisation</a>`));
  const organisations = bilanSocietesHtml(societes);
  assert.ok(organisations.includes(`id="${ancreSociete(cle)}"`));
  assert.ok(organisations.includes(`href="#${encodeURIComponent(ancreSociete(cle))}"`));
  assert.match(organisations, /href="bilan.html#profils-collectes"/);
  assert.doesNotMatch(bilanHtml("run-01", etat, compteur(etat), []), /bilan-societes\.html#/);
});

test("le bilan distingue les fiches à réenrichir et signale les blocages", () => {
  const url = "https://www.linkedin.com/company/acme/";
  const profil: ProfilSociete = { nom: "Acme", slogan: null, secteur: null, description: null, site: null, taille: null,
    membres: null, siege: null, type: null, fondation: null, specialites: null, abonnes: null, lieux: [] };
  const fiche = { cle: url, urlSource: url, urlFinale: url, statut: "lue" as const, profil, contacts: [] };
  const ancien: EtatSocietes = { societes: [fiche] };
  assert.doesNotMatch(bilanSocietesHtml(ancien), /Collecte des organisations incomplète/);
  const partiel: EtatSocietes = { societes: [fiche, { ...fiche, aReenrichir: true }] };
  assert.match(bilanSocietesHtml(partiel), /Collecte des organisations incomplète/);
  assert.match(bilanSocietesHtml(partiel), /1 fiche\(s\) lue\(s\) à jour sur 2 · 1 à traiter ou à réenrichir/);
  assert.match(bilanSocietesHtml(partiel), /données précédentes/);
  assert.match(bilanSocietesHtml({ ...partiel, blocage: "rate_limited" }), /HTTP 429/);
  assert.match(bilanSocietesHtml({ ...partiel, blocage: "auth_required" }), /collecte est bloquée/);
});

test("le bilan organisations garde les données longues et omet les champs absents de la fiche", () => {
  const url = "https://www.linkedin.com/company/acme/";
  const description = "<script>Description complète</script> " + "x".repeat(900);
  const profil: ProfilSociete = {
    nom: "Acme", slogan: null, secteur: "Technologie", description, site: null, taille: null,
    membres: null, siege: null, type: null, fondation: null, specialites: "Conception", abonnes: null, lieux: ["Paris"],
  };
  const html = bilanSocietesHtml({ societes: [{ cle: url, urlSource: url, urlFinale: url, statut: "lue", profil,
    contacts: [{ urlProfil: "https://www.linkedin.com/in/contact/", numeroPage: 2, rang: 4 }] }] });
  assert.match(html, /<h1>Bilan organisations<\/h1>/);
  assert.match(html, /<table class="organisations"/);
  assert.match(html, /<dt>Description<\/dt><dd>&lt;script&gt;Description complète&lt;\/script&gt; x{900}<\/dd>/);
  assert.match(html, /<dt>Spécialités<\/dt><dd>Conception<\/dd>/);
  assert.match(html, /<dt>URL source<\/dt><dd><a href="https:\/\/www.linkedin.com\/company\/acme\/"/);
  assert.match(html, /page 2, rang 4/);
  assert.doesNotMatch(html, /<dt>(Slogan|Siège|Taille déclarée)<\/dt>/);
  assert.match(bilanSocietesHtml({ societes: [] }), /Aucune organisation enregistrée pour cet essai/);
});

test("les champs de l’accueil complètent la fiche et restent lisibles dans le bilan", () => {
  const url = "https://www.linkedin.com/company/acme/";
  const accueil: ProfilSociete = {
    nom: "Acme", slogan: "Du temps pour les ateliers", secteur: "Technologie", description: null, site: null,
    taille: null, membres: "48", siege: null, type: null, fondation: null, specialites: null, abonnes: "1,2 k",
    lieux: ["Lille, France"],
  };
  const apropos: ProfilSociete = {
    ...accueil, slogan: null, secteur: "Logiciels", taille: "11–50 employés", membres: "42", abonnes: null, lieux: [],
  };
  const profil = fusionnerRendusSociete(apropos, accueil);
  assert.deepEqual(profil, { ...accueil, secteur: "Logiciels", taille: "11–50 employés", membres: "42" });
  assert.deepEqual(apropos.lieux, []);
  assert.equal(apropos.slogan, null);
  assert.equal(accueil.membres, "48");
  const html = bilanSocietesHtml({ societes: [{ cle: url, urlSource: url, urlFinale: url, statut: "lue", profil, contacts: [] }] });
  assert.match(html, /<dt>Slogan<\/dt><dd>Du temps pour les ateliers<\/dd>/);
  assert.match(html, /<dt>Taille déclarée<\/dt><dd>11–50 employés<\/dd>/);
  assert.match(html, /<dt>Membres associés<\/dt><dd>42<\/dd>/);
  assert.match(html, /<dt>Abonnés<\/dt><dd>1,2 k<\/dd>/);
  assert.match(html, /<dt>Lieux<\/dt><dd>Lille, France<\/dd>/);
});
