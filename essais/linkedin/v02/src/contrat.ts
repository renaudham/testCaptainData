export const ORIGINE = "https://www.linkedin.com";
export const REQUETE = {
  motCle: "CTO",
  numeroPage: 1,
  maximumFiches: 3,
  url: ORIGINE + "/search/results/people/?keywords=CTO&origin=SWITCH_SEARCH_VERTICAL",
} as const;

export type Cible = {
  rang: number;
  urlProfil: string;
};

export type Profil = {
  nom: string;
  intitule: string | null;
  employeurActuel: string | null;
  localisation: string | null;
};

export type Etape = "recherche" | "profil" | "navigateur";

export type CodeIncident =
  | "auth_required"
  | "access_restricted"
  | "unavailable"
  | "temporarily_unavailable"
  | "attempts_exhausted"
  | "navigation_error"
  | "selector_mismatch"
  | "redirect_unexpected"
  | "execution_error"
  | "interrupted"
  | "incomplete";

export class Incident extends Error {
  code: CodeIncident;
  etape: Etape;

  constructor(code: CodeIncident, etape: Etape) {
    super(code);
    this.code = code;
    this.etape = etape;
  }
}

export function urlProfilCanonique(lien: string): string | null {
  try {
    const url = new URL(lien, ORIGINE);
    const chemin = /^\/in\/([^/]+)\/?$/.exec(url.pathname);
    if (url.origin !== ORIGINE || url.username || url.password || !chemin) return null;
    const identifiant = decodeURIComponent(chemin[1]);
    if (!/^[\p{L}\p{N}_.-]{1,240}$/u.test(identifiant) || identifiant === "." || identifiant === "..") {
      return null;
    }
    return ORIGINE + "/in/" + encodeURIComponent(identifiant) + "/";
  } catch {
    return null;
  }
}

export type Recherche = {
  cibles: Cible[];
  liensDistincts: number;
  doublonsCartes: number;
  pageSuivanteProposee: boolean | null;
  aucunResultatAffiche: boolean;
};

export const MAX_TENTATIVES_FICHE = 2;

export type EtatFiche = (
  | { cible: Cible; statut: "a_traiter" }
  | { cible: Cible; statut: "lue"; profil: Profil }
  | { cible: Cible; statut: "indisponible"; code: "unavailable" | "temporarily_unavailable" | "attempts_exhausted" }
) & { tentatives?: number };

export type Etat = {
  schema: 1;
  identifiant: string;
  requete: typeof REQUETE;
  creeLe: string;
  actualiseLe: string;
  tentatives: number;
  dureeMs: number;
  statut: "en_cours" | "termine" | "partiel" | "bloque" | "echec";
  recherche: Recherche | null;
  fiches: EtatFiche[];
  incidents: { code: CodeIncident; etape: Etape; rang: number | null; date: string }[];
};
