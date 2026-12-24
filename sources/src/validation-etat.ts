import { DIAGNOSTICS_SELECTEUR, fusionnerPages, MAX_TENTATIVES_FICHE, MOTIFS_LECTURE_PARTIELLE, nombrePagesValide, ORIGINE, PAGES_RECHERCHE, REQUETE, requetePour, urlProfilCanonique } from "./contrat.ts";
import type { Cible, Etat, NombrePages, RecherchePage } from "./contrat.ts";
import { urlSocieteCanonique } from "./url-societe.ts";

function urlEmployeurEnregistree(url: string): boolean {
  const prefixe = ORIGINE + "/company";
  // Le stockage reste compatible avec les URL historiques. Les consommateurs vérifient leur usage.
  return urlSocieteCanonique(url) === url || (url.startsWith(prefixe)
    && /^\/[\p{L}\p{N}_.%~-]+\/$/u.test(url.slice(prefixe.length)));
}

function objet(valeur: unknown): valeur is Record<string, unknown> {
  return typeof valeur === "object" && valeur !== null && !Array.isArray(valeur);
}

function entier(valeur: unknown, minimum = 0): valeur is number {
  return typeof valeur === "number" && Number.isSafeInteger(valeur) && valeur >= minimum;
}

function texteNonVide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && valeur.trim().length > 0;
}

function texteOuNull(valeur: unknown): boolean {
  return valeur === null || texteNonVide(valeur);
}

function listeOptionnelle(valeur: unknown, verifier: (element: unknown) => boolean): boolean {
  return valeur === undefined || valeur === null || (Array.isArray(valeur) && valeur.every(verifier));
}

function dureeValide(valeur: unknown): boolean {
  return typeof valeur === "number" && Number.isFinite(valeur) && valeur >= 0 && valeur <= Number.MAX_SAFE_INTEGER;
}

function mesureSousPageValide(valeur: unknown): boolean {
  return objet(valeur) && ["absente", "non_tentee", "lue", "partielle", "echec"].some((statut) => statut === valeur.statut)
    && dureeValide(valeur.dureeMs)
    && ["entreesAvant", "entreesApres", "champsAjoutes", "doublonsEcartes"].every((cle) => entier(valeur[cle]))
    && (valeur.totalAnnonce === null || entier(valeur.totalAnnonce))
    && (valeur.motifPartiel === undefined || (valeur.statut === "partielle"
      && MOTIFS_LECTURE_PARTIELLE.some((motif) => motif === valeur.motifPartiel)));
}

function profilValide(valeur: unknown): boolean {
  return objet(valeur) && typeof valeur.nom === "string" && valeur.nom.length > 0
    && ["intitule", "employeurActuel", "localisation"].every((cle) => {
      const champ = valeur[cle];
      return champ === null || typeof champ === "string";
    }) && ["posteActuel", "formation", "aPropos"].every((cle) => {
      const champ = valeur[cle];
      return champ === undefined || champ === null || typeof champ === "string";
    }) && ["ville", "region", "pays", "zoneLocalisation"].every((cle) => {
      const champ = valeur[cle];
      return champ === undefined || texteOuNull(champ);
    }) && listeOptionnelle(valeur.experiences, (element) => {
      return objet(element) && texteNonVide(element.poste) && texteOuNull(element.employeur)
        && texteNonVide(element.periode)
        && ["lieuTravail", "typeContrat", "description"].every((cle) => element[cle] === undefined || texteOuNull(element[cle]));
    }) && listeOptionnelle(valeur.formations, (element) => {
      return objet(element) && texteNonVide(element.etablissement) && texteOuNull(element.diplomeDomaine)
        && texteOuNull(element.periode);
    }) && listeOptionnelle(valeur.competences, texteNonVide)
    && (valeur.lectureDetail === undefined
      || (objet(valeur.lectureDetail) && dureeValide(valeur.lectureDetail.ficheMs)
        && mesureSousPageValide(valeur.lectureDetail.experiences) && mesureSousPageValide(valeur.lectureDetail.competences)))
    && (valeur.degreRelation === undefined || valeur.degreRelation === null
      || valeur.degreRelation === 1 || valeur.degreRelation === 2 || valeur.degreRelation === 3)
    && (valeur.urlEmployeurActuel === undefined || valeur.urlEmployeurActuel === null
      || (typeof valeur.urlEmployeurActuel === "string" && urlEmployeurEnregistree(valeur.urlEmployeurActuel)));
}

function cibleValide(valeur: unknown, numeroPage: NombrePages | undefined, dernierRang: number): valeur is Cible {
  return objet(valeur) && typeof valeur.urlProfil === "string"
    && urlProfilCanonique(valeur.urlProfil) === valeur.urlProfil
    && valeur.numeroPage === numeroPage && entier(valeur.rang, dernierRang + 1);
}

function pageRechercheValide(valeur: unknown, numeroPage: NombrePages): valeur is RecherchePage {
  if (!objet(valeur) || valeur.numeroPage !== numeroPage || !Array.isArray(valeur.liens)
    || !entier(valeur.doublonsCartes) || typeof valeur.aucunResultatAffiche !== "boolean"
    || (valeur.pageSuivanteProposee !== null && typeof valeur.pageSuivanteProposee !== "boolean")) return false;
  const liens = new Set<string>();
  let dernierRang = 0;
  for (const lien of valeur.liens) {
    if (!cibleValide(lien, numeroPage, dernierRang) || liens.has(lien.urlProfil)) return false;
    liens.add(lien.urlProfil);
    dernierRang = lien.rang;
  }
  return valeur.aucunResultatAffiche === (liens.size === 0);
}

function coordonneesIdentiques(valeur: unknown, cible: Cible): boolean {
  return objet(valeur) && valeur.urlProfil === cible.urlProfil && valeur.numeroPage === cible.numeroPage
    && valeur.rang === cible.rang;
}

export function etatValide(valeur: unknown): valeur is Etat {
  if (!objet(valeur) || !objet(valeur.requete)) return false;
  const nombrePages = valeur.requete.pages === undefined ? 1 : valeur.requete.pages;
  if (!nombrePagesValide(nombrePages)) return false;
  if (
    valeur.schema !== 1
    || valeur.requete.url !== REQUETE.url || valeur.requete.motCle !== REQUETE.motCle
    || valeur.requete.numeroPage !== REQUETE.numeroPage
    || valeur.requete.maximumFiches !== requetePour(nombrePages).maximumFiches
    || typeof valeur.identifiant !== "string"
    || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(valeur.identifiant)
    || typeof valeur.creeLe !== "string" || typeof valeur.actualiseLe !== "string"
    || !entier(valeur.tentatives) || !entier(valeur.dureeMs)
    || !["en_cours", "termine", "partiel", "bloque", "echec"].some((s) => s === valeur.statut)
    || !Array.isArray(valeur.fiches) || valeur.fiches.length > valeur.requete.maximumFiches
    || !Array.isArray(valeur.incidents)
  ) return false;
  if (valeur.relance !== undefined && (!objet(valeur.relance)
    || !entier(valeur.relance.tentatives, 1) || valeur.relance.tentatives > 6
    || typeof valeur.relance.prochaine !== "string" || !Number.isFinite(Date.parse(valeur.relance.prochaine))
    || !["navigateur", "recherche", "profil"].includes(String(valeur.relance.etape))
    || (valeur.relance.numeroPage !== undefined && (!nombrePagesValide(valeur.relance.numeroPage) || valeur.relance.numeroPage > nombrePages))
    || !(valeur.relance.rang === null || entier(valeur.relance.rang, 1)))) return false;
  if (!valeur.incidents.every((incident: unknown) =>
    objet(incident) && ["auth_required", "access_restricted", "rate_limited", "unavailable", "navigation_error",
      "temporarily_unavailable", "attempts_exhausted", "selector_mismatch", "redirect_unexpected",
      "interrupted", "incomplete", "execution_error"].some((code) => code === incident.code)
    && ["navigateur", "recherche", "profil"].some((etape) => etape === incident.etape)
    && (incident.diagnosticSelecteur === undefined || (incident.code === "selector_mismatch" && DIAGNOSTICS_SELECTEUR.some((valeur) => valeur === incident.diagnosticSelecteur)))
    && (incident.numeroPage === undefined || (nombrePagesValide(incident.numeroPage) && incident.numeroPage <= nombrePages))
    && ((incident.statutHttp === undefined && incident.typeRequete === undefined)
      || ((incident.code === "access_restricted" || incident.code === "rate_limited") && incident.statutHttp === 429
        && ["document", "fetch", "xhr"].some((type) => type === incident.typeRequete)))
    && (incident.retryApresMs === undefined || (incident.statutHttp === 429 && entier(incident.retryApresMs)))
    && (incident.tentativeFiche === undefined || (incident.etape === "profil"
      && entier(incident.tentativeFiche, 1) && incident.tentativeFiche <= MAX_TENTATIVES_FICHE))
    && typeof incident.date === "string" && (incident.rang === null || entier(incident.rang, 1))
  )) return false;
  if (valeur.recherche === null) {
    return valeur.fiches.length === 0 && valeur.statut !== "termine";
  }
  if (
    !objet(valeur.recherche) || !Array.isArray(valeur.recherche.cibles)
    || valeur.recherche.cibles.length !== valeur.fiches.length
    || !entier(valeur.recherche.liensDistincts) || valeur.recherche.liensDistincts < valeur.fiches.length
    || !entier(valeur.recherche.doublonsCartes)
    || typeof valeur.recherche.aucunResultatAffiche !== "boolean"
    || !(valeur.recherche.pageSuivanteProposee === null
      || typeof valeur.recherche.pageSuivanteProposee === "boolean")
  ) return false;
  const cibles = valeur.recherche.cibles;
  const photosPages = valeur.recherche.pages;
  let selection: Cible[];
  if (photosPages !== undefined) {
    if (!Array.isArray(photosPages) || photosPages.length === 0 || photosPages.length > nombrePages
      || !photosPages.every((page, index) => pageRechercheValide(page, PAGES_RECHERCHE[index]))) return false;
    const fusion = fusionnerPages(photosPages, nombrePages);
    if (fusion.cibles.length !== cibles.length || fusion.liensDistincts !== valeur.recherche.liensDistincts
      || fusion.doublonsEntrePages !== valeur.recherche.doublonsEntrePages
      || fusion.doublonsCartes !== valeur.recherche.doublonsCartes
      || fusion.pageSuivanteProposee !== valeur.recherche.pageSuivanteProposee
      || fusion.aucunResultatAffiche !== valeur.recherche.aucunResultatAffiche) return false;
    selection = fusion.cibles;
  } else {
    if (nombrePages !== 1) return false;
    const liens = new Set<string>();
    let dernierRang = 0;
    selection = [];
    for (const cible of cibles) {
      if (!cibleValide(cible, undefined, dernierRang) || liens.has(cible.urlProfil)) return false;
      liens.add(cible.urlProfil);
      dernierRang = cible.rang;
      selection.push(cible);
    }
  }
  for (const [index, cible] of selection.entries()) {
    const fiche: unknown = valeur.fiches[index];
    if (
      !coordonneesIdentiques(cibles[index], cible)
      || !objet(fiche) || !coordonneesIdentiques(fiche.cible, cible)
      || (fiche.tentatives !== undefined
        && (!entier(fiche.tentatives, 1) || fiche.tentatives > MAX_TENTATIVES_FICHE))
    ) return false;
    if (fiche.statut === "lue" && profilValide(fiche.profil)) {
      if (fiche.rubriquesEnAttente !== undefined && (!Array.isArray(fiche.rubriquesEnAttente)
        || fiche.rubriquesEnAttente.length === 0 || fiche.rubriquesEnAttente.length > 2
        || new Set(fiche.rubriquesEnAttente).size !== fiche.rubriquesEnAttente.length
        || !fiche.rubriquesEnAttente.every((rubrique) => rubrique === "experiences" || rubrique === "competences"))) return false;
      continue;
    }
    if (fiche.statut === "indisponible" && (fiche.code === "unavailable"
      || (fiche.tentatives === MAX_TENTATIVES_FICHE
        && (fiche.code === "temporarily_unavailable" || fiche.code === "attempts_exhausted")))) continue;
    if (fiche.statut !== "a_traiter") return false;
  }
  const selectionComplete = nombrePages === 1 ? cibles.length === REQUETE.maximumFiches
    : Array.isArray(photosPages) && photosPages.length === nombrePages && cibles.length > 0;
  return valeur.statut !== "termine" || (selectionComplete && valeur.fiches.every((fiche) =>
    fiche.statut === "lue" && fiche.rubriquesEnAttente === undefined));
}

