import { TimeoutError } from "puppeteer-core";
import type { Page } from "puppeteer-core";
import { Incident, PAGES_RECHERCHE, REQUETE, urlProfilCanonique, urlRecherchePage } from "./contrat.ts";
import type { Cible, NombrePages, RecherchePage } from "./contrat.ts";
import { attendre, controlerUrl, navigation, verifierEtat } from "./navigation-commune.ts";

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
      incident.diagnosticSelecteur = phase === "clic sur le bouton" ? "pagination_bouton"
        : phase === "lecture des cartes avant la transition" ? "pagination_cartes" : "pagination_transition";
      if (phase === "clic sur le bouton") {
        const constat = await page.evaluate((numero) => {
          const principal = document.querySelector("main, [role=main]");
          if (!principal) return "indetermine";
          const candidats = [...principal.querySelectorAll<HTMLButtonElement>("button")].filter((element) => {
            const libelle = (element.getAttribute("aria-label") || element.textContent || "").trim().toLowerCase();
            return element.getClientRects().length > 0 && getComputedStyle(element).visibility === "visible"
              && (libelle === String(numero) || libelle === "page " + numero);
          });
          if (!candidats.length) return "absent";
          const actifs = candidats.filter((element) => !element.disabled && !element.closest('[inert], [aria-disabled="true"]')
            && getComputedStyle(element).pointerEvents !== "none");
          if (!actifs.length) return "desactive";
          const dansListe = actifs.filter((element) => element.closest("ul, ol"));
          return dansListe.length !== 1 && actifs.length !== 1 ? "ambigu" : "clic_impossible";
        }, numeroPage).catch(() => "indetermine");
        if (constat === "absent") incident.diagnosticSelecteur = "pagination_bouton_absent";
        else if (constat === "desactive") incident.diagnosticSelecteur = "pagination_bouton_desactive";
        else if (constat === "ambigu") incident.diagnosticSelecteur = "pagination_bouton_ambigu";
        else if (constat === "clic_impossible") incident.diagnosticSelecteur = "pagination_bouton_clic_impossible";
      }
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
      const incident = new Incident("selector_mismatch", "recherche");
      incident.diagnosticSelecteur = "recherche_cartes";
      throw incident;
    }
    return rendu;
  } catch (erreur) {
    if (erreur instanceof Incident) throw erreur;
    throw new Incident("navigation_error", "recherche");
  }
}
