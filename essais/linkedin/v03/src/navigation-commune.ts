import puppeteer, { TimeoutError } from "puppeteer-core";
import type { Browser, Page } from "puppeteer-core";
import { Incident, ORIGINE } from "./contrat.ts";
import type { Etape } from "./contrat.ts";

const DELAI_MS = 15_000;

export function delaiRetryAfter(valeur: string | undefined, maintenant = Date.now()): number | undefined {
  if (!valeur) return undefined;
  const texte = valeur.trim();
  if (/^\d+$/.test(texte)) {
    const ms = Number(texte) * 1000;
    return Number.isSafeInteger(ms) ? ms : Number.MAX_SAFE_INTEGER;
  }
  const date = Date.parse(texte);
  return Number.isFinite(date) ? Math.max(0, date - maintenant) : undefined;
}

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
    const retryApresMs = delaiRetryAfter(reponse.headers?.()?.["retry-after"]);
    incident = new Incident("rate_limited", etape, { statutHttp: 429, typeRequete, ...(retryApresMs === undefined ? {} : { retryApresMs }) });
    // Interrompt aussi les opérations Puppeteer déjà en attente sur cet onglet.
    void page.close().catch(() => undefined);
  });
  return () => {
    if (incident) throw incident;
  };
}

export async function securiserNavigation(page: Page, destinationPermise = (_url: string) => true): Promise<void> {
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

export function controlerUrl(url: string, etape: Etape): URL {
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

export async function navigation(page: Page, url: string, etape: Etape, installerInterception = true): Promise<void> {
  if (installerInterception) await securiserNavigation(page);
  try {
    const reponse = await page.goto(url, { waitUntil: "domcontentloaded", timeout: DELAI_MS });
    controlerUrl(page.url(), etape);
    const statut = reponse?.status();
    if (statut === 401) throw new Incident("auth_required", etape);
    if (statut === 429) {
      const retryApresMs = delaiRetryAfter(reponse?.headers?.()?.["retry-after"]);
      throw new Incident("rate_limited", etape, { statutHttp: 429, typeRequete: "document", ...(retryApresMs === undefined ? {} : { retryApresMs }) });
    }
    if (statut === 403) throw new Incident("access_restricted", etape);
    if (statut === 404 || statut === 410) throw new Incident("unavailable", etape);
    if (statut === 502 || statut === 503 || statut === 504) {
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

export async function verifierEtat(page: Page, etape: Etape): Promise<void> {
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

export async function attendre<T>(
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
