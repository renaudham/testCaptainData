import { pagesDemandees, pagesLues, REQUETE, urlRecherchePage } from "./contrat.ts";
import type { Etat, IncidentConsigne, MesureSousPageProfil } from "./contrat.ts";
import { mesurerEnrichissement } from "./enrichissement.ts";

export function compteur(etat: Etat) {
  return {
    pagesDemandees: pagesDemandees(etat),
    pagesLues: pagesLues(etat),
    liensDistincts: etat.recherche?.liensDistincts ?? null,
    doublonsCartes: etat.recherche?.doublonsCartes ?? null,
    doublonsEntrePages: etat.recherche ? etat.recherche.doublonsEntrePages ?? 0 : null,
    fichesSelectionnees: etat.fiches.length,
    fichesLues: etat.fiches.filter((fiche) => fiche.statut === "lue").length,
    fichesIndisponibles: etat.fiches.filter((fiche) => fiche.statut === "indisponible").length,
    fichesRestantes: etat.fiches.filter((fiche) => fiche.statut === "a_traiter").length,
    tentativesFiches: etat.fiches.reduce((total, fiche) => total + (fiche.tentatives ?? 0), 0),
    relancesFiches: etat.fiches.reduce((total, fiche) => total + Math.max(0, (fiche.tentatives ?? 0) - 1), 0),
    enrichissement: mesurerEnrichissement(etat.fiches),
  };
}

export function incidentPour({ date, code, etape, rang, numeroPage, statutHttp, typeRequete, retryApresMs, tentativeFiche, diagnosticSelecteur }: IncidentConsigne) {
  return { date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche, ...(retryApresMs === undefined ? {} : { retryApresMs }), ...(diagnosticSelecteur ? { diagnosticSelecteur } : {}) };
}

function mesureSousPagePour({
  statut, dureeMs, entreesAvant, entreesApres, champsAjoutes, doublonsEcartes, totalAnnonce, motifPartiel,
}: MesureSousPageProfil): MesureSousPageProfil {
  return { statut, dureeMs, entreesAvant, entreesApres, champsAjoutes, doublonsEcartes, totalAnnonce,
    ...(motifPartiel ? { motifPartiel } : {}) };
}

export function resultatsPour(etat: Etat) {
  const mesures = compteur(etat);
  const details = etat.fiches.flatMap((fiche) => {
    if (fiche.statut !== "lue") return [];
    const numeroPage = fiche.cible.numeroPage ?? 1;
    const lectureDetail = fiche.profil.lectureDetail;
    return [{
      provenance: {
        motCle: REQUETE.motCle,
        urlRecherche: urlRecherchePage(numeroPage),
        numeroPage,
        rang: fiche.cible.rang,
        urlProfil: fiche.cible.urlProfil,
      },
      nom: fiche.profil.nom,
      rubriquesEnAttente: fiche.rubriquesEnAttente ?? [],
      intitule: fiche.profil.intitule,
      employeurActuel: fiche.profil.employeurActuel,
      localisation: fiche.profil.localisation,
      urlEmployeurActuel: fiche.profil.urlEmployeurActuel ?? null,
      posteActuel: fiche.profil.posteActuel ?? null,
      formation: fiche.profil.formation ?? null,
      aPropos: fiche.profil.aPropos ?? null,
      degreRelation: fiche.profil.degreRelation ?? null,
      ville: fiche.profil.ville ?? null,
      region: fiche.profil.region ?? null,
      pays: fiche.profil.pays ?? null,
      zoneLocalisation: fiche.profil.zoneLocalisation ?? null,
      experiences: fiche.profil.experiences?.map(({ poste, employeur, periode, lieuTravail, typeContrat, description }) => ({
        poste, employeur, periode,
        ...(lieuTravail !== undefined ? { lieuTravail } : {}),
        ...(typeContrat !== undefined ? { typeContrat } : {}),
        ...(description !== undefined ? { description } : {}),
      })) ?? null,
      formations: fiche.profil.formations?.map(({ etablissement, diplomeDomaine, periode }) => ({
        etablissement, diplomeDomaine, periode,
      })) ?? null,
      competences: fiche.profil.competences ?? null,
      lectureDetail: lectureDetail ? {
        ficheMs: lectureDetail.ficheMs,
        experiences: mesureSousPagePour(lectureDetail.experiences),
        competences: mesureSousPagePour(lectureDetail.competences),
      } : null,
    }];
  });
  return {
    identifiant: etat.identifiant,
    statut: etat.statut,
    actualiseLe: etat.actualiseLe,
    requete: etat.requete,
    pageSuivanteProposee: etat.recherche?.pageSuivanteProposee ?? null,
    aucunResultatAffiche: etat.recherche?.aucunResultatAffiche ?? null,
    dureeMs: etat.dureeMs,
    tentatives: etat.tentatives,
    relance: etat.relance ?? null,
    mesures,
    details,
    incidents: etat.incidents.map(incidentPour),
  };
}
