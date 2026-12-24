import { pageHtml } from "./page-bilan.ts";
import { pagesDemandees, pagesLues, urlProfilCanonique } from "./contrat.ts";
import type { Etat, Profil } from "./contrat.ts";
import { STATUTS, CHAMPS, CHAMPS_DETAIL, pourcentage, echapper, duree, mesuresTemps } from "./bilan-commun.ts";

type EssaiCouverture = { nom: string; etat: Etat };

function profilsLus(etat: Etat): Profil[] {
  return etat.fiches.flatMap((fiche) => fiche.statut === "lue" ? [fiche.profil] : []);
}

function profilsParUrl(etat: Etat): Map<string, Profil> {
  const profils = new Map<string, Profil>();
  for (const fiche of etat.fiches) {
    if (fiche.statut !== "lue") continue;
    const url = urlProfilCanonique(fiche.cible.urlProfil);
    if (url) profils.set(url, fiche.profil);
  }
  return profils;
}

function valeurRenseignee(valeur: Profil[keyof Profil]): boolean {
  return Array.isArray(valeur) ? valeur.length > 0
    : typeof valeur === "string" ? valeur.trim().length > 0 : Boolean(valeur);
}

function tauxChamp(profils: Profil[], renseigne: (profil: Profil) => boolean, mesure: boolean) {
  if (!profils.length) return { taux: null, cellule: "—" };
  if (!mesure) return { taux: null, cellule: "Non mesuré" };
  const nombre = profils.filter(renseigne).length;
  const taux = nombre / profils.length;
  return { taux, cellule: `${nombre} / ${profils.length} (${pourcentage.format(taux)})` };
}

export function bilanComparaisonCouvertureHtml(reference: EssaiCouverture, essai: EssaiCouverture): string {
  const essais = [reference, essai] as const;
  const jeux = essais.map(({ etat }) => profilsLus(etat));
  const profilsReference = profilsParUrl(reference.etat);
  const profilsEssai = profilsParUrl(essai.etat);
  const urlsCommunes = [...profilsReference.keys()].filter((url) => profilsEssai.has(url));
  const jeuxCommuns = [profilsReference, profilsEssai].map((profils) =>
    urlsCommunes.flatMap((url) => {
      const profil = profils.get(url);
      return profil ? [profil] : [];
    }));
  const entetes = essais.map(({ nom }) => `<th scope="col">${echapper(nom)}</th>`).join("");
  const ligne = (libelle: string, valeurs: string[]) =>
    `<tr><th scope="row">${libelle}</th>${valeurs.map((valeur) => `<td>${valeur}</td>`).join("")}</tr>`;
  const synthese = [
    ligne("Statut", essais.map(({ etat }) => STATUTS[etat.statut])),
    ligne("Pages lues / demandées", essais.map(({ etat }) => `${pagesLues(etat)} / ${pagesDemandees(etat)}`)),
    ligne("Profils lus / retenus", essais.map(({ etat }, index) => `${jeux[index].length} / ${etat.fiches.length}`)),
    ligne("Durée du workflow", essais.map(({ etat }) => duree(etat.dureeMs))),
    ligne("Temps moyen par profil lu", essais.map(({ etat }, index) => mesuresTemps(etat.dureeMs, jeux[index].length).moyenne)),
  ];
  const ecartFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
  const tableauCouverture = (echantillon: Profil[][], titreTableau: string) => {
    const ligneMesure = (libelle: string, renseigne: (profil: Profil) => boolean, suivi: (profil: Profil) => boolean) => {
      const [avant, apres] = echantillon.map((profils) => tauxChamp(profils, renseigne, profils.some(suivi)));
      const ecart = avant.taux === null || apres.taux === null
        ? "—" : `${ecartFormat.format((apres.taux - avant.taux) * 100)} pts`;
      return ligne(libelle, [avant.cellule, apres.cellule, ecart]);
    };
    const couverture = [
      ...CHAMPS.map(([cle, libelle]) => ligneMesure(libelle, (profil) => valeurRenseignee(profil[cle]), () => true)),
      ...CHAMPS_DETAIL.map(([cle, libelle]) => ligneMesure(libelle, (profil) => valeurRenseignee(profil[cle]),
        (profil) => profil[cle] !== undefined)),
      ...([["lieuTravail", "Lieu de travail d’au moins un poste"], ["typeContrat", "Type de contrat d’au moins un poste"],
        ["description", "Extrait de description d’au moins un poste"]] as const).map(([cle, libelle]) => ligneMesure(libelle,
        (profil) => profil.experiences?.some((experience) => valeurRenseignee(experience[cle])) ?? false,
        (profil) => profil.lectureDetail !== undefined || (profil.experiences?.some((experience) => experience[cle] !== undefined) ?? false))),
    ];
    return `<div class="defilement" tabindex="0" role="region" aria-label="${titreTableau}">
      <table><thead><tr><th scope="col">Champ</th>${entetes}<th scope="col">Écart</th></tr></thead>
      <tbody>${couverture.join("\n")}</tbody></table>
    </div>`;
  };
  const titre = "Comparaison de couverture et de durée · v03";
  return pageHtml(titre, '<li><a href="bilans.html">Historique des essais</a></li><li><a href="../../../index.html#bilan">Dossier du test technique</a></li>', `  <header>
    <h1>${titre}</h1>
    <p>Les taux portent sur les fiches lues. Le temps par profil inclut la recherche et les reprises. Le volume et les profils peuvent différer entre les deux essais.</p>
  </header>
  <section>
    <h2>Volumes et temps</h2>
    <table><thead><tr><th scope="col">Mesure</th>${entetes}</tr></thead><tbody>${synthese.join("\n")}</tbody></table>
  </section>
  <section>
    <h2>Champs renseignés</h2>
    <p>« Non mesuré » indique un champ absent du contrat effectivement utilisé lors de l’essai. Un champ mesuré et vide contribue au dénominateur.</p>
    ${tableauCouverture(jeux, "Couverture des fiches lues")}
  </section>
  <section>
    <h2>Champs renseignés sur les mêmes profils</h2>
    <p>Profils lus dans les deux essais selon leur URL canonique. Total commun de ${urlsCommunes.length}.</p>
    ${urlsCommunes.length ? tableauCouverture(jeuxCommuns, "Couverture des profils communs") : ""}
  </section>`);
}
