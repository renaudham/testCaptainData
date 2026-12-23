import { lireRenduProfil } from "./rendu-profil.ts";
import type { LienSousPage, RenduProfil, RubriqueProfil } from "./rendu-profil.ts";
export { lireRenduProfil } from "./rendu-profil.ts";
import puppeteer, { TimeoutError } from "puppeteer-core";
import type { Browser, Page } from "puppeteer-core";
import { Incident, ORIGINE, PAGES_RECHERCHE, REQUETE, urlProfilCanonique, urlRecherchePage } from "./contrat.ts";
import type { Cible, Etape, ExperienceProfil, MesureSousPageProfil, NombrePages, Profil, RecherchePage } from "./contrat.ts";

const DELAI_MS = 15_000;

export async function ouvrirNavigateur(executablePath: string, userDataDir: string, gererSignaux = true): Promise<Browser> {
  try {
    return await puppeteer.launch({
      executablePath,
      userDataDir,
      headless: false,
      pipe: true,
      handleSIGINT: gererSignaux,
      handleSIGTERM: gererSignaux,
      handleSIGHUP: gererSignaux,
      // Le seul onglet initial est vide. Le profil de travail est dédié à P01.
      args: ["--no-first-run", "--no-default-browser-check"],
    });
  } catch {
    throw new Incident("navigation_error", "navigateur");
  }
}

export async function attendreFermeture(browser: Browser): Promise<void> {
  if (!browser.connected) return;
  await new Promise<void>((termine) => browser.once("disconnected", () => termine()));
}

export function surveiller429(page: Page, etape: Etape, origine = ORIGINE): () => void {
  let incident: Incident | undefined;
  page.on("response", (reponse) => {
    if (incident || reponse.status() !== 429 || !reponse.url().startsWith(origine + "/")) return;
    const requete = reponse.request();
    const typeRequete = requete.resourceType();
    if (requete.frame() !== page.mainFrame()
      || (typeRequete !== "document" && typeRequete !== "fetch" && typeRequete !== "xhr")) return;
    incident = new Incident("access_restricted", etape, { statutHttp: 429, typeRequete });
    // Interrompt aussi les opérations Puppeteer déjà en attente sur cet onglet.
    void page.close().catch(() => undefined);
  });
  return () => {
    if (incident) throw incident;
  };
}

async function securiserNavigation(page: Page, destinationPermise = (_url: string) => true): Promise<void> {
  await page.setRequestInterception(true);
  page.on("request", (requete) => {
    if (requete.isInterceptResolutionHandled()) return;
    if (requete.isNavigationRequest() && requete.frame() === page.mainFrame()
      && (!requete.url().startsWith(ORIGINE + "/") || !destinationPermise(requete.url()))) {
      void requete.abort().catch(() => undefined);
      return;
    }
    void requete.continue().catch(() => undefined);
  });
}

function controlerUrl(url: string, etape: Etape): URL {
  const destination = new URL(url);
  if (destination.origin !== ORIGINE) throw new Incident("redirect_unexpected", etape);
  if (/^\/(?:uas\/login|login|authwall)(?:\/|$)/i.test(destination.pathname)) {
    throw new Incident("auth_required", etape);
  }
  if (/^\/(?:checkpoint|challenge)(?:\/|$)/i.test(destination.pathname)) {
    throw new Incident("access_restricted", etape);
  }
  return destination;
}

async function navigation(page: Page, url: string, etape: Etape, installerInterception = true): Promise<void> {
  if (installerInterception) await securiserNavigation(page);
  try {
    const reponse = await page.goto(url, { waitUntil: "domcontentloaded", timeout: DELAI_MS });
    controlerUrl(page.url(), etape);
    const statut = reponse?.status();
    if (statut === 401) throw new Incident("auth_required", etape);
    if (statut === 429) throw new Incident("access_restricted", etape, { statutHttp: 429, typeRequete: "document" });
    if (statut === 403) throw new Incident("access_restricted", etape);
    if (statut === 404 || statut === 410) throw new Incident("unavailable", etape);
    if (etape === "profil" && (statut === 502 || statut === 503 || statut === 504)) {
      await verifierEtat(page, etape);
      throw new Incident("temporarily_unavailable", etape);
    }
    if (statut === undefined || statut >= 400) throw new Incident("navigation_error", etape);
  } catch (erreur) {
    if (erreur instanceof Incident) throw erreur;
    if (etape === "profil" && erreur instanceof TimeoutError) {
      // Une redirection vers une connexion ou un défi reste prioritaire sur le délai.
      if (page.url() !== "about:blank") await verifierEtat(page, etape);
      throw new Incident("temporarily_unavailable", etape);
    }
    throw new Incident("navigation_error", etape);
  }
}

async function verifierEtat(page: Page, etape: Etape): Promise<void> {
  controlerUrl(page.url(), etape);
  const anomalie = await page.evaluate(() => {
    const visible = (el: Element) => el.getClientRects().length > 0;
    const defis = document.querySelectorAll('iframe[src*="recaptcha"], iframe[src*="hcaptcha"], iframe[src*="/challenge/"], input[name*="captcha"]');
    if ([...defis].some(visible)) return "access_restricted";
    const connexions = document.querySelectorAll('input[type="password"]');
    if ([...connexions].some(visible)) return "auth_required";
    const titre = [...document.querySelectorAll("main h1, main h2, [role=main] h1, [role=main] h2")]
      .filter(visible)
      .map((el) => el.textContent?.trim() ?? "")
      .join(" ");
    if (/\baccess denied\b|accès refusé|temporarily restricted|accès temporairement restreint|too many requests/i.test(titre)) {
      return "access_restricted";
    }
    if (/page (?:not found|introuvable)|profile (?:not found|unavailable)|profil (?:introuvable|indisponible)|page n.existe pas/i.test(titre)) {
      return "unavailable";
    }
    return null;
  });
  if (anomalie) throw new Incident(anomalie, etape);
}

async function attendre<T>(
  page: Page,
  etape: Etape,
  lire: () => Promise<T>,
  suffisant: (valeur: T) => boolean,
): Promise<T> {
  const limite = performance.now() + DELAI_MS;
  let dernier: T | undefined;
  do {
    try {
      await verifierEtat(page, etape);
      dernier = await lire();
      if (suffisant(dernier)) return dernier;
    } catch (erreur) {
      if (erreur instanceof Incident) throw erreur;
      if (page.isClosed()) throw new Incident("navigation_error", etape);
      // Le contexte peut changer pendant le rendu normal de la page.
    }
    await new Promise<void>((termine) => setTimeout(termine, 450));
  } while (performance.now() < limite);
  if (dernier === undefined) throw new Incident("navigation_error", etape);
  return dernier;
}

function pageRechercheCourante(page: Page): NombrePages {
  const adresse = controlerUrl(page.url(), "recherche");
  const numero = PAGES_RECHERCHE.find((page) => String(page) === (adresse.searchParams.get("page") ?? "1"));
  if (adresse.pathname.replace(/\/$/, "") !== "/search/results/people"
    || adresse.searchParams.get("keywords") !== REQUETE.motCle
    || numero === undefined) {
    throw new Incident("redirect_unexpected", "recherche");
  }
  return numero;
}

function verifierPageRecherche(page: Page, numeroPage: NombrePages): void {
  if (pageRechercheCourante(page) !== numeroPage) throw new Incident("redirect_unexpected", "recherche");
}

async function ouvrirPageRecherche(page: Page, numeroPage: NombrePages, dernierePageConsignee?: NombrePages): Promise<void> {
  if (page.url() === "about:blank") {
    if (dernierePageConsignee !== undefined && dernierePageConsignee !== numeroPage - 1) {
      throw new Incident("redirect_unexpected", "recherche");
    }
    const pageInitiale = dernierePageConsignee ?? 1;
    await navigation(page, urlRecherchePage(pageInitiale), "recherche");
    verifierPageRecherche(page, pageInitiale);
  }
  const courante = pageRechercheCourante(page);
  if (courante > numeroPage) throw new Incident("redirect_unexpected", "recherche");
  for (const suivante of PAGES_RECHERCHE.slice(courante, numeroPage)) {
    await suivrePageRecherche(page, suivante);
  }
}

async function suivrePageRecherche(page: Page, numeroPage: NombrePages): Promise<void> {
  const signature = (rendu: ReturnType<typeof lireRenduRecherche>) => rendu.liens
    .map(({ urlProfil }) => urlProfilCanonique(urlProfil)).filter(Boolean).join("\n");
  let phase = "lecture des cartes avant la transition";
  let diagnostic = "rendu_non_confirme";
  try {
    await verifierEtat(page, "recherche");
    const anciennesCartes = signature(await page.evaluate(lireRenduRecherche));
    phase = "clic sur le bouton";
    const bouton = page.locator("main, [role=main]").map((principal, numero) => {
      const candidats = [...principal.querySelectorAll<HTMLButtonElement>("button")].filter((element) => {
        const { visibility, pointerEvents } = getComputedStyle(element);
        const libelle = (element.getAttribute("aria-label") || element.textContent || "").trim().toLowerCase();
        return element.getClientRects().length > 0 && visibility === "visible" && pointerEvents !== "none"
          && !element.disabled && !element.closest('[inert], [aria-disabled="true"]')
          && (libelle === String(numero) || libelle === "page " + numero);
      });
      const dansListe = candidats.filter((element) => element.closest("ul, ol"));
      if (dansListe.length === 1) return dansListe[0];
      if (candidats.length === 1) return candidats[0];
      throw new Error("controle_non_disponible");
    }, numeroPage).setTimeout(4_000);
    try {
      await bouton.click();
    } catch (erreur) {
      const message = erreur instanceof Error ? erreur.message : "";
      diagnostic = erreur instanceof TimeoutError ? "timeout"
        : /detached|execution context was destroyed/i.test(message) ? "detached"
        : /not clickable|not an element|controle_non_disponible/i.test(message) ? "not_clickable" : "clic_non_confirme";
      throw erreur;
    }
    phase = "attente du numéro et du renouvellement des cartes";
    const transition = await attendre(page, "recherche", async () => {
      if (pageRechercheCourante(page) !== numeroPage) return false;
      const rendu = await page.evaluate(lireRenduRecherche);
      const liens = signature(rendu);
      return liens ? liens !== anciennesCartes : rendu.aucunResultatAffiche;
    }, Boolean);
    if (!transition) {
      diagnostic = "timeout";
      throw new Incident("selector_mismatch", "recherche");
    }
    await verifierEtat(page, "recherche");
    verifierPageRecherche(page, numeroPage);
  } catch (erreur) {
    let incident = erreur;
    if (!(erreur instanceof Incident)) {
      await verifierEtat(page, "recherche");
      incident = new Incident("selector_mismatch", "recherche");
    }
    if (incident instanceof Incident && incident.code === "selector_mismatch") {
      console.warn(`Pagination CTO, page ${numeroPage} · ${phase} (${diagnostic}).`);
    }
    throw incident;
  }
}

export function lireRenduRecherche() {
  const visible = (el: Element) => el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
  const principal = document.querySelector("main, [role=main]");
  if (!principal) return { liens: [], suivant: null, aucunResultatAffiche: false };
  const cibleCarte = [
    "li.reusable-search__result-container",
    "[data-view-name=search-entity-result-universal-template]",
    "[data-view-name=search-result-lockup]",
    "[data-view-name=people-search-result]",
    ".entity-result",
  ].join(", ");
  const titreCarte = "a[data-view-name=search-result-lockup-title][href]";
  const cartes = [...principal.querySelectorAll(cibleCarte)].filter((element) =>
    visible(element) && !element.parentElement?.closest(cibleCarte)
  );
  const liens = [];
  for (const [index, carte] of cartes.entries()) {
    const ancres = [...carte.querySelectorAll<HTMLAnchorElement>(titreCarte),
      ...carte.querySelectorAll<HTMLAnchorElement>("a[href]")];
    const lien = ancres.find((ancre) =>
      visible(ancre) && ancre.pathname.startsWith("/in/")
      && (ancre.textContent?.trim() || ancre.getAttribute("aria-label")?.trim())
    );
    if (lien) liens.push({ rang: index + 1, urlProfil: lien.href });
  }
  // Un titre de carte visible est une preuve plus ciblée qu'un lien de recommandation dans la page.
  if (cartes.length === 0) {
    for (const [index, lien] of [...principal.querySelectorAll<HTMLAnchorElement>(titreCarte)].filter(visible).entries()) {
      if (lien.pathname.startsWith("/in/") && lien.textContent?.trim()) {
        liens.push({ rang: index + 1, urlProfil: lien.href });
      }
    }
  }
  if (liens.length === 0) {
    const groupes = [...principal.querySelectorAll('[role="list"]')].filter((groupe) =>
      visible(groupe) && !groupe.closest('aside, [role="complementary"], nav, [role="navigation"]'));
    const candidats = groupes.map((groupe) => {
      const cartes = [...groupe.querySelectorAll('[role="listitem"]')].filter((carte) =>
        visible(carte) && carte.closest('[role="list"]') === groupe);
      return cartes.flatMap((carte, index) => {
        const profils = [...carte.querySelectorAll<HTMLAnchorElement>("a[href]")].filter((ancre) =>
          visible(ancre) && ancre.closest('[role="listitem"]') === carte
          && ancre.origin === location.origin && /^\/in\/[^/]+\/?$/.test(ancre.pathname)
          && (ancre.textContent?.trim() || ancre.getAttribute("aria-label")?.trim()));
        const url = profils[0]?.href;
        return url && profils.every((ancre) => ancre.pathname === profils[0].pathname)
          ? [{ rang: index + 1, urlProfil: url }] : [];
      });
    }).filter((candidat) => candidat.length > 0);
    if (candidats.length === 1) liens.push(...candidats[0]);
  }
  const bouton = [...principal.querySelectorAll("button, a[rel=next]")].find((element) =>
    visible(element) && (element.matches("a[rel=next]")
      || /^(next(?: page)?|suivant(?:e)?|page suivante)$/i.test((element.getAttribute("aria-label") ?? element.textContent ?? "").trim()))
  );
  const suivant = bouton
    ? !bouton.hasAttribute("disabled") && bouton.getAttribute("aria-disabled") !== "true"
    : null;
  const aucunResultatAffiche = [...principal.querySelectorAll("h1, h2, h3, [role=status]")]
    .filter(visible)
    .some((el) => /no results found|no results|aucun résultat|aucune personne/i.test(el.textContent ?? ""));
  return { liens, suivant, aucunResultatAffiche };
}

export async function lireRecherche(page: Page, numeroPage: NombrePages, dernierePageConsignee?: NombrePages): Promise<RecherchePage> {
  try {
    await ouvrirPageRecherche(page, numeroPage, dernierePageConsignee);
    let signaturePrecedente: string | null = null;
    const rendu = await attendre(page, "recherche", async () => {
      verifierPageRecherche(page, numeroPage);
      const resultat = await page.evaluate(lireRenduRecherche);
      const liens = new Map<string, Cible>();
      let doublonsCartes = 0;
      for (const lien of resultat.liens) {
        const normalisee = urlProfilCanonique(lien.urlProfil);
        if (!normalisee) continue;
        if (liens.has(normalisee)) {
          doublonsCartes++;
        } else {
          liens.set(normalisee, { numeroPage, rang: lien.rang, urlProfil: normalisee });
        }
      }
      return {
        numeroPage,
        liens: [...liens.values()],
        doublonsCartes,
        pageSuivanteProposee: resultat.suivant,
        aucunResultatAffiche: liens.size === 0 && resultat.aucunResultatAffiche,
      };
    }, (valeur) => {
      if (valeur.aucunResultatAffiche) return true;
      if (valeur.liens.length === 0) return false;
      const signature = JSON.stringify(valeur);
      const stable = signature === signaturePrecedente;
      signaturePrecedente = signature;
      return stable;
    });
    await verifierEtat(page, "recherche");
    verifierPageRecherche(page, numeroPage);
    if (rendu.liens.length === 0 && !rendu.aucunResultatAffiche) {
      throw new Incident("selector_mismatch", "recherche");
    }
    return rendu;
  } catch (erreur) {
    if (erreur instanceof Incident) throw erreur;
    throw new Incident("navigation_error", "recherche");
  }
}

function completerListe<T>(
  avant: T[] | null | undefined, apres: T[] | null | undefined,
  completer: (ancienne: T, nouvelle: T) => T | null,
): T[] | null {
  if (!avant) return apres ?? null;
  if (!apres) return avant;
  const total = [...avant];
  for (const nouvelle of apres) {
    const correspondances = total.flatMap((ancienne, index) => {
      const entree = completer(ancienne, nouvelle);
      return entree ? [{ entree, index }] : [];
    });
    if (correspondances.length === 0) total.push(nouvelle);
    if (correspondances.length === 1) {
      const [{ entree, index }] = correspondances;
      total[index] = entree;
    }
  }
  return total;
}

export function completerProfil(avant: Profil, apres: Profil): Profil {
  const posteEmployeurRelies = apres.posteActuel && apres.employeurActuel && apres.urlEmployeurActuel;
  const sourcePoste = posteEmployeurRelies || !avant.posteActuel ? apres : avant;
  const employeurDuPoste = sourcePoste.posteActuel ? sourcePoste.employeurActuel : null;
  const employeurActuel = employeurDuPoste ?? avant.employeurActuel ?? apres.employeurActuel;
  const autreSource = sourcePoste === avant ? apres : avant;
  const sourceLien = [sourcePoste, autreSource].find((profil) => profil.employeurActuel === employeurActuel
    && profil.urlEmployeurActuel);
  const lieuPlusPrecis = (!avant.ville && apres.ville) || (!avant.localisation && apres.localisation);
  const lieu = lieuPlusPrecis ? apres : avant;
  return {
    nom: avant.nom,
    intitule: avant.intitule ?? apres.intitule,
    localisation: lieu.localisation,
    posteActuel: sourcePoste.posteActuel ?? autreSource.posteActuel,
    employeurActuel,
    urlEmployeurActuel: sourceLien?.urlEmployeurActuel ?? null,
    formation: avant.formation ?? apres.formation,
    aPropos: avant.aPropos ?? apres.aPropos,
    degreRelation: avant.degreRelation ?? apres.degreRelation,
    ville: lieu.ville,
    region: lieu.region,
    pays: lieu.pays,
    zoneLocalisation: lieu.zoneLocalisation,
    experiences: completerListe(avant.experiences, apres.experiences, fusionnerExperience),
    formations: completerListe(avant.formations, apres.formations, (a, b) => {
      if (a.etablissement !== b.etablissement || (a.periode && b.periode && a.periode !== b.periode)
        || (a.diplomeDomaine && b.diplomeDomaine && a.diplomeDomaine !== b.diplomeDomaine)) {
        return null;
      }
      return { ...a, periode: a.periode ?? b.periode, diplomeDomaine: a.diplomeDomaine ?? b.diplomeDomaine };
    }),
    competences: avant.competences || apres.competences
      ? [...new Set([...(avant.competences ?? []), ...(apres.competences ?? [])])]
      : null,
  };
}

function titreComparable(texte: string): string {
  return texte.normalize("NFKC").trim().toLowerCase();
}

function fusionnerExperience(a: ExperienceProfil, b: ExperienceProfil): ExperienceProfil | null {
  const periode = (valeur: string) => titreComparable(valeur).replace(/\s*[–—-]\s*/u, "-");
  if (titreComparable(a.poste) !== titreComparable(b.poste) || periode(a.periode) !== periode(b.periode)
    || (a.employeur && b.employeur && titreComparable(a.employeur) !== titreComparable(b.employeur))) return null;
  return { ...b, ...a, employeur: a.employeur ?? b.employeur,
    ...(a.lieuTravail || b.lieuTravail ? { lieuTravail: a.lieuTravail ?? b.lieuTravail } : {}),
    ...(a.typeContrat || b.typeContrat ? { typeContrat: a.typeContrat ?? b.typeContrat } : {}),
    ...(a.description || b.description ? { description: a.description ?? b.description } : {}),
  };
}

export function lienSousPageValide(url: string, profil: string, rubrique: RubriqueProfil): boolean {
  try {
    const lien = new URL(url);
    const chemin = /^\/in\/([^/]+)\/details\/(experience|skills)\/$/u.exec(lien.pathname);
    const parametres = [...lien.searchParams];
    const parametresValides = parametres.every(([nom, valeur]) => lien.searchParams.getAll(nom).length === 1
      && (nom === "isSelfProfile" ? /^(?:true|false)$/u.test(valeur)
        : nom === "vieweeProfileId" && /^[a-z\d_.:-]{1,200}$/iu.test(valeur)));
    return !!chemin && chemin[2] === rubrique && lien.origin === ORIGINE
      && !lien.username && !lien.password && parametresValides && !lien.hash
      && urlProfilCanonique(`/in/${chemin[1]}/`) === profil;
  } catch {
    return false;
  }
}

function mesureInitiale(entrees: number, totalAnnonce: number | null): MesureSousPageProfil {
  return { statut: "non_tentee", dureeMs: 0, entreesAvant: entrees, entreesApres: entrees,
    champsAjoutes: 0, doublonsEcartes: 0, totalAnnonce };
}

const MAX_SCROLL_FICHE = 10;
const MAX_SCROLL_DETAIL = 2;
const MAX_CLICS_COMPETENCES = 9;
const MAX_ATTENTE_AJOUT_MS = 2_500;
const BUDGET_AJOUT_PAR_RUBRIQUE = 12 * 1024;

async function viserContenuPrincipal(page: Page): Promise<void> {
  const point = await page.evaluate(() => {
    const contenu = document.querySelector("main, [role=main]");
    const limites = contenu?.getBoundingClientRect();
    const gauche = Math.max(0, limites?.left ?? 0);
    const droite = Math.min(innerWidth, limites?.right ?? innerWidth);
    const haut = Math.max(0, limites?.top ?? 0);
    const bas = Math.min(innerHeight, limites?.bottom ?? innerHeight);
    return gauche < droite && haut < bas
      ? { x: (gauche + droite) / 2, y: haut + (bas - haut) * 0.65 }
      : { x: innerWidth / 2, y: innerHeight * 0.65 };
  });
  await page.mouse.move(point.x, point.y);
}

async function lireSousPage(
  page: Page, urlProfil: string, rubrique: RubriqueProfil, lien: LienSousPage,
  verifierLimitation: () => void, profil: Profil, mesure: MesureSousPageProfil,
): Promise<void> {
  delete mesure.motifPartiel;
  if (!lien.url || !lienSousPageValide(lien.url, urlProfil, rubrique)) {
    mesure.statut = "absente";
    return;
  }
  const debut = performance.now();
  const cles: Array<keyof ExperienceProfil> = ["poste", "employeur", "periode", "lieuTravail", "typeContrat", "description"];
  const experiencesAvant = profil.experiences ?? [];
  const competencesAvant = profil.competences ?? [];
  let experiences = experiencesAvant;
  let competences = competencesAvant;
  let limite = false;
  let progression = false;
  let actionSansProgression = false;
  let partieLue = false;
  let arret: unknown;
  const lecture = async () => {
    verifierLimitation();
    if (!lienSousPageValide(page.url(), urlProfil, rubrique)) throw new Incident("redirect_unexpected", "profil");
    return (await page.evaluate(lireRenduProfil, rubrique)).details;
  };
  const nombre = (rendu: RenduProfil["details"]) => (rubrique === "experience" ? rendu?.experiences : rendu?.competences)?.length ?? 0;
  const integrer = (rendu: NonNullable<RenduProfil["details"]>) => {
    const valeurs = rubrique === "experience" ? experiences : competences;
    const articles = rubrique === "experience" ? rendu.experiences : rendu.competences;
    const avant = rubrique === "experience" ? experiencesAvant : competencesAvant;
    const budget = Buffer.byteLength(JSON.stringify(avant)) + BUDGET_AJOUT_PAR_RUBRIQUE;
    let distinctes: number;
    if (rubrique === "experience") {
      const nouvelles = completerListe([], rendu.experiences, fusionnerExperience) ?? [];
      distinctes = nouvelles.filter((entree) => !experiencesAvant.some((a) => fusionnerExperience(a, entree))).length;
      for (const experience of nouvelles) {
        const total = completerListe(experiences, [experience], fusionnerExperience) ?? [];
        if (total.length > 30 || Buffer.byteLength(JSON.stringify(total)) > budget) { limite = true; break; }
        experiences = total;
      }
    } else {
      const cles = new Set(competences.map(titreComparable));
      const clesAvant = new Set(competencesAvant.map(titreComparable));
      distinctes = new Set(rendu.competences.map(titreComparable).filter((cle) => !clesAvant.has(cle))).size;
      for (const competence of rendu.competences) {
        const cle = titreComparable(competence);
        if (cles.has(cle)) continue;
        const total = [...competences, competence];
        if (total.length > 100 || Buffer.byteLength(JSON.stringify(total)) > budget) { limite = true; break; }
        competences = total;
        cles.add(cle);
      }
    }
    mesure.doublonsEcartes = Math.max(mesure.doublonsEcartes, articles.length - distinctes);
    const actuel = rubrique === "experience" ? experiences : competences;
    return JSON.stringify(actuel) !== JSON.stringify(valeurs);
  };
  try {
    await navigation(page, lien.url, "profil", false);
    let rendu = await attendre(page, "profil", lecture, (lectureCourante) => nombre(lectureCourante) > 0);
    if (!rendu || nombre(rendu) === 0) throw new Incident("selector_mismatch", "profil");
    partieLue = true;
    integrer(rendu);
    await viserContenuPrincipal(page);
    let defilements = 0;
    let clics = 0;
    while (!limite && (mesure.totalAnnonce === null
      || (rubrique === "experience" ? experiences.length : competences.length) < mesure.totalAnnonce)) {
      const utiliserBouton = rubrique === "skills" && rendu.peutCharger && clics < MAX_CLICS_COMPETENCES;
      if (utiliserBouton) {
        await page.evaluate(lireRenduProfil, rubrique, true);
        clics++;
      } else if (defilements < MAX_SCROLL_DETAIL) {
        await page.mouse.wheel({ deltaY: 680 });
        defilements++;
      } else {
        break;
      }
      const finAttente = performance.now() + MAX_ATTENTE_AJOUT_MS;
      const boutonAvant = rendu.peutCharger;
      progression = false;
      do {
        await new Promise<void>((termine) => setTimeout(termine, 250));
        await verifierEtat(page, "profil");
        const suivant = await lecture();
        if (!suivant || nombre(suivant) === 0) continue;
        rendu = suivant;
        progression = integrer(rendu);
        if (progression || (!utiliserBouton && rendu.peutCharger !== boutonAvant)) break;
      } while (performance.now() < finAttente);
      if (utiliserBouton && !progression) {
        actionSansProgression = true;
        break;
      }
    }
    verifierLimitation();
    const compte = rubrique === "experience" ? experiences.length : competences.length;
    const incomplet = limite || (mesure.totalAnnonce !== null ? compte < mesure.totalAnnonce : rendu.peutCharger || progression);
    mesure.statut = incomplet ? "partielle" : "lue";
    if (incomplet) {
      const limiteNavigation = (rendu.peutCharger && clics >= MAX_CLICS_COMPETENCES)
        || (defilements >= MAX_SCROLL_DETAIL && progression);
      mesure.motifPartiel = limite || limiteNavigation ? "limite_atteinte"
        : actionSansProgression ? "progression_non_confirmee"
        : mesure.totalAnnonce !== null ? "total_non_atteint"
        : "progression_non_confirmee";
    }
  } catch (erreur) {
    mesure.statut = partieLue ? "partielle" : "echec";
    if (partieLue) mesure.motifPartiel = "progression_non_confirmee";
    let incident = erreur;
    try { verifierLimitation(); } catch (restriction) { incident = restriction; }
    if (incident instanceof Incident && (incident.code === "access_restricted" || incident.code === "auth_required")) arret = incident;
  }
  if (rubrique === "experience") {
    if (experiences.length) profil.experiences = experiences;
    mesure.entreesApres = experiences.length;
    const champs = (valeurs: ExperienceProfil[]) => valeurs.reduce((total, exp) => total + cles.filter((cle) => exp[cle]).length, 0);
    mesure.champsAjoutes += champs(experiences) - champs(experiencesAvant);
  } else {
    if (competences.length) profil.competences = competences;
    mesure.entreesApres = competences.length;
    mesure.champsAjoutes += competences.length - competencesAvant.length;
  }
  mesure.dureeMs += Math.round(performance.now() - debut);
  if (arret) throw arret;
}

export async function lireProfil(
  browser: Browser, cible: Cible,
  reprise?: { profil: Profil; rubriquesEnAttente: ("experiences" | "competences")[] },
): Promise<Profil> {
  if (urlProfilCanonique(cible.urlProfil) !== cible.urlProfil) {
    throw new Incident("redirect_unexpected", "profil");
  }
  const page = await browser.newPage();
  const verifierLimitation = surveiller429(page, "profil");
  let profil: Profil | undefined = reprise?.profil;
  let rubriqueCourante: RubriqueProfil | undefined;
  const enrichirIncident = (erreur: unknown): never => {
    if (erreur instanceof Incident && profil && (erreur.code === "access_restricted" || erreur.code === "auth_required")) {
      erreur.profilPartiel = profil;
      if (erreur.code === "auth_required") {
        const toutes = reprise?.rubriquesEnAttente ?? ["experiences", "competences"];
        const courante = rubriqueCourante === "experience" ? "experiences"
          : rubriqueCourante === "skills" ? "competences" : undefined;
        erreur.rubriquesEnAttente = courante ? toutes.slice(toutes.indexOf(courante)) : toutes;
      }
    }
    throw erreur;
  };
  try {
    const debutFiche = performance.now();
    await securiserNavigation(page, (url) => {
      const cheminNormal = rubriqueCourante ? lienSousPageValide(url, cible.urlProfil, rubriqueCourante)
        : urlProfilCanonique(url) === cible.urlProfil;
      return cheminNormal || /^\/(?:uas\/login|login|authwall|checkpoint|challenge)(?:\/|$)/i.test(new URL(url).pathname);
    });
    await navigation(page, cible.urlProfil, "profil", false);
    const lireFiche = () => {
      if (urlProfilCanonique(page.url()) !== cible.urlProfil) {
        throw new Incident("redirect_unexpected", "profil");
      }
      verifierLimitation();
      return page.evaluate(lireRenduProfil);
    };
    const initial = await attendre(page, "profil", lireFiche, (valeur) => valeur.profil !== null);
    if (!initial.profil || !initial.liens) throw new Incident("selector_mismatch", "profil");
    profil = reprise ? completerProfil(reprise.profil, initial.profil) : initial.profil;
    const liens = initial.liens;
    if (!liens.experience.url || !liens.skills.url) {
      await viserContenuPrincipal(page);
      for (let pas = 0; pas < MAX_SCROLL_FICHE && !(liens.experience.url && liens.skills.url); pas++) {
        await page.mouse.wheel({ deltaY: 620 });
        await new Promise<void>((termine) => setTimeout(termine, 320));
        await verifierEtat(page, "profil");
        const actualise = await lireFiche();
        if (actualise.profil?.nom === profil.nom && actualise.liens) {
          profil = completerProfil(profil, actualise.profil);
          for (const rubrique of ["experience", "skills"] as const) {
            liens[rubrique].url ??= actualise.liens[rubrique].url;
            liens[rubrique].totalAnnonce ??= actualise.liens[rubrique].totalAnnonce;
          }
        }
      }
    }
    await verifierEtat(page, "profil");
    if (urlProfilCanonique(page.url()) !== cible.urlProfil) {
      throw new Incident("redirect_unexpected", "profil");
    }
    verifierLimitation();
    profil.lectureDetail = reprise?.profil.lectureDetail ?? {
      ficheMs: Math.round(performance.now() - debutFiche),
      experiences: mesureInitiale(profil.experiences?.length ?? 0, liens.experience.totalAnnonce),
      competences: mesureInitiale(profil.competences?.length ?? 0, liens.skills.totalAnnonce),
    };
    for (const [rubrique, cle] of [["experience", "experiences"], ["skills", "competences"]] as const) {
      if (reprise && !reprise.rubriquesEnAttente.includes(cle)) continue;
      verifierLimitation();
      rubriqueCourante = rubrique;
      await lireSousPage(page, cible.urlProfil, rubrique, liens[rubrique], verifierLimitation, profil, profil.lectureDetail[cle]);
    }
    return profil;
  } catch (erreur) {
    return enrichirIncident(erreur);
  } finally {
    await page.close().catch(() => undefined);
    try { verifierLimitation(); } catch (erreur) { enrichirIncident(erreur); }
  }
}
