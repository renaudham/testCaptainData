import { lireRenduProfil } from "./rendu-profil.ts";
import type { LienSousPage, RenduProfil, RubriqueProfil } from "./rendu-profil.ts";
export { lireRenduProfil } from "./rendu-profil.ts";
export { ouvrirNavigateur, attendreFermeture, surveiller429 } from "./navigation-commune.ts";
export { lireRecherche, lireRenduRecherche } from "./recherche-profils.ts";
import type { Browser, Page } from "puppeteer-core";
import { Incident, ORIGINE, urlProfilCanonique } from "./contrat.ts";
import type { Cible, ExperienceProfil, MesureSousPageProfil, Profil } from "./contrat.ts";
import { attendre, navigation, securiserNavigation, surveiller429, verifierEtat } from "./navigation-commune.ts";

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
const MAX_SCROLL_DETAIL = 30;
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

export async function* relireFicheEnDefilant(
  page: Page, lireFiche: () => Promise<RenduProfil>, verifierAction = () => verifierEtat(page, "profil"),
): AsyncGenerator<RenduProfil> {
  await verifierAction();
  await viserContenuPrincipal(page);
  for (let pas = 0; pas < MAX_SCROLL_FICHE; pas++) {
    await verifierAction();
    await page.mouse.wheel({ deltaY: 620 });
    await new Promise<void>((termine) => setTimeout(termine, 320));
    await verifierAction();
    yield await lireFiche();
  }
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
      let defilementImmobile = false;
      if (utiliserBouton) {
        await page.evaluate(lireRenduProfil, rubrique, true);
        clics++;
      } else if (defilements < MAX_SCROLL_DETAIL) {
        const positionAvant = await page.evaluate(() => window.scrollY);
        await page.mouse.wheel({ deltaY: 680 });
        await new Promise<void>((termine) => setTimeout(termine, 250));
        defilementImmobile = await page.evaluate(() => window.scrollY) === positionAvant;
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
      if (defilementImmobile && !progression) break;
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
    if (incident instanceof Incident && (incident.code === "access_restricted" || incident.code === "auth_required" || incident.code === "rate_limited" || incident.code === "temporarily_unavailable")) arret = incident;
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
    if (erreur instanceof Incident && profil && (erreur.code === "access_restricted" || erreur.code === "auth_required" || erreur.code === "rate_limited" || erreur.code === "temporarily_unavailable")) {
      erreur.profilPartiel = profil;
      if (erreur.code !== "access_restricted") {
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
    if (!initial.profil || !initial.liens) {
      console.warn(`Lecture profil, page ${cible.numeroPage ?? 1}, rang ${cible.rang} · rendu initial incomplet (profil=${Boolean(initial.profil)}, liens=${Boolean(initial.liens)}).`);
      const incident = new Incident("selector_mismatch", "profil");
      incident.diagnosticSelecteur = "profil_initial_absent";
      throw incident;
    }
    profil = reprise ? completerProfil(reprise.profil, initial.profil) : initial.profil;
    const liens = initial.liens;
    const rubriquesReperees = () => liens.experience.url && liens.skills.url && profil?.experiences?.length;
    if (!rubriquesReperees()) {
      for await (const actualise of relireFicheEnDefilant(page, lireFiche)) {
        if (actualise.profil?.nom === profil.nom && actualise.liens) {
          profil = completerProfil(profil, actualise.profil);
          for (const rubrique of ["experience", "skills"] as const) {
            liens[rubrique].url ??= actualise.liens[rubrique].url;
            liens[rubrique].totalAnnonce ??= actualise.liens[rubrique].totalAnnonce;
          }
        }
        if (rubriquesReperees()) break;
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
