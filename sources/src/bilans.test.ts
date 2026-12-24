import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, realpath, rm, stat, truncate, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { bilanComparaisonCouvertureHtml, bilanComparaisonSousPagesHtml, bilanHtml } from "./bilans-html.ts";
import { fusionnerPages, MAX_FICHES_PAR_PAGE, PAGES_RECHERCHE } from "./contrat.ts";
import type { MesureSousPageProfil, NombrePages, RecherchePage } from "./contrat.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { compteur, ecrireBilan, lireEtat, nouvelEtat, regenererBilans, resultatsPour, sauverEtat } from "./stockage.ts";
import { actualiserDernierRun } from "./dernier-run.ts";
import { lireEtatSocietes, sauverEtatSocietes } from "./stockage-societes.ts";

test("l'accueil local conserve le numéro de run le plus récent après une reprise ancienne", async () => {
  const racine = await mkdtemp(join(await realpath(tmpdir()), "captain-data-dernier-"));
  try {
    const etat = nouvelEtat();
    const cible = { rang: 1, urlProfil: "https://www.linkedin.com/in/synthetique/" };
    etat.recherche = { cibles: [cible], liensDistincts: 1, doublonsCartes: 0, pageSuivanteProposee: true, aucunResultatAffiche: false };
    etat.fiches = [{ cible, statut: "lue", profil: { nom: "Fictif", intitule: null, employeurActuel: null, localisation: null } }];
    etat.statut = "partiel";
    for (const nom of ["run-09", "run-17"]) {
      await mkdir(join(racine, nom));
      await sauverEtat(join(racine, nom), etat);
    }
    const dossier = join(racine, "run-17");
    const resume = join(racine, "dernier-run.js");
    const etatSocietes = join(dossier, "etat-societes.json");
    await ecrireBilan(dossier, etat);
    const initial = await readFile(resume, "utf8");
    assert.match(initial, /"nom":"run-17","statut":"partiel","lues":1,"total":1,"societes":null/);
    assert.match(initial, /"bilanContacts":true,"bilanSocietes":false/);

    const entreprises: EtatSocietes = {
      societes: ["test-a", "test-b"].map((slug) => {
        const url = "https://www.linkedin.com/company/" + slug + "/";
        return { cle: url, urlSource: url, urlFinale: null, statut: "a_traiter", profil: null, contacts: [] };
      }),
    };
    await sauverEtatSocietes(dossier, entreprises);
    await ecrireBilan(join(racine, "run-09"), etat);
    const precedent = await readFile(resume, "utf8");
    assert.match(precedent, /"nom":"run-17"/);
    assert.match(precedent, /"societes":2,"societesRestantes":2/);
    assert.match(precedent, /"bilanContacts":true,"bilanSocietes":true/);

    await writeFile(etatSocietes, '{"societes":[{}]}');
    await assert.rejects(() => actualiserDernierRun(racine), /État sociétés invalide/);
    assert.equal(await readFile(resume, "utf8"), precedent);
    await unlink(etatSocietes);
    await actualiserDernierRun(racine);
    assert.equal(await readFile(resume, "utf8"), precedent);

    const recent = join(racine, "run-18");
    await mkdir(recent);
    await actualiserDernierRun(racine);
    assert.equal(await readFile(resume, "utf8"), precedent);
    await writeFile(join(recent, "etat.json"), '{"statut":"termine","fiches":[]}');
    await assert.rejects(() => actualiserDernierRun(racine), /État incompatible/);
    assert.equal(await readFile(resume, "utf8"), precedent);
  } finally { await rm(racine, { recursive: true, force: true }); }
});

test("les bilans se génèrent dans une racine absente", async (t) => {
  const dossier = await mkdtemp(join(await realpath(tmpdir()), "captain-data-vierge-"));
  t.after(() => rm(dossier, { recursive: true, force: true }));
  const racine = join(dossier, "runs");
  assert.deepEqual(await regenererBilans(racine), { htmlGeneres: 0, sansEtat: 0, etatIllisible: 0, indisponibles: 0 });
  assert.deepEqual((await readdir(racine)).sort(), ["bilans.html", "bilans.md", "dernier-run.js"]);
  assert.match(await readFile(join(racine, "dernier-run.js"), "utf8"), /Aucun bilan local disponible/);
});

test("les états sociétés refusent une structure invalide et respectent la limite UTF-8 de 2 Mo", async (t) => {
  const racine = await mkdtemp(join(await realpath(tmpdir()), "captain-data-volume-societes-"));
  t.after(() => rm(racine, { recursive: true, force: true }));
  const dossier = join(racine, "run-01");
  const chemin = join(dossier, "etat-societes.json");
  await mkdir(dossier);
  assert.equal(await lireEtatSocietes(dossier), null);
  await sauverEtat(dossier, nouvelEtat());
  const etat = { societes: [], remplissage: "" };
  const disponible = 2_000_000 - Buffer.byteLength(JSON.stringify(etat, null, 2) + "\n");
  etat.remplissage = "é".repeat(Math.floor(disponible / 2)) + (disponible % 2 ? "x" : "");
  await sauverEtatSocietes(dossier, etat);
  assert.equal((await stat(chemin)).size, 2_000_000);
  assert.deepEqual(await lireEtatSocietes(dossier), etat);
  const precedent = await readFile(chemin, "utf8");
  const tropGrand = { ...etat, remplissage: etat.remplissage + "x" };
  await assert.rejects(() => sauverEtatSocietes(dossier, tropGrand), /trop volumineux/);
  const invalide = { societes: [], blocage: ["rate_limited"] } as unknown as EtatSocietes;
  await assert.rejects(() => sauverEtatSocietes(dossier, invalide), /État sociétés invalide/);
  assert.equal(await readFile(chemin, "utf8"), precedent);
  await truncate(chemin, 2_000_001);
  await assert.rejects(() => lireEtatSocietes(dossier), /État sociétés invalide/);
});

test("le diagnostic de sélecteur reste lisible et visible dans les résultats et le bilan", async () => {
  const dossier = await mkdtemp(join(await realpath(tmpdir()), "captain-data-diagnostic-"));
  const etat = nouvelEtat(1);
  etat.incidents.push({ code: "selector_mismatch", etape: "recherche", rang: null,
    numeroPage: 1, date: new Date().toISOString(), diagnosticSelecteur: "pagination_transition" });
  try {
    await sauverEtat(dossier, etat);
    const relu = await lireEtat(dossier);
    assert.ok(relu);
    assert.equal(resultatsPour(relu).incidents[0].diagnosticSelecteur, "pagination_transition");
    assert.match(bilanHtml("run-01", relu, compteur(relu), []), /pagination_transition/);
  } finally {
    await rm(dossier, { recursive: true, force: true });
  }
});

test("compare les taux globaux et communs sans exposer les fiches ni assimiler un champ non mesuré à zéro", () => {
  const fiche = (slug: string, employeurActuel: string | null, ville?: string | null) => ({
    cible: { rang: 1, urlProfil: `https://www.linkedin.com/in/${slug}/` },
    statut: "lue" as const,
    profil: { nom: "Nom-test-privé", intitule: null, localisation: null, employeurActuel, ville },
  });
  const reference = nouvelEtat(2);
  reference.fiches = [fiche("commun", null), fiche("reference-seule", "Employeur-test-privé")];
  reference.dureeMs = 5_000;
  const essai = nouvelEtat(3);
  essai.fiches = [fiche("commun", "Employeur-test-privé", null), fiche("essai-seul", null, "Ville-test-privée")];
  essai.dureeMs = 9_000;

  const html = bilanComparaisonCouvertureHtml(
    { nom: "<référence>", etat: reference },
    { nom: "essai", etat: essai },
  );
  assert.match(html, /&lt;référence&gt;/);
  assert.match(html, /Temps moyen par profil lu<\/th><td>2,5 s<\/td><td>4,5 s<\/td>/);
  assert.match(html, /Employeur actuel<\/th><td>1 \/ 2 \(50\s%\)<\/td><td>1 \/ 2 \(50\s%\)<\/td><td>0 pts<\/td>/);
  assert.match(html, /Total commun de 1\./);
  assert.match(html, /Employeur actuel<\/th><td>0 \/ 1 \(0\s%\)<\/td><td>1 \/ 1 \(100\s%\)<\/td><td>\+100 pts<\/td>/);
  assert.match(html, /Ville<\/th><td>Non mesuré<\/td><td>1 \/ 2 \(50\s%\)<\/td><td>—<\/td>/);
  assert.doesNotMatch(html, /Nom-test-privé|Employeur-test-privé|Ville-test-privée|linkedin\.com\/in\//);
});

test("les bilans affichent les agrégats, préservent les preuves et distinguent les états absents", async () => {
  const tmp = await realpath(tmpdir());
  const racine = await mkdtemp(join(tmp, "captain-data-bilans-"));
  const dossier = join(racine, "run-01");
  const absence = join(racine, "run-02");
  const ancien = join(racine, "run-03");
  const illisible = join(racine, "run-04");
  try {
    await Promise.all([dossier, absence, ancien, illisible].map((chemin) => mkdir(chemin)));
    const etat = nouvelEtat(2);
    const pages = [1, 2].map((numeroPage): RecherchePage => ({
      numeroPage: numeroPage as NombrePages,
      liens: [{
        numeroPage: numeroPage as NombrePages,
        urlProfil: `https://www.linkedin.com/in/synthetique-${numeroPage}/`,
        rang: 1,
      }],
      doublonsCartes: 0,
      pageSuivanteProposee: numeroPage === 1,
      aucunResultatAffiche: false,
    }));
    etat.recherche = fusionnerPages(pages, 2);
    etat.fiches = etat.recherche.cibles.map((cible) => ({
      cible, statut: "lue",
      profil: {
        nom: "Nom-test-privé",
        intitule: null,
        localisation: null,
        employeurActuel: "Employeur-test-privé",
        urlEmployeurActuel: "https://www.linkedin.com/company/employeur-test-prive/",
      },
    }));
    etat.tentatives = 2;
    etat.statut = "termine";
    etat.dureeMs = 2501;
    etat.incidents = [{ date: etat.creeLe, code: "interrupted", etape: "profil", rang: 1, numeroPage: 2 }];

    await sauverEtat(dossier, etat);
    await ecrireBilan(dossier, etat);
    const html = await readFile(join(dossier, "bilan.html"), "utf8");
    const markdown = await readFile(join(dossier, "bilan.md"), "utf8");
    await assert.rejects(readFile(join(dossier, "resultats.json"), "utf8"), { code: "ENOENT" });
    assert.match(html, /Provenance par page/);
    assert.doesNotMatch(html, /href="resultats.json"/);
    assert.ok(html.includes(`/api/v1/workflows/${etat.identifiant}/results`));
    assert.match(html, /Champs renseignés/);
    assert.match(html, /interrupted/);
    assert.match(html, /Temps moyen par profil<\/dt><dd>1,25 s<\/dd>/);
    assert.match(html, /Projection pour 1 000 profils<\/dt><dd>20 min 51 s<\/dd>/);
    assert.match(html, /id="profils-collectes"/);
    assert.doesNotMatch(html, /Formations détaillées/);
    assert.doesNotMatch(html, /Gain des sous-pages/);
    assert.ok(html.includes('href="https://www.linkedin.com/in/synthetique-1/">Nom-test-privé</a></th><td>1</td><td>1</td>'));
    assert.ok(html.includes('href="https://www.linkedin.com/in/synthetique-2/">Nom-test-privé</a></th><td>2</td><td>1</td>'));
    assert.ok(html.includes('href="https://www.linkedin.com/company/employeur-test-prive/">Employeur-test-privé</a>'));
    assert.match(markdown, /\[Bilan HTML détaillé\]\(bilan.html\)/);
    assert.equal(resultatsPour(etat).details[0].nom, "Nom-test-privé");
    const archive = '{"archive":true}';
    await writeFile(join(dossier, "resultats.json"), archive);
    await ecrireBilan(dossier, etat);
    assert.equal(await readFile(join(dossier, "resultats.json"), "utf8"), archive);
    assert.match(await readFile(join(dossier, "bilan.html"), "utf8"), /Résultats JSON archivés/);

    // Un run valide sans export est reconstructible en HTML. Les exports absents restent absents.
    await sauverEtat(ancien, nouvelEtat());
    await writeFile(join(illisible, "etat.json"), "{");
    const generation = await regenererBilans(racine);
    assert.deepEqual(generation, { htmlGeneres: 2, sansEtat: 1, etatIllisible: 1, indisponibles: 0 });
    assert.deepEqual((await readdir(ancien)).sort(), ["bilan.html", "etat.json"]);
    const bilanAncien = await readFile(join(ancien, "bilan.html"), "utf8");
    assert.match(bilanAncien, /Aucune fiche lue pour cet essai/);
    assert.match(bilanAncien, /Temps moyen par profil<\/dt><dd>—<\/dd>/);
    assert.match(bilanAncien, /Projection pour 1 000 profils<\/dt><dd>—<\/dd>/);
    assert.match(await readFile(join(dossier, "bilan.md"), "utf8"), /Résultats JSON archivés/);
    assert.equal(await readFile(join(dossier, "resultats.json"), "utf8"), archive);
    const comparaison = await readFile(join(racine, "bilans.html"), "utf8");
    const comparaisonMd = await readFile(join(racine, "bilans.md"), "utf8");
    assert.match(comparaison, /href="run-01\/bilan.html"/);
    assert.match(comparaison, /href="run-03\/bilan.html"/);
    assert.doesNotMatch(comparaison, /href="run-03\/resultats.json"/);
    assert.match(comparaison, /État absent/);
    assert.match(comparaison, /État illisible/);
    assert.match(comparaisonMd, /\[Résultats JSON archivés\]\(run-01\/resultats.json\)/);
    assert.match(comparaison, /Durée<\/th><th scope="col">Temps moyen par profil<\/th><th scope="col">Projection pour 1 000 profils<\/th>/);
    assert.match(comparaison, /<td>2,5 s<\/td><td>1,25 s<\/td><td>20 min 51 s<\/td>/);
    assert.match(comparaisonMd, /\| 2,5 s \| 1,25 s \| 20 min 51 s \|/);
    const bilanPartiel = bilanHtml("run-01", { ...etat, statut: "partiel" }, compteur(etat), []);
    assert.match(bilanPartiel, /Projection pour 1 000 profils<\/dt><dd>20 min 51 s<\/dd>/);
    assert.match(bilanPartiel, /Essai incomplet\. La projection repose sur les fiches déjà lues\./);
    const bilanSansDuree = bilanHtml("run-01", { ...etat, dureeMs: 0 }, compteur(etat), []);
    assert.match(bilanSansDuree, /Temps moyen par profil<\/dt><dd>—<\/dd>/);
    assert.match(bilanSansDuree, /Projection pour 1 000 profils<\/dt><dd>—<\/dd>/);
    for (const document of [comparaison, comparaisonMd]) {
      assert.doesNotMatch(document, /Nom-test-privé|Employeur-test-privé|www\.linkedin\.com\/in\//);
    }
  } finally {
    const destination = await realpath(racine);
    assert.equal(destination, racine);
    assert.equal(dirname(destination), tmp);
    await rm(destination, { recursive: true, force: true });
  }
});

test("les sous-pages sont mesurées et la projection JSON sépare zone et lieu de travail", async () => {
  const tmp = await realpath(tmpdir());
  const dossier = await mkdtemp(join(tmp, "captain-data-sous-pages-"));
  const etat = nouvelEtat(2);
  const experiences: MesureSousPageProfil = {
    statut: "lue", dureeMs: 246, entreesAvant: 1, entreesApres: 2, champsAjoutes: 3, doublonsEcartes: 1, totalAnnonce: null,
  };
  const competences: MesureSousPageProfil = {
    statut: "partielle", dureeMs: 28, entreesAvant: 2, entreesApres: 4, champsAjoutes: 2, doublonsEcartes: 0, totalAnnonce: 10,
    motifPartiel: "total_non_atteint",
  };
  const lieuTravail = "<Bureau distant>";
  const zoneLocalisation = "Paris & alentours";
  const lectureDetail = { ficheMs: 900, experiences, competences };
  etat.recherche = fusionnerPages([{
    numeroPage: 1,
    liens: [{ numeroPage: 1, urlProfil: "https://www.linkedin.com/in/synthetique/", rang: 1 }],
    aucunResultatAffiche: false,
    doublonsCartes: 0,
    pageSuivanteProposee: true,
  }], 2);
  const experience = { poste: "Tech Lead", employeur: null, periode: "2020 – 2024", lieuTravail, typeContrat: "CDI", description: "<section>Mission</section>" };
  etat.fiches = etat.recherche.cibles.map((cible) => ({
    cible, statut: "lue",
    profil: {
      nom: "Nom-test-privé", intitule: null, employeurActuel: null, localisation: zoneLocalisation, zoneLocalisation,
      experiences: [{ ...experience, interne: "ne pas exporter" }, { poste: "Architecte", employeur: null, periode: "2010 – 2020" }],
      lectureDetail: { ...lectureDetail, experiences: { ...experiences, interne: "ne pas exporter" } },
    },
  }));
  try {
    await sauverEtat(dossier, etat);
    const relu = await lireEtat(dossier);
    assert.ok(relu);
    const [profil] = resultatsPour(relu).details;
    assert.deepEqual(profil?.lectureDetail, lectureDetail);
    assert.deepEqual(profil?.experiences?.[0], experience);
    assert.equal(profil?.zoneLocalisation, zoneLocalisation);
    const mesures = compteur(relu);
    assert.equal(mesures.enrichissement.experiences.lueTotalInconnu, 1);
    assert.equal(mesures.enrichissement.competences.partielle, 1);
    assert.equal(mesures.enrichissement.competences.totalAtteint, 0);
    const html = bilanHtml("run-01", relu, mesures, []);
    assert.match(html, /Couverture des sous-pages/);
    assert.match(html, /id="bilan-sous-pages"/);
    assert.match(html, /aria-label="Sections du bilan"/);
    assert.match(html, /href="#provenance"/);
    assert.match(html, /id="provenance"/);
    assert.match(html, /href="#couverture-sous-pages"/);
    assert.match(html, /id="couverture-sous-pages"/);
    assert.match(html, /etat-sous-page etat-partielle/);
    assert.match(html, /274 ms/);
    assert.match(html, /1 → 2 \(\+1\)/);
    assert.match(html, /2 → 4 \(\+2\)/);
    assert.match(html, /Partielle<\/strong> · 10 annoncées/);
    assert.match(html, /Total annoncé non atteint/);
    assert.match(html, /Zone du profil<\/small> Paris &amp; alentours/);
    assert.match(html, /Lieu de travail<\/small> &lt;Bureau distant&gt;/);
    assert.match(html, /&lt;section&gt;Mission&lt;\/section&gt;/);
    const comparaison = bilanComparaisonSousPagesHtml([
      { libelle: "Profil <A>", lectureDetail },
      { libelle: "Profil B" },
    ], "Contrôle <test>");
    assert.match(comparaison, /Profil &lt;A&gt;/);
    assert.match(comparaison, /Contrôle &lt;test&gt;/);
    assert.match(comparaison, /Mesure indisponible/);
    assert.match(comparaison, /Mesures disponibles pour 1 sur 2 profils/);
    assert.doesNotMatch(comparaison, /Recherche CTO|linkedin\.com|Nom-test-privé|synthetique|Mission/);
    const chemin = join(dossier, "etat.json");
    const precedent = await readFile(chemin, "utf8");
    competences.dureeMs = -1;
    await assert.rejects(() => sauverEtat(dossier, etat), /État incompatible/);
    assert.equal(await readFile(chemin, "utf8"), precedent);
    await writeFile(chemin, JSON.stringify(etat));
    await assert.rejects(() => lireEtat(dossier), /État incompatible/);
  } finally {
    const destination = await realpath(dossier);
    assert.equal(destination, dossier);
    assert.equal(dirname(destination), tmp);
    await rm(destination, { recursive: true, force: true });
  }
});

test("le tableau des profils échappe le texte et exige des liens canoniques", () => {
  const etat = nouvelEtat();
  etat.fiches = [
    {
      cible: { rang: 2, urlProfil: "https://example.test/in/alternative/" },
      statut: "lue",
      profil: {
        nom: '<em>Profil & "test"</em>',
        intitule: null,
        localisation: null,
        employeurActuel: "<strong>Société</strong>",
        urlEmployeurActuel: "https://www.linkedin.com/company/%2e%2e/",
        degreRelation: 3,
        aPropos: "<script>exemple</script> https://example.test",
        ville: "Lyon",
        region: "Auvergne-Rhône-Alpes",
        pays: "France",
        experiences: [{ poste: "Tech Lead <Web>", employeur: null, periode: "2020 – 2024" }],
        formations: [{ etablissement: "École & institut", diplomeDomaine: "Master", periode: null }],
        competences: [],
      },
    },
    { cible: { rang: 3, urlProfil: "https://www.linkedin.com/in/en-attente/" }, statut: "a_traiter" },
  ];
  const html = bilanHtml("run-01", etat, compteur(etat), []);
  assert.ok(html.includes("&lt;em&gt;Profil &amp; &quot;test&quot;&lt;/em&gt;</th><td>1</td><td>2</td>"));
  assert.ok(html.includes("&lt;strong&gt;Société&lt;/strong&gt;"));
  assert.ok(html.includes("<td>3e+</td>"));
  assert.ok(html.includes("&lt;script&gt;exemple&lt;/script&gt; https://example.test"));
  assert.ok(html.includes("Lyon · Auvergne-Rhône-Alpes · France"));
  assert.ok(html.includes("<li>Tech Lead &lt;Web&gt; · 2020 – 2024</li>"));
  assert.ok(html.includes("<li>École &amp; institut · Master</li>"));
  assert.match(html, /scope="row">Formations détaillées<\/th><td>1 \/ 1<\/td>/);
  assert.match(html, /scope="row">Compétences visibles<\/th><td>0 \/ 1<\/td>/);
  assert.doesNotMatch(html, /<script>exemple|href="https:\/\/example\.test|href="https:\/\/www\.linkedin\.com\/company\/|en-attente/);
  assert.match(html, /id="filtre-profils"/);
  assert.match(html, /aria-sort/);
});

test("l’état durable peut relire dix pages de profils enrichis et reste borné", async () => {
  const tmp = await realpath(tmpdir());
  const dossier = await mkdtemp(join(tmp, "captain-data-volume-etat-"));
  const etat = nouvelEtat(10);
  const pages = PAGES_RECHERCHE.map((numeroPage): RecherchePage => ({
    numeroPage,
    liens: Array.from({ length: MAX_FICHES_PAR_PAGE }, (_, index) => ({
      numeroPage, urlProfil: `https://www.linkedin.com/in/synthetique-${numeroPage}-${index + 1}/`, rang: index + 1,
    })),
    doublonsCartes: 0,
    pageSuivanteProposee: numeroPage < 10,
    aucunResultatAffiche: false,
  }));
  etat.recherche = fusionnerPages(pages, 10);
  const experiences = Array.from({ length: 25 }, (_, index) => ({
    poste: `Poste ${index + 1}`, employeur: "Employeur fictif", periode: "2010 – 2015", description: "é".repeat(180),
  }));
  etat.fiches = etat.recherche.cibles.map((cible) => ({
    cible, statut: "lue",
    profil: { nom: "Profil fictif", intitule: null, employeurActuel: null, localisation: null, experiences },
  }));
  etat.statut = "termine";
  try {
    await sauverEtat(dossier, etat);
    const chemin = join(dossier, "etat.json");
    assert.ok((await stat(chemin)).size > 1_000_000);
    assert.equal((await lireEtat(dossier))?.fiches.length, 200);
    await truncate(chemin, 8_000_001);
    await assert.rejects(() => lireEtat(dossier), /Fichier d’état inattendu/);
  } finally {
    const destination = await realpath(dossier);
    assert.equal(destination, dossier);
    assert.equal(dirname(destination), tmp);
    await rm(destination, { recursive: true, force: true });
  }
});

test("la taille UTF-8 et le verrou sont vérifiés avant remplacement du point durable", async () => {
  const tmp = await realpath(tmpdir());
  const dossier = await mkdtemp(join(tmp, "captain-data-limite-"));
  const etat = nouvelEtat();
  const avecRemplissage = etat as typeof etat & { remplissage: string };
  try {
    avecRemplissage.remplissage = "";
    const tailleBase = Buffer.byteLength(JSON.stringify(etat, null, 2) + "\n", "utf8");
    const disponible = 8_000_000 - tailleBase;
    avecRemplissage.remplissage = "é".repeat(Math.floor(disponible / 2)) + (disponible % 2 ? "x" : "");
    await sauverEtat(dossier, etat);
    const chemin = join(dossier, "etat.json");
    assert.equal((await stat(chemin)).size, 8_000_000);
    const precedent = await readFile(chemin, "utf8");
    avecRemplissage.remplissage += "x";
    await assert.rejects(() => sauverEtat(dossier, etat), /supérieur à 8 000 000 octets/);
    assert.equal(await readFile(chemin, "utf8"), precedent);
    avecRemplissage.remplissage = "test";
    await assert.rejects(() => sauverEtat(dossier, etat, () => { throw new Error("Verrou perdu"); }), /Verrou perdu/);
    assert.equal(await readFile(chemin, "utf8"), precedent);
    assert.deepEqual((await readdir(dossier)).sort(), ["etat.json"]);
  } finally {
    const destination = await realpath(dossier);
    assert.equal(destination, dossier);
    assert.equal(dirname(destination), tmp);
    await rm(destination, { recursive: true, force: true });
  }
});
