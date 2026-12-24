import type { Etat, MesureSousPageProfil } from "./contrat.ts";

type EtatMesure = Exclude<MesureSousPageProfil["statut"], "absente" | "lue">
  | "nonMesure" | "lienNonDetecte" | "lueTotalInconnu" | "totalAtteint";

function classer(mesure?: MesureSousPageProfil): EtatMesure {
  if (!mesure) return "nonMesure";
  if (mesure.statut === "absente") return "lienNonDetecte";
  if (mesure.statut !== "lue") return mesure.statut;
  if (mesure.totalAnnonce === null) return "lueTotalInconnu";
  return mesure.entreesApres >= mesure.totalAnnonce ? "totalAtteint" : "partielle";
}

function compteursVides(): Record<EtatMesure, number> {
  return {
    nonMesure: 0,
    lienNonDetecte: 0,
    non_tentee: 0,
    lueTotalInconnu: 0,
    totalAtteint: 0,
    partielle: 0,
    echec: 0,
  };
}

export function mesurerEnrichissement(fiches: Etat["fiches"]) {
  const experiences = compteursVides();
  const competences = compteursVides();
  for (const fiche of fiches) {
    if (fiche.statut !== "lue") continue;
    experiences[classer(fiche.profil.lectureDetail?.experiences)]++;
    competences[classer(fiche.profil.lectureDetail?.competences)]++;
  }
  return { experiences, competences };
}
