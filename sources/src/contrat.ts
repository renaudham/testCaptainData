export const ORIGINE = "https://www.linkedin.com";
export const REQUETE = {
  motCle: "CTO",
  numeroPage: 1,
  maximumFiches: 3,
  url: ORIGINE + "/search/results/people/?keywords=CTO&origin=SWITCH_SEARCH_VERTICAL",
} as const;

export const PAGES_RECHERCHE = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type NombrePages = typeof PAGES_RECHERCHE[number];
export const MAX_FICHES_PAR_PAGE = 20;

export function nombrePagesValide(valeur: unknown): valeur is NombrePages {
  return PAGES_RECHERCHE.some((page) => page === valeur);
}

export function requetePour(pages: NombrePages) {
  return pages === 1 ? REQUETE : { ...REQUETE, pages, maximumFiches: pages * MAX_FICHES_PAR_PAGE };
}

export function urlRecherchePage(numeroPage: NombrePages): string {
  return numeroPage === 1 ? REQUETE.url : REQUETE.url + "&page=" + numeroPage;
}

export type Cible = {
  numeroPage?: NombrePages;
  rang: number;
  urlProfil: string;
};

export type ExperienceProfil = {
  poste: string;
  employeur: string | null;
  periode: string;
  lieuTravail?: string | null;
  typeContrat?: string | null;
  description?: string | null;
};

export type FormationProfil = {
  etablissement: string;
  diplomeDomaine: string | null;
  periode: string | null;
};

export const MOTIFS_LECTURE_PARTIELLE = ["limite_atteinte", "total_non_atteint", "progression_non_confirmee"] as const;

export type MesureSousPageProfil = {
  statut: "absente" | "non_tentee" | "lue" | "partielle" | "echec";
  motifPartiel?: typeof MOTIFS_LECTURE_PARTIELLE[number];
  dureeMs: number;
  entreesAvant: number;
  entreesApres: number;
  champsAjoutes: number;
  doublonsEcartes: number;
  totalAnnonce: number | null;
};

export type Profil = {
  nom: string;
  intitule: string | null;
  employeurActuel: string | null;
  localisation: string | null;
  urlEmployeurActuel?: string | null;
  posteActuel?: string | null;
  formation?: string | null;
  aPropos?: string | null;
  degreRelation?: 1 | 2 | 3 | null;
  ville?: string | null;
  region?: string | null;
  pays?: string | null;
  zoneLocalisation?: string | null;
  experiences?: ExperienceProfil[] | null;
  formations?: FormationProfil[] | null;
  competences?: string[] | null;
  lectureDetail?: { ficheMs: number; experiences: MesureSousPageProfil; competences: MesureSousPageProfil };
};

export type Etape = "recherche" | "profil" | "navigateur";
export type TypeRequete = "document" | "fetch" | "xhr";
type LimitationHttp = { statutHttp: 429; typeRequete: TypeRequete; retryApresMs?: number };

export type CodeIncident =
  | "auth_required"
  | "access_restricted"
  | "rate_limited"
  | "unavailable"
  | "temporarily_unavailable"
  | "attempts_exhausted"
  | "navigation_error"
  | "selector_mismatch"
  | "redirect_unexpected"
  | "execution_error"
  | "interrupted"
  | "incomplete";

export const DIAGNOSTICS_SELECTEUR = ["pagination_cartes", "pagination_bouton", "pagination_bouton_absent", "pagination_bouton_desactive", "pagination_bouton_ambigu", "pagination_bouton_clic_impossible", "pagination_transition", "recherche_cartes", "profil_initial_absent"] as const;
export type DiagnosticSelecteur = typeof DIAGNOSTICS_SELECTEUR[number];

export class Incident extends Error {
  code: CodeIncident;
  etape: Etape;
  limitationHttp?: LimitationHttp;
  diagnosticSelecteur?: DiagnosticSelecteur;
  profilPartiel?: Profil;
  rubriquesEnAttente?: ("experiences" | "competences")[];

  constructor(code: CodeIncident, etape: Etape, limitationHttp?: LimitationHttp) {
    super(code);
    this.code = code;
    this.etape = etape;
    this.limitationHttp = limitationHttp;
  }
}

export type IncidentConsigne = {
  code: CodeIncident;
  etape: Etape;
  rang: number | null;
  date: string;
  numeroPage?: NombrePages;
  tentativeFiche?: number;
  diagnosticSelecteur?: DiagnosticSelecteur;
} & Partial<LimitationHttp>;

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

export type RecherchePage = {
  numeroPage: NombrePages;
  liens: Cible[];
  doublonsCartes: number;
  pageSuivanteProposee: boolean | null;
  aucunResultatAffiche: boolean;
};

export type Recherche = {
  cibles: Cible[];
  liensDistincts: number;
  doublonsCartes: number;
  pageSuivanteProposee: boolean | null;
  aucunResultatAffiche: boolean;
  pages?: RecherchePage[];
  doublonsEntrePages?: number;
};

export function fusionnerPages(pages: RecherchePage[], nombrePages: NombrePages): Recherche {
  const cibles: Cible[] = [];
  const uniques = new Set<string>();
  let doublonsEntrePages = 0;
  for (const page of pages) {
    let selectionnees = 0;
    const limite = nombrePages === 1 ? REQUETE.maximumFiches : MAX_FICHES_PAR_PAGE;
    for (const lien of page.liens) {
      if (uniques.has(lien.urlProfil)) {
        doublonsEntrePages++;
        continue;
      }
      uniques.add(lien.urlProfil);
      if (selectionnees < limite) {
        cibles.push(lien);
        selectionnees++;
      }
    }
  }
  return {
    cibles,
    liensDistincts: uniques.size,
    doublonsCartes: pages.reduce((total, page) => total + page.doublonsCartes, 0),
    pageSuivanteProposee: pages.at(-1)?.pageSuivanteProposee ?? null,
    aucunResultatAffiche: uniques.size === 0 && pages.every((page) => page.aucunResultatAffiche),
    pages,
    doublonsEntrePages,
  };
}

export const MAX_TENTATIVES_FICHE = 2;

export type EtatFiche = (
  | { cible: Cible; statut: "a_traiter" }
  | { cible: Cible; statut: "lue"; profil: Profil; rubriquesEnAttente?: ("experiences" | "competences")[] }
  | { cible: Cible; statut: "indisponible"; code: "unavailable" | "temporarily_unavailable" | "attempts_exhausted" }
) & { tentatives?: number };

export type Etat = {
  schema: 1;
  identifiant: string;
  requete: ReturnType<typeof requetePour>;
  creeLe: string;
  actualiseLe: string;
  tentatives: number;
  dureeMs: number;
  statut: "en_cours" | "termine" | "partiel" | "bloque" | "echec";
  recherche: Recherche | null;
  fiches: EtatFiche[];
  incidents: IncidentConsigne[];
  relance?: { tentatives: number; prochaine: string; etape: Etape; numeroPage?: NombrePages; rang: number | null };
};

export function pagesDemandees(etat: Etat): NombrePages {
  return "pages" in etat.requete ? etat.requete.pages : 1;
}

export function pagesLues(etat: Etat): number {
  return etat.recherche?.pages?.length ?? (etat.recherche ? 1 : 0);
}

export function traitementComplet(etat: Etat): boolean {
  return pagesLues(etat) === pagesDemandees(etat)
    && etat.fiches.every((fiche) => fiche.statut !== "a_traiter"
      && !(fiche.statut === "lue" && fiche.rubriquesEnAttente?.length));
}
