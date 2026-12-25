import assert from "node:assert/strict";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { creerApi } from "./api.ts";
import { Incident, urlRecherchePage } from "./contrat.ts";
import { navigateurChoisi } from "./installation.ts";
import type { Browser, Page } from "puppeteer-core";
import { completerProfil, lienSousPageValide, lireProfil, lireRecherche, lireRenduProfil, ouvrirNavigateur, relireFicheEnDefilant, surveiller429 } from "./navigateur.ts";
import { creerServiceWorkflows } from "./service-workflows.ts";
import { navigation } from "./navigation-commune.ts";
import { lireSociete } from "./parcours-societes.ts";
import { fusionnerRendusSociete, lireRenduSociete } from "./societes-extraction.ts";

async function lireEntetePage(page: Page) {
  return (await page.evaluate(lireRenduProfil)).profil;
}

async function supprimerProfilTemporaire(profilTemporaire: string, racineTemporaire: string): Promise<void> {
  const destination = await realpath(profilTemporaire);
  if (destination !== profilTemporaire || dirname(destination) !== racineTemporaire) {
    throw new Error("Le profil de test a quitté son dossier temporaire.");
  }
  await rm(destination, { recursive: true, force: true, maxRetries: 3 });
}

async function avecNavigateurLocal<T>(verifier: (navigateur: Browser) => Promise<T>): Promise<T> {
  const executable = await navigateurChoisi();
  const racineTemporaire = await realpath(tmpdir());
  const profilTemporaire = await mkdtemp(join(racineTemporaire, "captain-data-v03-"));
  try {
    const navigateur = await ouvrirNavigateur(executable, profilTemporaire);
    try {
      return await verifier(navigateur);
    } finally {
      await navigateur.close();
    }
  } finally {
    await supprimerProfilTemporaire(profilTemporaire, racineTemporaire);
  }
}

test("lit les champs disponibles d'une société et conserve les champs absents à null", () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    try {
      await page.setContent(`<main><h1>Entreprise test</h1><section><h2>Présentation</h2><p>Description test</p></section>
        <dl><dt>Secteur</dt><dd>Logiciel</dd><dt>Siège social</dt><dd>Paris</dd><dt>Fondée en</dt><dd>2010</dd></dl></main>`);
      const societe = await page.evaluate(lireRenduSociete);
      assert.equal(societe?.nom, "Entreprise test");
      assert.equal(societe?.description, "Description test");
      assert.equal(societe?.secteur, "Logiciel");
      assert.equal(societe?.siege, "Paris");
      assert.equal(societe?.fondation, "2010");
      assert.equal(societe?.site, null);
      await page.setContent(`<title>Entreprise test : À propos | LinkedIn</title><main><h2>Entreprise test</h2>
        <div><div><h2>Vue d’ensemble</h2></div><div><div><p>Description réelle</p>
        <div><div><p>Secteur</p></div><div><p>Logiciel</p></div></div>
        <div><div><p>Fondé</p></div><div><p>2019</p></div></div>
        <div><div><p>Site web</p></div><div><a>https://example.com/</a></div></div></div></div></div></main>`);
      const rendu = await page.evaluate(lireRenduSociete);
      assert.equal(rendu?.description, "Description réelle");
      assert.equal(rendu?.secteur, "Logiciel");
      assert.equal(rendu?.fondation, "2019");
      assert.equal(rendu?.site, "https://example.com/");
      await page.setContent("<title>Entreprise test : À propos | LinkedIn</title><main><h2>Entreprise test</h2><h2>Vue d’ensemble</h2></main>");
      assert.equal((await page.evaluate(lireRenduSociete))?.nom, "Entreprise test");
      await page.setContent("<title>Entreprise test : À propos | LinkedIn</title><main><h2>Entreprise test</h2><h2>Entreprise test</h2></main>");
      assert.equal(await page.evaluate(lireRenduSociete), null);
      await page.setContent("<main><p>En attente</p></main>");
      assert.equal(await page.evaluate(lireRenduSociete), null);
    } finally {
      await page.close();
    }
  }));

test("combine l’accueil et À propos dans les rendus français et anglais", () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    try {
      await page.setContent(`<main><section class="org-top-card">
        <h1>Atelier Exemple</h1>
        <p class="org-top-card-summary__tagline" hidden>Slogan masqué</p>
        <p class="org-top-card-summary__tagline">Des outils pour les ateliers</p>
        <p><span>Services informatiques</span> · <span>Lille</span> · <span>1\u202f234 abonnés</span></p>
      </section>
      <section><h2>Publications</h2><p>999\u202f999 abonnés</p><p>777 membres associés</p>
        <dl><dt>Abonnés</dt><dd>8888</dd><dt>Associated members</dt><dd>666</dd></dl>
        <ul><li>100, avenue Hors Sujet</li></ul></section>
      <section><h2>Lieux (2)</h2><ul>
        <li class="org-location-card"><h3>Principal</h3><address>2, rue Exemple<br>Lille, France</address>
          <a href="/itineraire">Obtenir l’itinéraire</a></li>
        <li hidden><address>7, rue Masquée</address></li>
        <li><address>2, rue Exemple<br>Lille, France</address></li>
      </ul></section></main>`);
      const accueil = await page.evaluate(lireRenduSociete);
      assert.ok(accueil);
      assert.equal(accueil.slogan, "Des outils pour les ateliers");
      assert.equal(accueil.abonnes, "1 234");
      assert.equal(accueil.membres, null);
      assert.equal(accueil.siege, null);
      assert.deepEqual(accueil.lieux, ["2, rue Exemple Lille, France"]);

      await page.setContent(`<title>Atelier Exemple: About | LinkedIn</title><main>
        <section><h2>Overview</h2><p>Workshop software.</p>
        <dl><dt>Industry</dt><dd>Software Development</dd>
          <dt>Company size</dt><dd>51–200 employees</dd><dd><a href="/company/atelier-exemple/people/">75 associated members</a></dd>
          <dt>Headquarters</dt><dd>Paris</dd><dt>Founded</dt><dd>2018</dd>
        </dl></section>
        <section><h2>Locations</h2><ul>
          <li class="org-location-card"><h3>Primary</h3>
            <div class="org-location-card__address-space">42 Example Road<br>Paris, France</div>
            <a href="/directions">Get directions</a></li>
          <li><p>8 Sample Street, London</p></li>
        </ul></section>
      </main>`);
      const apropos = await page.evaluate(lireRenduSociete, accueil.nom);
      assert.ok(apropos);
      assert.deepEqual(fusionnerRendusSociete(apropos, accueil), {
        nom: "Atelier Exemple", slogan: "Des outils pour les ateliers", secteur: "Software Development",
        description: "Workshop software.", site: null, taille: "51–200 employees", membres: "75", siege: "Paris",
        type: null, fondation: "2018", specialites: null, abonnes: "1 234",
        lieux: ["42 Example Road Paris, France", "8 Sample Street, London"],
      });

      await page.setContent(`<main><header><h1>Atelier Exemple</h1>
        <p>Archives 2026</p><p style="display:none">3,2 k abonnés</p></header>
        <aside><dl><dt>Abonnés</dt><dd>2500</dd></dl></aside>
        <section><h2>À propos</h2><p>Présentation de l’atelier.</p>
          <dl><dt>Taille de l’entreprise</dt><dd>11–50 employés</dd><dt>Fondée en</dt><dd>2011</dd></dl></section>
        <section><h2>Événements</h2><p>2 345 abonnés</p><p>67 membres associés</p>
          <dl><dt>Abonnés</dt><dd>23</dd><dt>Membres associés</dt><dd>67</dd><dt>Slogan</dt><dd>Fausse accroche</dd></dl>
          <address>23, rue de la Conférence</address></section></main>`);
      const incomplet = await page.evaluate(lireRenduSociete);
      assert.equal(incomplet?.abonnes, null);
      assert.equal(incomplet?.slogan, null);
      assert.equal(incomplet?.taille, "11–50 employés");
      assert.equal(incomplet?.membres, null);
      assert.equal(incomplet?.siege, null);
      assert.equal(incomplet?.fondation, "2011");
      assert.deepEqual(incomplet?.lieux, []);
    } finally {
      await page.close();
    }
  }));

test("lit le slogan et les lieux d’une carte organisation rendue en blocs", () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    try {
      await page.setContent(`<main><div id="pages.topCard.societe-fictive"><div>
        <h2>Atelier Exemple</h2><p>Les outils des équipes créatives</p>
        <div><p>Logiciels · Paris · 1 234 abonnés</p></div>
      </div></div>
      <div><div><h2>Lieux</h2></div><div><div><h3>France</h3><div>Principal</div><p>Paris</p></div>
        <div><h3>Belgique</h3><p>Bruxelles</p></div>
        <div hidden><h3>Italie</h3><p>Rome</p></div></div>
        <div><div><h3>Faux lieu</h3><p>Ne pas lire</p></div></div></div></main>`);
      const societe = await page.evaluate(lireRenduSociete);
      assert.equal(societe?.nom, "Atelier Exemple");
      assert.equal(societe?.slogan, "Les outils des équipes créatives");
      assert.equal(societe?.abonnes, "1 234");
      assert.equal(societe?.siege, null);
      assert.deepEqual(societe?.lieux, ["Paris, France", "Bruxelles, Belgique"]);

      await page.setContent(`<main><div id="pages.topCard.societe-fictive"><div>
        <h2>Atelier Exemple</h2><p>123 abonnés</p><div><p>Logiciels</p></div>
      </div></div><div><h2>Autre zone</h2><p>Une autre accroche</p></div></main>`);
      const sansSlogan = await page.evaluate(lireRenduSociete);
      assert.equal(sansSlogan?.slogan, null);
      assert.equal(sansSlogan?.abonnes, "123");
    } finally {
      await page.close();
    }
  }));

test("attend le rendu d’À propos même quand le nom de l’accueil est connu", () =>
  avecNavigateurLocal(async (navigateur) => {
    const url = "https://www.linkedin.com/company/atelier-fictif/";
    const accueil = '<main><header><h1>Atelier fictif</h1><p class="org-top-card-summary__tagline">Accroche</p></header></main>';
    const scenarios = [
      { contenu: '<main></main><script>setTimeout(() => { document.querySelector("main").innerHTML = "<section><h2>Overview</h2><dl><dt>Industry</dt><dd>Software</dd></dl></section>"; }, 850);</script>',
        secteur: "Software" },
      { contenu: "<main><h1>Atelier fictif</h1><section><h2>À propos</h2></section></main>", secteur: null },
    ];
    for (const { contenu, secteur } of scenarios) {
      const page = await navigateur.newPage();
      const requetes: string[] = [];
      await page.setRequestInterception(true);
      page.on("request", (requete) => {
        if (requete.isInterceptResolutionHandled()) return;
        const destination = requete.url();
        if (destination !== url && destination !== `${url}about/`) {
          void requete.abort().catch(() => undefined);
          return;
        }
        requetes.push(destination);
        const body = "<!doctype html><title>Atelier fictif: About | LinkedIn</title>" + (destination === url ? accueil : contenu);
        void requete.respond({ status: 200, contentType: "text/html; charset=utf-8", body }).catch(() => undefined);
      });
      const navigateurFixture = new Proxy(navigateur, {
        get(cible, propriete) {
          return propriete === "newPage" ? async () => page : Reflect.get(cible, propriete, cible);
        },
      });
      const resultat = await lireSociete(navigateurFixture, url);
      assert.equal(resultat.profil.nom, "Atelier fictif");
      assert.equal(resultat.profil.slogan, "Accroche");
      assert.equal(resultat.profil.secteur, secteur);
      assert.deepEqual(requetes, [url, `${url}about/`]);
    }
  }));

for (const [annonce, statut] of [[30, "lue"], [31, "partielle"]] as const) test(`lit les compétences chargées au-delà de deux défilements (${statut})`, { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const profil = "https://www.linkedin.com/in/profil-local/";
    const page = await navigateur.newPage();
    await page.setRequestInterception(true);
    page.on("request", (requete) => {
      if (requete.isInterceptResolutionHandled()) return;
      const url = requete.url();
      if (url !== profil && url !== profil + "details/skills/") {
        void requete.abort().catch(() => undefined);
        return;
      }
      const contenu = url === profil
        ? `<main><section><h1>Profil local</h1></section><section><h2>Compétences (${annonce})</h2><a href="${profil}details/skills/">Voir les ${annonce} compétences</a></section></main>`
        : `<main><section><p>Compétences</p><div id="liste"></div></section></main>
          <script>
            let nombre = 0;
            function ajouter() {
              if (nombre >= 30) return;
              for (let i = 0; i < 10; i++) {
                const ligne = document.createElement('p');
                ligne.textContent = 'Compétence ' + (++nombre);
                ligne.style.height = '180px';
                document.querySelector('#liste').append(ligne);
              }
            }
            ajouter();
            window.addEventListener('scroll', () => {
              if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 200) ajouter();
            });
          </script>`;
      void requete.respond({ status: 200, contentType: "text/html; charset=utf-8", body: "<!doctype html>" + contenu }).catch(() => undefined);
    });
    await page.goto(profil);
    const liensInitiaux = (await page.evaluate(lireRenduProfil)).liens;
    assert.equal(liensInitiaux?.skills.url, profil + "details/skills/", await page.evaluate(() => document.body.innerText));
    const navigateurFixture = new Proxy(navigateur, {
      get(cible, propriete) {
        if (propriete === "newPage") return async () => page;
        return Reflect.get(cible, propriete, cible);
      },
    });
    const resultat = await lireProfil(navigateurFixture, { numeroPage: 1, rang: 1, urlProfil: profil });
    assert.equal(resultat.competences?.length, 30, JSON.stringify(resultat.lectureDetail));
    assert.equal(resultat.lectureDetail?.competences.statut, statut);
  }),
);

test("une sous-page temporairement indisponible conserve le profil pour reprise", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const profil = "https://www.linkedin.com/in/profil-local/";
    const page = await navigateur.newPage();
    await page.setRequestInterception(true);
    page.on("request", (requete) => {
      if (requete.isInterceptResolutionHandled()) return;
      const url = requete.url();
      if (url === profil) {
        void requete.respond({ status: 200, contentType: "text/html; charset=utf-8", body: `<main><section><h1>Profil local</h1></section><section><h2>Compétences (30)</h2><a href="${profil}details/skills/">Voir les 30 compétences</a></section></main>` }).catch(() => undefined);
      } else if (url === profil + "details/skills/") {
        void requete.respond({ status: 503, contentType: "text/html; charset=utf-8", body: "<main>Temporairement indisponible</main>" }).catch(() => undefined);
      } else {
        void requete.abort().catch(() => undefined);
      }
    });
    const navigateurFixture = new Proxy(navigateur, {
      get(cible, propriete) {
        if (propriete === "newPage") return async () => page;
        return Reflect.get(cible, propriete, cible);
      },
    });
    await assert.rejects(lireProfil(navigateurFixture, { numeroPage: 1, rang: 1, urlProfil: profil }), (erreur: unknown) =>
      erreur instanceof Incident && erreur.code === "temporarily_unavailable"
        && erreur.profilPartiel?.nom === "Profil local" && erreur.rubriquesEnAttente?.includes("competences") === true);
  }),
);

test("les erreurs temporaires de recherche restent relançables", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    for (const statut of [502, 503, 504]) {
      const page = await navigateur.newPage();
      await page.setRequestInterception(true);
      page.on("request", (requete) => {
        if (!requete.isInterceptResolutionHandled()) {
          void requete.respond({ status: statut, contentType: "text/html", body: "<main>Indisponible</main>" }).catch(() => undefined);
        }
      });
      await assert.rejects(navigation(page, urlRecherchePage(1), "recherche", false), (erreur: unknown) =>
        erreur instanceof Incident && erreur.code === "temporarily_unavailable" && erreur.etape === "recherche");
      await page.close();
    }
  }),
);

test("rouvre la page 9 consignée puis suit le bouton Page 10 et lit sa liste sémantique", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    const pageNeuf = urlRecherchePage(9);
    const pageDix = urlRecherchePage(10);
    const visites: string[] = [];
    await page.setRequestInterception(true);
    page.on("request", (requete) => {
      if (requete.isInterceptResolutionHandled()) return;
      const url = requete.url();
      if (url !== pageNeuf && url !== pageDix) {
        void requete.abort().catch(() => undefined);
        return;
      }
      visites.push(url);
      const contenu = url === pageNeuf
        ? `<article data-view-name="people-search-result"><a href="/in/profil-neuf/">Neuf</a></article>
          <button aria-label="Page 10" hidden onclick="location.href = '/company/bouton-masque/'">10</button>
          <ul><li><button id="en-chargement" aria-label="Page 10" style="pointer-events: none"
            onclick="location.href = '/company/bouton-non-actif/'">10</button></li></ul>
          <script>setTimeout(() => {
            const bouton = document.createElement('button');
            bouton.setAttribute('aria-label', 'Page 10');
            bouton.textContent = '10';
            bouton.onclick = () => { location.href = ${JSON.stringify(pageDix)}; };
            document.querySelector('#en-chargement').replaceWith(bouton);
          }, 400);</script>`
        : `<div role="list"><div><div role="listitem"><div><a href="/in/profil-dix-a/">Dix A</a></div></div>
          <div role="listitem"><div><a href="/in/profil-dix-b/">Dix B</a></div></div></div></div>
          <aside><div role="list"><div role="listitem"><a href="/in/recommande/">Recommandé</a></div></div></aside>
          <nav><div role="list"><div role="listitem"><a href="/in/hors-liste/">Hors liste</a></div></div></nav>`;
      void requete.respond({ status: 200, contentType: "text/html", body: `<!doctype html><main>${contenu}</main>` })
        .catch(() => undefined);
    });
    await assert.rejects(() => lireRecherche(page, 10, 8), { code: "redirect_unexpected" });
    assert.deepEqual(visites, []);
    const rendu = await lireRecherche(page, 10, 9);
    assert.deepEqual(visites, [pageNeuf, pageDix]);
    assert.equal(rendu.numeroPage, 10);
    assert.deepEqual(rendu.liens.map(({ rang, urlProfil }) => [rang, new URL(urlProfil).pathname]), [
      [1, "/in/profil-dix-a/"], [2, "/in/profil-dix-b/"],
    ]);
  }),
);

test("une requête HTTP locale ouvre réellement Puppeteer sur une page neutre", { timeout: 60_000 }, async () => {
  const api = creerApi(creerServiceWorkflows());

  // Cette route n’existe que dans le processus du test.
  api.post("/__test/navigateur", () =>
    avecNavigateurLocal(async (navigateur) => {
      const page = await navigateur.newPage();
      await page.setRequestInterception(true);
      page.on("request", (requete) => {
        if (!requete.isInterceptResolutionHandled()) {
          void requete.abort().catch(() => undefined);
        }
      });
      assert.equal(page.url(), "about:blank");
      await page.setContent("<!doctype html><title>Diagnostic navigateur local</title>");
      return { page: page.url(), titre: await page.title() };
    }),
  );

  try {
    const adresse = await api.listen({ host: "127.0.0.1", port: 0 });
    const accueil = await fetch(adresse + "/", { signal: AbortSignal.timeout(10_000) });
    assert.equal(accueil.status, 200);
    assert.equal((await accueil.json()).collecte, "desactivee");

    const diagnostic = await fetch(adresse + "/__test/navigateur", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: AbortSignal.timeout(45_000),
    });
    assert.equal(diagnostic.status, 200);
    assert.deepEqual(await diagnostic.json(), {
      page: "about:blank",
      titre: "Diagnostic navigateur local",
    });
  } finally {
    await api.close();
  }
});

test("Chrome arrête l’onglet sur un vrai 429 Fetch, XHR ou document de l’origine locale autorisée", { timeout: 60_000 }, async () => {
  const api = creerApi(creerServiceWorkflows());
  api.get("/__test/page", async (_requete, reponse) => reponse.type("text/html").send("<!doctype html><title>Fixture locale</title>"));
  api.get("/__test/style.css", async (_requete, reponse) => reponse.code(429).type("text/css").send(""));
  api.get("/__test/limite", async (_requete, reponse) => reponse.code(429).send({ message: "Limite locale de test" }));
  const origine = await api.listen({ host: "127.0.0.1", port: 0 });

  try {
    await avecNavigateurLocal(async (navigateur) => {
      for (const typeRequete of ["fetch", "xhr", "document"] as const) {
        const page = await navigateur.newPage();
        await page.setRequestInterception(true);
        page.on("request", (requete) => {
          if (requete.isInterceptResolutionHandled()) return;
          void (requete.url().startsWith(origine + "/") ? requete.continue() : requete.abort()).catch(() => undefined);
        });
        const etape = typeRequete === "document" ? "recherche" : "profil";
        const verifierAutreOrigine = surveiller429(page, etape, "http://127.0.0.1:0");
        const verifier = surveiller429(page, etape, origine);
        const style = page.waitForResponse((reponse) => reponse.url() === origine + "/__test/style.css", { timeout: 5000 });
        await page.goto(origine + "/__test/page");
        await page.evaluate(() => {
          const lien = document.createElement("link");
          lien.rel = "stylesheet";
          lien.href = "/__test/style.css";
          document.head.append(lien);
        });
        assert.equal((await style).status(), 429);
        assert.equal(page.isClosed(), false);
        verifier();

        const fermeture = new Promise<void>((termine, echoue) => {
          const delai = setTimeout(() => echoue(new Error("L’onglet n’a pas été fermé à la réception du 429.")), 5000);
          page.once("close", () => { clearTimeout(delai); termine(); });
        });
        if (typeRequete === "document") {
          void page.goto(origine + "/__test/limite").catch(() => undefined);
        } else {
          void page.evaluate((type) => {
            if (type === "fetch") {
              void fetch("/__test/limite").catch(() => undefined);
            } else {
              const requete = new XMLHttpRequest();
              requete.open("GET", "/__test/limite");
              requete.send();
            }
          }, typeRequete).catch(() => undefined);
        }
        await fermeture;
        verifierAutreOrigine();
        assert.throws(verifier, (erreur: unknown) => erreur instanceof Incident
          && erreur.etape === etape
          && erreur.code === "rate_limited"
          && erreur.limitationHttp?.statutHttp === 429
          && erreur.limitationHttp.typeRequete === typeRequete);
      }
    });
  } finally {
    await api.close();
  }
});

test("le lecteur reconnaît la carte profil et ignore les titres visibles hors de la carte", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    const sansSections = {
      ville: null, region: null, pays: null, zoneLocalisation: null, experiences: null, formations: null, competences: null,
    };
    await page.setContent(`<main>
      <h2>Autre section</h2>
      <div data-view-name="profile-top-card" style="display: contents">
        <section>
          <div>
            <div data-view-name="profile-top-card-verified-badge">
              <div><h2 hidden>Titre masqué</h2><h2>Camille Exemple</h2></div>
            </div>
            <p>Direction technique</p>
            <p hidden>Texte masqué</p>
          </div>
          <div><p>Région</p><p>Relations</p></div>
        </section>
      </div>
    </main>`);
    assert.deepEqual(await lireEntetePage(page), {
      ...sansSections,
      nom: "Camille Exemple",
      intitule: "Direction technique",
      localisation: null,
      employeurActuel: null,
      urlEmployeurActuel: null,
      posteActuel: null,
      formation: null,
      aPropos: null,
      degreRelation: null,
    });

    await page.setContent(`<main><section>
      <h1 hidden>Titre masqué</h1>
      <h1>Claude Exemple</h1>
      <div data-testid="profile-headline">Ingénierie</div>
      <div data-testid="profile-location">France</div>
    </section></main>`);
    assert.deepEqual(await lireEntetePage(page), {
      ...sansSections,
      nom: "Claude Exemple",
      intitule: "Ingénierie",
      localisation: "France",
      pays: "France",
      employeurActuel: null,
      urlEmployeurActuel: null,
      posteActuel: null,
      formation: null,
      aPropos: null,
      degreRelation: null,
    });

    await page.setContent(`<title>(2) Dominique Exemple | LinkedIn</title><main>
      <h2>Autre section</h2>
      <div>
        <div style="display: contents"><div><h2>Dominique Exemple</h2></div><p>· 2e</p></div>
        <div hidden>Badge</div>
        <p>Architecture logicielle</p>
      </div>
    </main>`);
    assert.deepEqual(await lireEntetePage(page), {
      ...sansSections,
      nom: "Dominique Exemple",
      intitule: "Architecture logicielle",
      localisation: null,
      employeurActuel: null,
      urlEmployeurActuel: null,
      posteActuel: null,
      formation: null,
      aPropos: null,
      degreRelation: 2,
    });

    await page.setContent(`<title>Camille Exemple | LinkedIn</title><main>
      <section>
        <div><h2>Camille Exemple</h2></div><p>Direction technique</p>
        <div><p>Région Exemple</p><p>·</p><p><a href="/contact">Coordonnées</a></p></div>
      </section>
      <section>
        <div><h2>Expérience</h2></div>
        <div>
          <div><p>Ancien poste</p><p>Entreprise précédente</p><p>2020 – 2021</p>
            <a href="https://www.linkedin.com/company/ancienne/">Entreprise précédente</a></div>
          <div><p>Poste actuel</p><p>Entreprise Exemple · Temps plein</p><p>2022 – aujourd’hui</p>
            <a href="https://www.linkedin.com/company/entreprise-exemple/people/?source=test">Entreprise Exemple</a></div>
        </div>
      </section>
      <section><div><h2>Formation</h2></div><div>
        <a href="https://www.linkedin.com/school/ecole-exemple/">École Exemple</a>
      </div></section>
      <section><div><h2>Infos</h2></div><div><p>Présentation professionnelle.</p></div></section>
    </main>`);
    assert.deepEqual(await lireEntetePage(page), {
      ...sansSections,
      nom: "Camille Exemple",
      intitule: "Direction technique",
      localisation: "Région Exemple",
      employeurActuel: "Entreprise Exemple",
      urlEmployeurActuel: "https://www.linkedin.com/company/entreprise-exemple/",
      posteActuel: "Poste actuel",
      formation: "École Exemple",
      aPropos: "Présentation professionnelle.",
      degreRelation: null,
      experiences: [
        { poste: "Ancien poste", employeur: "Entreprise précédente", periode: "2020 – 2021" },
        { poste: "Poste actuel", employeur: "Entreprise Exemple", periode: "2022 – aujourd’hui", typeContrat: "Temps plein" },
      ],
      formations: [{ etablissement: "École Exemple", diplomeDomaine: null, periode: null }],
    });

    await page.setContent(`<main><section><div><h1>Camille Exemple</h1><p>· 3e+</p></div></section>
      <section><div><h2>Expérience</h2></div><div>
        <a href="https://www.linkedin.com/company/entreprise-exemple/people/">
          <div><div><p>Direction des opérations</p><p>Entreprise Exemple</p></div><p>2023 – présent</p></div>
        </a>
        <a href="https://www.linkedin.com/company/ancienne/">Ancienne organisation</a>
      </div></section>
    </main>`);
    const avecGroupe = await lireEntetePage(page);
    assert.equal(avecGroupe?.posteActuel, "Direction des opérations");
    assert.equal(avecGroupe?.employeurActuel, "Entreprise Exemple");
    assert.equal(avecGroupe?.urlEmployeurActuel, "https://www.linkedin.com/company/entreprise-exemple/");
    assert.equal(avecGroupe?.degreRelation, 3);

    await page.setContent(`<main><h1>Camille Exemple</h1>
      <section><div><h2>Expérience</h2></div><div>
        <div><div><p>CTO</p><p>Entreprise Exemple</p></div><p>2023 – aujourd’hui</p></div>
      </div></section>
      <section><div><h2>Infos</h2></div><div><p>
        <a href="https://www.linkedin.com/company/entreprise-exemple/">Entreprise Exemple</a>
        <a href="https://example.org/company/entreprise-exemple/">Entreprise Exemple</a>
      </p></div></section>
    </main>`);
    const avecLienCorrobore = await lireEntetePage(page);
    assert.equal(avecLienCorrobore?.posteActuel, "CTO");
    assert.equal(avecLienCorrobore?.employeurActuel, "Entreprise Exemple");
    assert.equal(avecLienCorrobore?.urlEmployeurActuel, "https://www.linkedin.com/company/entreprise-exemple/");

    await page.setContent(`<main>
      <h1>Camille Exemple</h1>
      <section><div><h2>Expérience</h2></div><div>
        <div>
          <div><p>Poste actuel</p><p>2022 – aujourd’hui</p></div>
          <div><p>Ancien poste</p><p>2020 – 2021</p>
            <a href="https://www.linkedin.com/company/ancienne/">Entreprise précédente</a></div>
        </div>
      </div></section>
    </main>`);
    const sansEmployeur = await lireEntetePage(page);
    assert.equal(sansEmployeur?.posteActuel, "Poste actuel");
    assert.equal(sansEmployeur?.employeurActuel, null);
    assert.equal(sansEmployeur?.urlEmployeurActuel, null);

    await page.setContent(`<main>
      <section><h1>Camille Exemple</h1><p data-testid="profile-current-company">Organisation de l’en-tête</p></section>
      <section><div><h2>Expérience</h2></div><div>
        <a href="https://www.linkedin.com/company/autre-organisation/"><div><p>Poste actuel</p><p>2023 – présent</p></div></a>
      </div></section>
      <aside><p>· 3e+</p></aside>
    </main>`);
    const sansMauvaiseAssociation = await lireEntetePage(page);
    assert.equal(sansMauvaiseAssociation?.employeurActuel, "Organisation de l’en-tête");
    assert.equal(sansMauvaiseAssociation?.urlEmployeurActuel, null);
    assert.equal(sansMauvaiseAssociation?.degreRelation, null);

    await page.setContent(`<title>Mathieu Flamant | LinkedIn</title><main><section><a><h2>Mathieu (Mat) Flamant</h2></a></section></main>`);
    assert.equal((await lireEntetePage(page))?.nom, "Mathieu (Mat) Flamant");
    await page.setContent(`<title>Mathieu Flamant | LinkedIn</title><main><section><h2>Mathieu (Mat) Flamant</h2><h2>Mathieu Flamant</h2></section></main>`);
    assert.equal(await lireEntetePage(page), null);
    await page.setContent(`<title>Une autre section | LinkedIn</title><main>
      <h2>Une autre section</h2>
      <section data-view-name="profile-top-card"><h2>Activité</h2></section>
    </main>`);
    assert.equal(await lireEntetePage(page), null);
  }),
);

test("associe l’URL au poste en cours après défilement, même avec un ancien employeur homonyme", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    await page.setContent(`<main>
      <section data-view-name="profile-top-card"><h1>Profil fictif</h1><p>CTO at Entreprise Exemple</p>
        <button onclick="this.remove()">Entreprise Exemple</button></section>
      <div style="height: 1400px"></div>
      <section><h2>Expérience</h2><article><p>Architecture</p><p>Entreprise Exemple</p><p>2015 – 2019</p>
        <a href="https://www.linkedin.com/company/ancien-employeur/">Entreprise Exemple</a></article></section>
      <script>
        window.addEventListener('scroll', () => {
          if (window.scrollY < 700 || document.querySelector('#poste-actuel')) return;
          document.querySelector('article').insertAdjacentHTML('beforebegin',
            '<article id="poste-actuel"><a href="https://www.linkedin.com/company/123456/people/?source=test" aria-label="Logo de Entreprise Exemple"><span>Logo</span></a>' +
            '<div><div><p>CTO</p><p>Entreprise Exemple</p></div><div><p>juil. 2019 – aujourd’hui · 5 ans</p></div></div></article>');
        });
      </script></main>`);
    const initial = await lireEntetePage(page);
    assert.equal(initial?.employeurActuel, "Entreprise Exemple");
    assert.equal(initial?.urlEmployeurActuel, null);
    assert.equal(initial?.posteActuel, null);

    let rendu = initial;
    let lectures = 0;
    for await (const actualise of relireFicheEnDefilant(page, () => page.evaluate(lireRenduProfil), async () => {})) {
      lectures++;
      assert.equal(page.url(), "about:blank");
      if (rendu && actualise.profil?.nom === rendu.nom) rendu = completerProfil(rendu, actualise.profil);
      if (rendu?.urlEmployeurActuel) break;
    }
    assert.ok(lectures >= 2 && lectures <= 10);
    assert.equal(await page.$eval("button", (bouton) => bouton.textContent), "Entreprise Exemple");
    assert.equal(rendu?.posteActuel, "CTO");
    assert.equal(rendu?.urlEmployeurActuel, "https://www.linkedin.com/company/123456/");
    assert.deepEqual(rendu?.experiences?.map(({ poste }) => poste).sort(), ["Architecture", "CTO"]);

    await page.setContent(`<main><section data-view-name="profile-top-card"><h1>Profil fictif</h1>
      <p>CTO at Entreprise Exemple</p><button>Entreprise Exemple</button></section>
      <section><h2>Expérience</h2><a href="https://www.linkedin.com/company/123456/">
        CTO Entreprise Exemple juil. 2019 - aujourd’hui · 5 ans</a></section></main>`);
    const carteAplatie = await lireEntetePage(page);
    assert.deepEqual(carteAplatie?.experiences, [{ poste: "CTO", employeur: "Entreprise Exemple", periode: "juil. 2019 - aujourd’hui" }]);
    assert.equal(carteAplatie?.urlEmployeurActuel, "https://www.linkedin.com/company/123456/");
  }),
);

test("lit les cartes professionnelles rendues et complète les sections sans perdre les premières valeurs", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    await page.setContent(`<main>
      <section><h1>Camille Exemple</h1><p data-testid="profile-location">Paris, Île-de-France, France</p></section>
      <aside><section><h2>Formation</h2><div><p>École annexe</p><p>2005 – 2007</p></div></section></aside>
      <div role="complementary"><section><h2>Expérience</h2><div><p>Poste annexe</p><p>2000 – 2010</p></div></section></div>
      <section><div><h2>Expérience</h2></div><div>
        <div><p>Direction technique</p><p>Employeur Exemple · CDI</p><p>mai 2022 - juil. 2026 · 4 ans 3 mois</p><p>Hybride</p></div>
        <article><p>Groupe Exemple</p><p>7 ans</p><ul>
          <li><div><p>Architecte</p></div><div><p>janv. 2020 – avr. 2022</p></div></li>
          <li><div><p>Développement</p></div><div><p>2015 — 2020</p></div></li>
        </ul></article>
      </div></section>
      <section><div><h2>Formation</h2></div><div>
        <div><div><p>Institut Exemple</p><p>Master, Génie logiciel</p></div><div><p>2010 – 2012</p></div><p>Compétences : développement</p></div>
        <div><div><p>École Exemple</p></div><div><p>2007 – 2010</p></div></div>
      </div></section>
      <section><div><h2>Compétences (7)</h2></div><div>
        <div><p>Architecture logicielle</p><div role="list"><div role="listitem"><p>3 recommandations</p><p>Autre personne</p></div></div></div>
        <div><p>TypeScript</p><p hidden>Invisible</p></div>
        <a href="/details/skills/"><p>Afficher les 7 compétences</p></a>
      </div></section>
    </main>`);

    const initial = await lireEntetePage(page);
    assert.ok(initial);
    assert.equal(initial.ville, "Paris");
    assert.equal(initial.region, "Île-de-France");
    assert.equal(initial.pays, "France");
    assert.equal(initial.formation, "Institut Exemple");
    assert.deepEqual(initial.experiences, [
      { poste: "Direction technique", employeur: "Employeur Exemple", periode: "mai 2022 - juil. 2026", typeContrat: "CDI" },
      { poste: "Architecte", employeur: null, periode: "janv. 2020 – avr. 2022" },
      { poste: "Développement", employeur: null, periode: "2015 — 2020" },
    ]);
    assert.deepEqual(initial.formations, [
      { etablissement: "Institut Exemple", diplomeDomaine: "Master, Génie logiciel", periode: "2010 – 2012" },
      { etablissement: "École Exemple", diplomeDomaine: null, periode: "2007 – 2010" },
    ]);
    assert.deepEqual(initial.competences, ["Architecture logicielle", "TypeScript"]);

    for (const [lieu, pays] of [["Paris et périphérie", null], ["Île-de-France, France", "France"]]) {
      await page.setContent(`<main><section><h1>Camille Exemple</h1><p data-testid="profile-location">${lieu}</p></section></main>`);
      const partiel = await lireEntetePage(page);
      assert.ok(partiel);
      assert.equal(partiel.localisation, lieu);
      assert.equal(partiel.ville, null);
      assert.equal(partiel.region, null);
      assert.equal(partiel.pays, pays);
      assert.equal(partiel.zoneLocalisation, pays === null ? lieu : null);
      assert.equal(partiel.experiences, null);
      assert.equal(partiel.formations, null);
      assert.equal(partiel.competences, null);
      assert.deepEqual(completerProfil(initial, partiel), initial);
    }

    const complete = completerProfil(initial, {
      ...initial,
      experiences: [{ poste: "Architecte", employeur: "Groupe Exemple", periode: "janv. 2020 – avr. 2022" }],
      formations: [{ etablissement: "École Exemple", diplomeDomaine: "Licence", periode: "2007 – 2010" }],
      competences: ["TypeScript", "Architecture distribuée"],
    });
    assert.equal(complete.experiences?.length, 3);
    assert.equal(complete.experiences?.[1].employeur, "Groupe Exemple");
    assert.equal(complete.formations?.length, 2);
    assert.equal(complete.formations?.[1].diplomeDomaine, "Licence");
    assert.deepEqual(complete.competences, ["Architecture logicielle", "TypeScript", "Architecture distribuée"]);

    const avecPosteCharge = completerProfil({
      ...initial,
      posteActuel: null,
      employeurActuel: "Employeur de l’en-tête",
      urlEmployeurActuel: "https://www.linkedin.com/company/entete/",
    }, {
      ...initial,
      posteActuel: "Direction technique",
      employeurActuel: "Employeur de l’expérience",
      urlEmployeurActuel: null,
    });
    assert.equal(avecPosteCharge.employeurActuel, "Employeur de l’expérience");
    assert.equal(avecPosteCharge.urlEmployeurActuel, null);

    const avecAncienEmployeur = {
      ...initial,
      posteActuel: "Direction technique",
      employeurActuel: "Employeur de l’en-tête",
      urlEmployeurActuel: "https://www.linkedin.com/company/entete/",
    };
    const nouveauPoste = {
      ...initial,
      posteActuel: "Direction de l’ingénierie",
      employeurActuel: "Employeur de l’expérience",
      urlEmployeurActuel: "https://www.linkedin.com/company/experience/",
    };
    const posteConfirme = completerProfil(avecAncienEmployeur, nouveauPoste);
    assert.equal(posteConfirme.posteActuel, nouveauPoste.posteActuel);
    assert.equal(posteConfirme.employeurActuel, nouveauPoste.employeurActuel);
    assert.equal(posteConfirme.urlEmployeurActuel, nouveauPoste.urlEmployeurActuel);
    const posteNonConfirme = completerProfil(avecAncienEmployeur, { ...nouveauPoste, urlEmployeurActuel: null });
    assert.equal(posteNonConfirme.employeurActuel, avecAncienEmployeur.employeurActuel);
    assert.equal(posteNonConfirme.urlEmployeurActuel, avecAncienEmployeur.urlEmployeurActuel);
  }),
);

test("repère les liens de rubrique affichés et lit les contenus détaillés sans requête distante", { timeout: 60_000 }, () =>
  avecNavigateurLocal(async (navigateur) => {
    const page = await navigateur.newPage();
    const profil = "https://www.linkedin.com/in/profil-local/";
    const experience = profil + "details/experience/?isSelfProfile=true&vieweeProfileId=urn%3Ali%3Afsd_profile%3Aexemple";
    const skills = profil + "details/skills/";
    await page.setContent(`<main><section><h1>Profil local</h1></section>
      <section><h2>Expérience</h2><a href="${experience}">Afficher toutes les expériences</a>
        <a href="https://www.linkedin.com/company/annexe/">Tout afficher</a></section>
      <aside><section><h2>Compétences (3)</h2><a href="https://www.linkedin.com/in/autre/details/skills/">Tout afficher</a></section></aside>
      <section><h2>Compétences (8)</h2><a href="${skills}" hidden>Tout afficher</a>
        <a href="${skills}">Voir les 8 compétences</a></section></main>`);
    assert.deepEqual((await page.evaluate(lireRenduProfil)).liens, {
      experience: { url: experience, totalAnnonce: null }, skills: { url: skills, totalAnnonce: 8 },
    });
    assert.equal(lienSousPageValide(experience, profil, "experience"), true);
    assert.equal(lienSousPageValide(skills, profil, "skills"), true);
    for (const url of [skills + "?redirect=ailleurs", skills.replace("/profil-local/", "/autre/"),
      skills.replace("www.linkedin.com", "example.test"), "https://www.linkedin.com/company/annexe/", experience]) {
      assert.equal(lienSousPageValide(url, profil, "skills"), false);
    }

    await page.setContent(`<main><section><p>Expérience</p><article><a href="/company/exemple/">
      <p>Ingénierie</p><p>Organisation Exemple · CDI</p><p>janv. 2020 – juin 2024</p><p>Paris · Hybride</p>
      </a><p>Conception d’outils pour l’équipe et accompagnement des développeurs sur plusieurs projets.</p></article>
      <article><a href="/company/autre/"><p>Architecture</p><p>Autre organisation</p><p>2016 – 2020</p><p>Hybride</p></a></article>
      </section></main>`);
    const renduExperience = (await page.evaluate(lireRenduProfil, "experience" as const)).details;
    assert.deepEqual(renduExperience?.experiences, [
      { poste: "Ingénierie", employeur: "Organisation Exemple", periode: "janv. 2020 – juin 2024", typeContrat: "CDI", lieuTravail: "Paris", description: "Conception d’outils pour l’équipe et accompagnement des développeurs sur plusieurs projets." },
      { poste: "Architecture", employeur: "Autre organisation", periode: "2016 – 2020" },
    ]);
    await page.setContent(`<main><section><h1>Profil local</h1></section>
      <section><h2>Expérience</h2>
        <article><a href="/company/exemple/"><p>Ingénierie</p><p>Organisation Exemple · CDI</p>
        <p>janv. 2020 – juin 2024</p><p>Paris, France</p></a>
        <p>Conception d’outils pour l’équipe et accompagnement des développeurs sur plusieurs projets.</p></article>
        <article><p>Groupe</p><div><div><p>Premier poste</p><p>2015 – 2018</p><p>Hybride</p></div>
        <div><p>Deuxième poste</p><p>2018 – 2020</p><p>Management, architecture</p></div></div></article>
      </section></main>`);
    const fichePrincipale = await lireEntetePage(page);
    assert.deepEqual(fichePrincipale?.experiences?.[0], {
      poste: "Ingénierie", employeur: "Organisation Exemple", periode: "janv. 2020 – juin 2024",
      typeContrat: "CDI", lieuTravail: "Paris, France",
      description: "Conception d’outils pour l’équipe et accompagnement des développeurs sur plusieurs projets.",
    });
    assert.equal(fichePrincipale?.experiences?.[1].lieuTravail, undefined);
    assert.equal(fichePrincipale?.experiences?.[2].description, undefined);
    assert.equal(fichePrincipale?.experiences?.[2].lieuTravail, undefined);
    await page.setContent(`<main><section><p>Compétences</p><p>Architecture</p>
      <div role="listitem"><p>Recommandation indésirable</p><button>Voir plus</button></div>
      <button onclick="setTimeout(() => { this.insertAdjacentHTML('beforebegin','<p>TypeScript</p>'); this.remove(); },100)">Voir plus</button>
      </section></main>`);
    assert.deepEqual((await page.evaluate(lireRenduProfil, "skills" as const, true)).details?.competences, ["Architecture"]);
    await page.waitForFunction(() => document.querySelector("main")?.textContent?.includes("TypeScript"));
    assert.deepEqual((await page.evaluate(lireRenduProfil, "skills" as const)).details, {
      experiences: [], competences: ["Architecture", "TypeScript"], peutCharger: false,
    });

    await page.setContent(`<main><div>
      <section><section id="competences"><p>Compétences</p><p>Architecture</p>
        <div role="listitem"><button>Voir plus</button></div></section></section>
      <div><p>Profils recommandés</p><button id="bouton-recommandations" onclick="this.remove()">Voir plus</button></div>
      <aside><button>Voir plus</button></aside>
      <section aria-label="Annexe"><p>Annexe exclue</p><button>Voir plus</button></section>
      </div><button>Voir plus</button></main>`);
    await page.evaluate(lireRenduProfil, "skills" as const, true);
    assert.deepEqual((await page.evaluate(lireRenduProfil, "skills" as const)).details, {
      experiences: [], competences: ["Architecture"], peutCharger: false,
    });
    assert.equal(await page.evaluate(() => !!document.getElementById("bouton-recommandations")), true);
  }),
);
