import type { Browser } from "puppeteer-core";
import { Incident, urlProfilCanonique } from "./contrat.ts";
import type { Etat } from "./contrat.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { attendre, navigation, surveiller429 } from "./navigation-commune.ts";
import { lireRenduSociete } from "./societes-extraction.ts";

export function urlSocieteCanonique(valeur: string): string | null {
  try {
    const url = new URL(valeur);
    if (url.protocol !== "https:" || url.hostname !== "www.linkedin.com") return null;
    const chemin = /^\/company\/([a-z0-9_-]+)(?:\/(?:home|about))?\/?$/i.exec(url.pathname);
    return chemin ? `https://www.linkedin.com/company/${chemin[1].toLowerCase()}/` : null;
  } catch {
    return null;
  }
}

export function preparerSocietes(etat: Etat): EtatSocietes {
  const societes: EtatSocietes["societes"] = [];
  for (const fiche of etat.fiches) {
    if (fiche.statut !== "lue") continue;
    const url = fiche.profil.urlEmployeurActuel && urlSocieteCanonique(fiche.profil.urlEmployeurActuel);
    const urlProfil = urlProfilCanonique(fiche.cible.urlProfil);
    if (!url || !urlProfil) continue;
    let societe = societes.find((element) => element.urlSource === url);
    if (!societe) {
      societe = { cle: url, urlSource: url, urlFinale: null, statut: "a_traiter", profil: null, contacts: [] };
      societes.push(societe);
    }
    if (societe && !societe.contacts.some((contact) => contact.urlProfil === urlProfil)) {
      societe.contacts.push({ urlProfil, numeroPage: fiche.cible.numeroPage ?? 1, rang: fiche.cible.rang });
    }
  }
  return { societes };
}

export async function lireSociete(browser: Browser, url: string) {
  const page = await browser.newPage();
  const verifier = surveiller429(page, "profil");
  try {
    await navigation(page, url, "profil");
    verifier();
    const urlFinale = urlSocieteCanonique(page.url());
    if (!urlFinale) throw new Incident("redirect_unexpected", "profil");
    await navigation(page, `${urlFinale}about/`, "profil");
    verifier();
    const cheminAttendu = new URL(`${urlFinale}about/`).pathname.replace(/\/$/, "");
    if (new URL(page.url()).pathname.replace(/\/$/, "") !== cheminAttendu) throw new Incident("redirect_unexpected", "profil");
    const profil = await attendre(page, "profil", () => page.evaluate(lireRenduSociete), (rendu) => rendu !== null);
    verifier();
    if (!profil) throw new Incident("selector_mismatch", "profil");
    return { urlFinale, profil };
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
    const resultat = await lire(browser, societe.urlSource);
    const identique = etat.societes.find((autre) => autre !== societe && autre.urlFinale === resultat.urlFinale);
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
      const ancien = societe.profil;
      societe.profil = ancien ? {
        ...resultat.profil,
        slogan: resultat.profil.slogan ?? ancien.slogan,
        secteur: resultat.profil.secteur ?? ancien.secteur,
        description: resultat.profil.description ?? ancien.description,
        site: resultat.profil.site ?? ancien.site,
        taille: resultat.profil.taille ?? ancien.taille,
        membres: resultat.profil.membres ?? ancien.membres,
        siege: resultat.profil.siege ?? ancien.siege,
        type: resultat.profil.type ?? ancien.type,
        fondation: resultat.profil.fondation ?? ancien.fondation,
        specialites: resultat.profil.specialites ?? ancien.specialites,
        abonnes: resultat.profil.abonnes ?? ancien.abonnes,
        lieux: resultat.profil.lieux.length ? resultat.profil.lieux : ancien.lieux,
      } : resultat.profil;
      societe.statut = "lue";
      delete societe.aReenrichir;
    }
    await sauvegarder(etat);
  }
}
