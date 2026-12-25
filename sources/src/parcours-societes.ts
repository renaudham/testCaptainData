import type { Browser, Page } from "puppeteer-core";
import { Incident, urlProfilCanonique } from "./contrat.ts";
import type { Etape, Etat } from "./contrat.ts";
import type { EntreeSociete, EtatSocietes } from "./contrat-societes.ts";
import { attendre, navigation, surveiller429 } from "./navigation-commune.ts";
import { fusionnerRendusSociete, lireRenduSociete } from "./societes-extraction.ts";
import { urlSocieteCanonique } from "./url-societe.ts";

export { urlSocieteCanonique } from "./url-societe.ts";

function identiteSociete(url: string): string {
  // Les anciennes collectes normalisaient en minuscules les seuls slugs ASCII sans point.
  return /\/company\/[a-z0-9_-]+\/$/i.test(url) ? url.toLowerCase() : url;
}

export function preparerSocietes(etat: Etat): EtatSocietes {
  const entreprises: EtatSocietes = { societes: [] };
  reconcilierSocietes(etat, entreprises);
  return entreprises;
}

export function reconcilierSocietes(etat: Etat, entreprises: EtatSocietes): boolean {
  const parUrl = new Map<string, EntreeSociete>();
  const rattachements = new Map<string, EntreeSociete>();
  let modifie = false;
  for (const societe of entreprises.societes) {
    for (const url of [societe.urlSource, societe.urlFinale, ...(societe.aliases ?? [])]) {
      if (url && !parUrl.has(identiteSociete(url))) parUrl.set(identiteSociete(url), societe);
    }
  }
  for (const fiche of etat.fiches) {
    if (fiche.statut !== "lue") continue;
    const url = fiche.profil.urlEmployeurActuel && urlSocieteCanonique(fiche.profil.urlEmployeurActuel);
    const urlProfil = urlProfilCanonique(fiche.cible.urlProfil);
    if (!url || !urlProfil) continue;
    const identite = identiteSociete(url);
    let societe = parUrl.get(identite);
    if (!societe) {
      societe = { cle: url, urlSource: url, urlFinale: null, statut: "a_traiter", profil: null, contacts: [] };
      entreprises.societes.push(societe);
      parUrl.set(identite, societe);
    }
    if (!societe.contacts.some((contact) => contact.urlProfil === urlProfil)) {
      societe.contacts.push({ urlProfil, numeroPage: fiche.cible.numeroPage ?? 1, rang: fiche.cible.rang });
      modifie = true;
    }
    rattachements.set(urlProfil, societe);
  }
  for (const societe of entreprises.societes) {
    const contacts = societe.contacts.filter(({ urlProfil }) =>
      (rattachements.get(urlProfil) ?? societe) === societe);
    if (contacts.length !== societe.contacts.length) {
      societe.contacts = contacts;
      modifie = true;
    }
  }
  return modifie;
}

export async function verifierAvis(page: Page, etape: Etape) {
  const avis = await page.evaluate(() => {
    const texte = document.body?.innerText.replace(/\s+/gu, " ") ?? "";
    return /avis important (?:de )?linkedin|important notice from linkedin/iu.test(texte);
  });
  if (avis) throw new Incident("access_restricted", etape);
}

export async function lireSociete(browser: Browser, url: string) {
  const urlSource = urlSocieteCanonique(url);
  if (!urlSource) throw new Incident("redirect_unexpected", "profil");
  const page = await browser.newPage();
  const verifier = surveiller429(page, "profil");
  try {
    await navigation(page, urlSource, "profil");
    verifier();
    const urlFinale = urlSocieteCanonique(page.url());
    if (!urlFinale) throw new Incident("redirect_unexpected", "profil");
    await verifierAvis(page, "profil");
    const accueil = await page.evaluate(lireRenduSociete);
    verifier();
    await navigation(page, `${urlFinale}about/`, "profil");
    verifier();
    const destination = page.url();
    if (!/^\/company\/[^/]+\/about\/?$/.test(new URL(destination).pathname)
      || urlSocieteCanonique(destination) !== urlFinale) {
      throw new Incident("redirect_unexpected", "profil");
    }
    const profil = await attendre(page, "profil", async () => {
      if (page.url() !== destination) throw new Incident("redirect_unexpected", "profil");
      await verifierAvis(page, "profil");
      return page.evaluate(lireRenduSociete, accueil?.nom);
    }, (rendu) => rendu !== null);
    verifier();
    if (page.url() !== destination) throw new Incident("redirect_unexpected", "profil");
    if (!profil) throw new Incident("selector_mismatch", "profil");
    return { urlFinale, profil: fusionnerRendusSociete(profil, accueil) };
  } finally {
    await page.close().catch(() => undefined);
    verifier();
  }
}

export async function executerSocietes(
  etat: EtatSocietes,
  lire: typeof lireSociete,
  browser: Browser,
  sauvegarder: (etat: EtatSocietes) => Promise<void>,
): Promise<void> {
  for (const societe of [...etat.societes]) {
    if (!etat.societes.includes(societe)) continue;
    if (societe.statut !== "a_traiter" && !societe.aReenrichir) continue;
    let resultat: Awaited<ReturnType<typeof lireSociete>>;
    try {
      resultat = await lire(browser, societe.urlSource);
    } catch (erreur) {
      if (!(erreur instanceof Incident) || erreur.code !== "unavailable" || erreur.etape !== "profil") throw erreur;
      if (societe.statut === "a_traiter") societe.statut = "indisponible";
      await sauvegarder(etat);
      continue;
    }
    const identique = etat.societes.find((autre) => autre !== societe && autre.urlFinale
      && identiteSociete(autre.urlFinale) === identiteSociete(resultat.urlFinale));
    if (identique) {
      identique.aliases = [...new Set([...(identique.aliases ?? []), societe.urlSource, ...(societe.aliases ?? [])])];
      if (!identique.profil && societe.profil) {
        identique.profil = societe.profil;
        identique.statut = "lue";
      }
      for (const contact of societe.contacts) {
        if (!identique.contacts.some((item) => item.urlProfil === contact.urlProfil)) identique.contacts.push(contact);
      }
      etat.societes.splice(etat.societes.indexOf(societe), 1);
    } else {
      societe.urlFinale = resultat.urlFinale;
      societe.profil = fusionnerRendusSociete(resultat.profil, societe.profil);
      societe.statut = "lue";
      delete societe.aReenrichir;
    }
    await sauvegarder(etat);
  }
}
