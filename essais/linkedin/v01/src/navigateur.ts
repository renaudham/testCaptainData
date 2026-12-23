import puppeteer, { TimeoutError } from "puppeteer-core";
import type { Browser, Page } from "puppeteer-core";
import { Incident, ORIGINE, REQUETE, urlProfilCanonique } from "./contrat.ts";
import type { Cible, Etape, Profil, Recherche } from "./contrat.ts";

const DELAI_MS = 15_000;

export async function ouvrirNavigateur(executablePath: string, userDataDir: string): Promise<Browser> {
  try {
    return await puppeteer.launch({
      executablePath,
      userDataDir,
      headless: false,
      pipe: true,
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

async function securiserNavigation(page: Page): Promise<void> {
  await page.setRequestInterception(true);
  page.on("request", (requete) => {
    if (requete.isInterceptResolutionHandled()) return;
    if (requete.isNavigationRequest() && requete.frame() === page.mainFrame()
      && !requete.url().startsWith(ORIGINE + "/")) {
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

async function navigation(page: Page, url: string, etape: Etape): Promise<void> {
  await securiserNavigation(page);
  try {
    const reponse = await page.goto(url, { waitUntil: "domcontentloaded", timeout: DELAI_MS });
    controlerUrl(page.url(), etape);
    const statut = reponse?.status();
    if (statut === 401) throw new Incident("auth_required", etape);
    if (statut === 403 || statut === 429) throw new Incident("access_restricted", etape);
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

export async function lireRecherche(browser: Browser): Promise<Recherche> {
  const page = await browser.newPage();
  try {
    await navigation(page, REQUETE.url, "recherche");
    const rendu = await attendre(page, "recherche", async () => {
      const adresse = controlerUrl(page.url(), "recherche");
      if (adresse.pathname.replace(/\/$/, "") !== "/search/results/people" || adresse.searchParams.get("keywords") !== REQUETE.motCle
        || ![null, "1"].includes(adresse.searchParams.get("page"))) {
        throw new Incident("redirect_unexpected", "recherche");
      }

      const resultat = await page.evaluate(() => {
        const visible = (el: Element) => el.getClientRects().length > 0;
        const principal = document.querySelector("main, [role=main]");
        if (!principal) return { liens: [], suivant: null, aucunResultatAffiche: false };
        const cibleCarte = [
          "li.reusable-search__result-container",
          "[data-view-name=search-entity-result-universal-template]",
          "[data-view-name=search-result-lockup]",
          ".entity-result",
        ].join(", ");
        const titreCarte = "a[data-view-name=search-result-lockup-title][href]";
        const cartes = [...principal.querySelectorAll(cibleCarte)].filter((element) =>
          visible(element) && !element.parentElement?.closest(cibleCarte)
        );
        const liens = [];
        for (const [index, carte] of cartes.entries()) {
          const lien = [...carte.querySelectorAll<HTMLAnchorElement>("a[href]")].find((ancre) =>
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
      });
      const liens = new Map<string, Cible>();
      let doublonsCartes = 0;
      for (const lien of resultat.liens) {
        const normalisee = urlProfilCanonique(lien.urlProfil);
        if (!normalisee) continue;
        if (liens.has(normalisee)) {
          doublonsCartes++;
        } else {
          liens.set(normalisee, { rang: lien.rang, urlProfil: normalisee });
        }
      }
      return {
        cibles: [...liens.values()].slice(0, REQUETE.maximumFiches),
        liensDistincts: liens.size,
        doublonsCartes,
        pageSuivanteProposee: resultat.suivant,
        aucunResultatAffiche: liens.size === 0 && resultat.aucunResultatAffiche,
      };
    }, (valeur) => valeur.cibles.length === REQUETE.maximumFiches || valeur.aucunResultatAffiche);
    await verifierEtat(page, "recherche");
    const adresseFinale = controlerUrl(page.url(), "recherche");
    if (adresseFinale.pathname.replace(/\/$/, "") !== "/search/results/people"
      || adresseFinale.searchParams.get("keywords") !== REQUETE.motCle
      || ![null, "1"].includes(adresseFinale.searchParams.get("page"))) {
      throw new Incident("redirect_unexpected", "recherche");
    }
    if (rendu.cibles.length === 0 && !rendu.aucunResultatAffiche) {
      throw new Incident("selector_mismatch", "recherche");
    }
    return rendu;
  } finally {
    await page.close().catch(() => undefined);
  }
}

export async function lireProfil(browser: Browser, cible: Cible): Promise<Profil> {
  if (urlProfilCanonique(cible.urlProfil) !== cible.urlProfil) {
    throw new Incident("redirect_unexpected", "profil");
  }
  const page = await browser.newPage();
  try {
    await navigation(page, cible.urlProfil, "profil");
    const rendu = await attendre(page, "profil", async () => {
      if (urlProfilCanonique(page.url()) !== cible.urlProfil) {
        throw new Incident("redirect_unexpected", "profil");
      }
      return page.evaluate(() => {
        const visible = (el: Element) => el.getClientRects().length > 0;
        const texte = (el?: Element | null): string | null => {
          if (!el || !visible(el)) return null;
          const valeur = (el instanceof HTMLElement ? el.innerText : el.textContent) ?? "";
          return valeur.replace(/\s+/g, " ").trim() || null;
        };
        const principal = document.querySelector("main, [role=main]");
        const titre = principal?.querySelector("h1");
        const nom = texte(titre);
        if (!nom) return null;
        const entete = titre?.closest(".pv-top-card, section, article") ?? titre?.parentElement;
        const intitule = texte(entete?.querySelector(".text-body-medium.break-words, [data-testid=profile-headline]"));
        const localisation = texte(entete?.querySelector('.text-body-small.inline.t-black--light.break-words, [data-testid=profile-location]'));
        // Une mention dans l'intitulé n'établit pas l'employeur actuel.
        const employeurActuel = texte(entete?.querySelector(
          '[aria-label^="Current company:" i], [aria-label^="Entreprise actuelle" i], [data-testid=profile-current-company]',
        ));
        return { nom, intitule, employeurActuel, localisation };
      });
    }, (valeur) => valeur !== null && valeur.intitule !== null);
    await verifierEtat(page, "profil");
    if (urlProfilCanonique(page.url()) !== cible.urlProfil) {
      throw new Incident("redirect_unexpected", "profil");
    }
    if (!rendu) throw new Incident("selector_mismatch", "profil");
    return rendu;
  } finally {
    await page.close().catch(() => undefined);
  }
}
