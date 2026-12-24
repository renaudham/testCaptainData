import type { Etat, Profil } from "./contrat.ts";

export const STATUTS: Record<Etat["statut"], string> = {
  en_cours: "En cours",
  termine: "Terminé",
  partiel: "Partiel",
  bloque: "Bloqué",
  echec: "Échec",
};

export const CHAMPS: [keyof Profil, string][] = [
  ["nom", "Nom"], ["intitule", "Intitulé professionnel"], ["localisation", "Localisation"],
  ["posteActuel", "Poste actuel"], ["employeurActuel", "Employeur actuel"],
  ["urlEmployeurActuel", "Lien LinkedIn de l’employeur"], ["formation", "Formation"],
  ["aPropos", "Extrait Infos"], ["degreRelation", "Degré de relation"],
];

export const CHAMPS_DETAIL: [keyof Profil, string][] = [
  ["ville", "Ville"], ["region", "Région"], ["pays", "Pays"], ["zoneLocalisation", "Zone du profil"],
  ["experiences", "Expériences"], ["formations", "Formations détaillées"], ["competences", "Compétences visibles"],
];

export const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export const decimalTempsMoyen = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

export const pourcentage = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

export function echapper(valeur: string): string {
  return valeur.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function duree(ms: number): string {
  return decimal.format(ms / 1000) + " s";
}

export function dureeLisible(ms: number): string {
  const totalSecondes = Math.round(ms / 1000);
  const heures = Math.floor(totalSecondes / 3600);
  const minutes = Math.floor(totalSecondes / 60) % 60;
  const secondes = totalSecondes % 60;
  return [
    heures > 0 ? heures + " h" : "",
    minutes > 0 ? minutes + " min" : "",
    secondes > 0 || totalSecondes === 0 ? secondes + " s" : "",
  ].filter(Boolean).join(" ");
}

export function mesuresTemps(dureeMs: number, fichesLues: number) {
  if (!Number.isFinite(dureeMs) || dureeMs <= 0 || fichesLues <= 0) {
    return { moyenne: "—", projection: "—" };
  }
  const msParProfil = dureeMs / fichesLues;
  return {
    moyenne: decimalTempsMoyen.format(msParProfil / 1000) + " s",
    projection: dureeLisible(msParProfil * 1000),
  };
}
