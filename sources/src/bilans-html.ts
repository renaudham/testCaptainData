/* WARNING — URL SOCIÉTÉ ET RESPONSABILITÉS DU BILAN CONTACTS
 * LES URL AFFICHÉES PEUVENT DIVERGER DES URL ACCEPTÉES PAR LA COLLECTE.
 * BILANHTML CALCULE DES INDICATEURS ET LES MET EN PAGE DANS LA MÊME FONCTION.
 */

import { STATUTS, CHAMPS, CHAMPS_DETAIL, decimal, pourcentage, echapper, duree, mesuresTemps } from "./bilan-commun.ts";
export { bilanComparaisonCouvertureHtml } from "./bilan-couverture.ts";
import { pageHtml } from "./page-bilan.ts";
import { ORIGINE, pagesLues, urlProfilCanonique } from "./contrat.ts";
import type { Etat, ExperienceProfil, MesureSousPageProfil, Profil } from "./contrat.ts";
import type { compteur } from "./stockage.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { ancreSociete } from "./bilan-societes.ts";

export const FICHIERS_BILAN = ["bilan.html", "bilan.md", "resultats.json", "etat.json"] as const;
export type FichierBilan = typeof FICHIERS_BILAN[number];
type Mesures = ReturnType<typeof compteur>;

export type LigneComparaison =
  | { nom: string; fichiers: FichierBilan[]; etat: Etat; mesures: Mesures }
  | { nom: string; fichiers: FichierBilan[]; diagnostic: "État absent" | "État illisible" };


const LIBELLES_FICHIERS: Record<FichierBilan, string> = {
  "bilan.html": "Bilan HTML",
  "bilan.md": "Markdown",
  "resultats.json": "Résultats JSON archivés",
  "etat.json": "État JSON",
};

const DEGRES = { 1: "1er", 2: "2e", 3: "3e+" };
const STATUTS_SOUS_PAGE: Record<MesureSousPageProfil["statut"], string> = {
  absente: "Lien absent",
  non_tentee: "Non ouverte",
  lue: "Lue",
  partielle: "Partielle",
  echec: "Échec",
};

const millisecondes = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const dateUTC = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short", timeStyle: "medium", timeZone: "UTC",
});
const NOTE_PROJECTION = "La moyenne inclut la recherche et les reprises mesurées. La projection suppose des fiches accessibles et un rythme constant.";

function horodatage(valeur: string): string {
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? "—" : dateUTC.format(date) + " UTC";
}


function texteOuTiret(valeur?: string | null): string {
  return valeur?.trim() ? echapper(valeur) : "—";
}

function listeRepliable(elements: string[]): string {
  if (!elements.length) return "—";
  const liste = (partie: string[]) => `<ul>${partie.map((element) => `<li>${element}</li>`).join("")}</ul>`;
  return liste(elements.slice(0, 4)) + (elements.length > 4
    ? `<details><summary>Voir les ${elements.length - 4} autres</summary>${liste(elements.slice(4))}</details>` : "");
}

function listeDetails(lignes: (string | null | undefined)[][], repliable = false): string {
  const libelles = lignes.map((ligne) => ligne.filter(Boolean).join(" · ")).filter(Boolean);
  const elements = libelles.map(echapper);
  return repliable ? listeRepliable(elements) : elements.length ? `<ul>${elements.map((element) => `<li>${element}</li>`).join("")}</ul>` : "—";
}

function listeExperiences(experiences: ExperienceProfil[]): string {
  if (!experiences.length) return "—";
  return listeRepliable(experiences.map(({ poste, employeur, periode, lieuTravail, typeContrat, description }) => {
    const libelle = echapper([poste, employeur, periode, typeContrat].filter(Boolean).join(" · "));
    const lieu = lieuTravail ? `<br><small>Lieu de travail</small> ${echapper(lieuTravail)}` : "";
    const details = description ? `<details><summary>Voir la description</summary><p>${echapper(description)}</p></details>` : "";
    return `${libelle}${lieu}${details}`;
  }));
}

function lienOuTexte(libelle: string | null, url: string | null): string {
  const texte = texteOuTiret(libelle);
  return url ? `<a href="${echapper(url)}">${texte}</a>` : texte;
}

/* WARNING — VALIDATION PROPRE AU LIEN DU BILAN CONTACTS
 * LES URL ENCODÉES AVEC LETTRES UNICODE OU POINTS PEUVENT ÊTRE AFFICHÉES ICI
 * ALORS QUE LA COLLECTE SOCIÉTÉS LES ÉCARTE. LA CASSE EST CONSERVÉE ICI.
 */
function urlSocieteValide(url?: string | null): string | null {
  const prefixe = ORIGINE + "/company/";
  if (!url?.startsWith(prefixe) || !url.endsWith("/")) return null;
  try {
    const identifiant = decodeURIComponent(url.slice(prefixe.length, -1));
    if (!/^[\p{L}\p{N}_.-]{1,240}$/u.test(identifiant) || identifiant === "." || identifiant === "..") return null;
    const canonique = prefixe + encodeURIComponent(identifiant) + "/";
    return url === canonique ? canonique : null;
  } catch {
    return null;
  }
}




function lienFichier(nom: FichierBilan, prefixe = ""): string {
  return `<a href="${prefixe}${nom}">${LIBELLES_FICHIERS[nom]}</a>`;
}

type LigneSousPages = { libelle: string; lectureDetail?: Profil["lectureDetail"] | null };
type TotauxSousPage = Omit<MesureSousPageProfil, "statut" | "totalAnnonce" | "motifPartiel">;

const MOTIFS_PARTIELS: Record<NonNullable<MesureSousPageProfil["motifPartiel"]>, string> = {
  limite_atteinte: "Limite de lecture atteinte",
  total_non_atteint: "Total annoncé non atteint",
  progression_non_confirmee: "Progression non confirmée",
};

function tempsSousPages(dureeMs: number): string {
  return `${millisecondes.format(dureeMs)} ms`;
}

function bilanMesure(mesure: TotauxSousPage): string {
  const { entreesAvant, entreesApres, champsAjoutes, doublonsEcartes, dureeMs } = mesure;
  const gain = entreesApres - entreesAvant;
  return `${entreesAvant} → ${entreesApres} (${gain > 0 ? "+" : ""}${gain})<br>
      <small>${champsAjoutes} champs ajoutés · ${doublonsEcartes} doublons écartés</small><br>${tempsSousPages(dureeMs)}`;
}

function celluleSousPage(mesure: MesureSousPageProfil): string {
  const statut = STATUTS_SOUS_PAGE[mesure.statut];
  const annonce = mesure.totalAnnonce === null ? "" : ` · ${mesure.totalAnnonce} annoncées`;
  const motif = mesure.motifPartiel ? `<br><small>${MOTIFS_PARTIELS[mesure.motifPartiel]}</small>` : "";
  return `<td class="etat-sous-page etat-${mesure.statut}"><strong>${statut}</strong>${annonce}${motif}<br>${bilanMesure(mesure)}</td>`;
}

function totalRubrique(lignes: LigneSousPages[], rubrique: "experiences" | "competences"): TotauxSousPage {
  return lignes.reduce((total, { lectureDetail }) => {
    if (!lectureDetail) return total;
    const mesure = lectureDetail[rubrique];
    return {
      dureeMs: total.dureeMs + mesure.dureeMs,
      entreesAvant: total.entreesAvant + mesure.entreesAvant,
      entreesApres: total.entreesApres + mesure.entreesApres,
      champsAjoutes: total.champsAjoutes + mesure.champsAjoutes,
      doublonsEcartes: total.doublonsEcartes + mesure.doublonsEcartes,
    };
  }, { dureeMs: 0, entreesAvant: 0, entreesApres: 0, champsAjoutes: 0, doublonsEcartes: 0 });
}

function tableauSousPages(lignes: LigneSousPages[]): string {
  const nombreMesure = lignes.filter(({ lectureDetail }) => lectureDetail).length;
  const ficheMs = lignes.reduce((total, { lectureDetail }) => total + (lectureDetail?.ficheMs ?? 0), 0);
  const experiences = totalRubrique(lignes, "experiences");
  const competences = totalRubrique(lignes, "competences");
  const lignesHtml = lignes.map(({ libelle, lectureDetail }) => {
    const entete = `<th scope="row">${echapper(libelle)}</th>`;
    if (!lectureDetail) return `<tr>${entete}<td colspan="4">Mesure indisponible</td></tr>`;
    const dureeAjoutee = lectureDetail.experiences.dureeMs + lectureDetail.competences.dureeMs;
    return `<tr>${entete}<td>${tempsSousPages(lectureDetail.ficheMs)}</td><td>${tempsSousPages(dureeAjoutee)}</td>
      ${celluleSousPage(lectureDetail.experiences)}${celluleSousPage(lectureDetail.competences)}</tr>`;
  });
  return `<section id="bilan-sous-pages">
    <h2>Gain des sous-pages</h2>
    <p>Mesures disponibles pour ${nombreMesure} sur ${lignes.length} profils. Les comptes comparent les entrées avant et après lecture, sur le même profil. Les durées ajoutées mesurent les deux rubriques.</p>
    <div class="defilement" tabindex="0" role="region" aria-label="Tableau des gains par profil">
      <table class="enrichissement">
        <thead><tr><th scope="col">Profil</th><th scope="col">Fiche seule</th><th scope="col">Temps ajouté</th><th scope="col">Expériences</th><th scope="col">Compétences</th></tr></thead>
        <tbody>${lignesHtml.join("\n")}</tbody>
        ${nombreMesure ? `<tfoot><tr><th scope="row">Total mesuré</th><td>${tempsSousPages(ficheMs)}</td>
          <td>${tempsSousPages(experiences.dureeMs + competences.dureeMs)}</td><td>${bilanMesure(experiences)}</td>
          <td>${bilanMesure(competences)}</td></tr></tfoot>` : ""}
      </table>
    </div>
  </section>`;
}

export function bilanComparaisonSousPagesHtml(profils: LigneSousPages[], note?: string): string {
  const titre = "Comparaison des sous-pages de profils · v03";
  return pageHtml(titre, '<li><a href="../../index.html#bilan">Dossier du test technique</a></li>', `  <header>
    <h1>${titre}</h1>
    <p>Échantillon fixe de profils · fiche seule, puis Expériences, puis Compétences.</p>
    ${note ? `<p>${echapper(note)}</p>` : ""}
  </header>
  ${tableauSousPages(profils)}`);
}

/* WARNING — CALCUL ET RENDU COUPLÉS
 * LES COMPTAGES PAR PAGE, LA COUVERTURE DES CHAMPS ET LA PROJECTION SONT
 * PRÉPARÉS DANS LA FONCTION QUI CONSTRUIT LE HTML DU BILAN.
 */
export function bilanHtml(nom: string, etat: Etat, mesures: Mesures, fichiers: FichierBilan[], societes?: EtatSocietes | null): string {
  const titre = "Bilan " + echapper(nom);
  const fichesLues = etat.fiches.filter((fiche) => fiche.statut === "lue");
  const { moyenne, projection } = mesuresTemps(etat.dureeMs, mesures.fichesLues);
  const noteEssaiIncomplet = etat.statut !== "termine" && projection !== "—"
    ? " Essai incomplet. La projection repose sur les fiches déjà lues."
    : "";
  const pages = Array.from({ length: pagesLues(etat) }, (_, index) => {
    const numero = index + 1;
    const fiches = etat.fiches.filter(({ cible }) => (cible.numeroPage ?? 1) === numero);
    const recherche = etat.recherche?.pages?.[index];
    const liens = recherche?.liens.length ?? etat.recherche?.liensDistincts ?? "—";
    return `<tr><th scope="row">${numero}</th><td>${liens}</td><td>${fiches.length}</td><td>${fiches.filter((fiche) => fiche.statut === "lue").length}</td><td>${fiches.filter((fiche) => fiche.statut === "indisponible").length}</td><td>${fiches.filter((fiche) => fiche.statut === "a_traiter").length}</td></tr>`;
  });
  const champsDetail = CHAMPS_DETAIL.filter(([cle]) => fichesLues.some(({ profil }) => profil[cle] !== undefined));
  const mesuresSousPages = fichesLues.some(({ profil }) => profil.lectureDetail)
    ? tableauSousPages(fichesLues.map(({ profil }) => ({ libelle: profil.nom, lectureDetail: profil.lectureDetail })))
    : "";
  const enrichissement = mesures.enrichissement;
  const bilanEnrichissement = fichesLues.length ? `<section id="couverture-sous-pages">
    <h2>Couverture des sous-pages</h2>
    <p>Le statut du workflow décrit le traitement des fiches. Ce tableau indique ce qui a été récupéré pour chaque rubrique des fiches lues.</p>
    <div class="defilement"><table aria-label="Couverture des sous-pages">
      <thead><tr><th scope="col">Rubrique</th><th scope="col">Total annoncé atteint</th><th scope="col">Lue sans total connu</th><th scope="col">Partielle</th><th scope="col">En échec</th><th scope="col">Lien non détecté</th><th scope="col">Non ouverte</th><th scope="col">Non mesurée</th></tr></thead>
      <tbody>${(["experiences", "competences"] as const).map((rubrique) => {
        const m = enrichissement[rubrique];
        const libelle = rubrique === "experiences" ? "Expériences" : "Compétences";
        return `<tr><th scope="row">${libelle}</th><td>${m.totalAtteint}</td><td>${m.lueTotalInconnu}</td><td>${m.partielle}</td><td>${m.echec}</td><td>${m.lienNonDetecte}</td><td>${m.non_tentee}</td><td>${m.nonMesure}</td></tr>`;
      }).join("\n")}</tbody>
    </table></div>
  </section>` : "";
  const couverture = [...CHAMPS, ...champsDetail].map(([cle, libelle]) => {
    const renseignees = fichesLues.filter(({ profil }) => {
      const valeur = profil[cle];
      return Array.isArray(valeur) ? valeur.length > 0 : Boolean(valeur);
    }).length;
    return `<tr><th scope="row">${libelle}</th><td>${renseignees} / ${fichesLues.length}</td><td>${fichesLues.length ? pourcentage.format(renseignees / fichesLues.length) : "—"}</td></tr>`;
  });
  const incidents = etat.incidents.map(({ date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche, diagnosticSelecteur }) =>
    `<tr><td>${horodatage(date)}</td><td>${etape}</td><td>${numeroPage ?? "—"}</td><td>${rang ?? "—"}</td><td><code>${code}</code>${diagnosticSelecteur ? ` · ${echapper(diagnosticSelecteur)}` : ""}</td><td>${statutHttp ? "HTTP " + statutHttp + " · " + typeRequete : "—"}</td><td>${tentativeFiche ?? "—"}</td></tr>`);
  const profils = fichesLues.map(({ cible, profil }) => {
    const urlProfil = urlProfilCanonique(cible.urlProfil) === cible.urlProfil ? cible.urlProfil : null;
    const urlSociete = urlSocieteValide(profil.urlEmployeurActuel);
    const employeur = profil.employeurActuel || (urlSociete ? "Fiche société" : null);
    /* WARNING — LIEN VERS LE BILAN SOCIÉTÉ
     * LE LIEN DÉPEND DES CONTACTS DÉJÀ RATTACHÉS DANS L’ÉTAT SOCIÉTÉS.
     * UNE FICHE LUE APRÈS REPRISE PEUT MANQUER DANS CET ÉTAT.
     */
    const societe = societes?.societes.find((element) => element.statut === "lue"
      && element.contacts.some((contact) => contact.urlProfil === urlProfil));
    const lienBilanSociete = societe
      ? `<br><a href="bilan-societes.html#${encodeURIComponent(ancreSociete(societe.cle))}">Bilan société</a>` : "";
    const degre = profil.degreRelation ? DEGRES[profil.degreRelation] : "—";
    const lieu = [profil.ville, profil.region, profil.pays].filter(Boolean).join(" · ");
    const zone = profil.zoneLocalisation ? `<small>Zone du profil</small> ${echapper(profil.zoneLocalisation)}` : "";
    const geographie = [echapper(lieu), zone].filter(Boolean).join("<br>") || "—";
    const detail = champsDetail.length ? `
        <td>${geographie}</td>
        <td class="details-profil">${listeExperiences(profil.experiences ?? [])}</td>
        <td class="details-profil">${listeDetails((profil.formations ?? []).map(({ etablissement, diplomeDomaine, periode }) => [etablissement, diplomeDomaine, periode]))}</td>
        <td class="details-profil">${listeDetails((profil.competences ?? []).map((competence) => [competence]), true)}</td>` : "";
    return `<tr data-ville="${echapper(profil.ville ?? "")}">
        <th scope="row">${lienOuTexte(profil.nom, urlProfil)}</th><td>${cible.numeroPage ?? 1}</td><td>${cible.rang}</td>
        <td>${texteOuTiret(profil.intitule)}</td><td>${texteOuTiret(profil.posteActuel)}</td><td>${lienOuTexte(employeur, urlSociete)}${lienBilanSociete}</td>
        <td>${texteOuTiret(profil.localisation)}</td><td>${texteOuTiret(profil.formation)}</td><td>${degre}</td>
        <td class="infos">${texteOuTiret(profil.aPropos)}</td>${detail}
      </tr>`;
  });
  const navigation = '<li><a href="../bilans.html">Comparatif des essais</a></li>'
    + (mesuresSousPages ? '<li><a href="#bilan-sous-pages">Gain des sous-pages</a></li>' : "")
    + '<li><a href="#profils-collectes">Profils collectés</a></li>'
    + fichiers.filter((fichier) => fichier !== "bilan.html").map((fichier) => `<li>${lienFichier(fichier)}</li>`).join("");
  const sections = '<li><a href="#provenance">Provenance par page</a></li>'
    + '<li><a href="#champs">Champs renseignés</a></li>'
    + '<li><a href="#incidents">Reprise et incidents</a></li>'
    + (bilanEnrichissement ? '<li><a href="#couverture-sous-pages">Couverture des sous-pages</a></li>' : "")
    + (mesuresSousPages ? '<li><a href="#bilan-sous-pages">Gain des sous-pages</a></li>' : "")
    + '<li><a href="#profils-collectes">Profils collectés</a></li>';
  return pageHtml(titre, navigation, `  <header>
    <h1>${titre}</h1>
    <p>Recherche CTO · v03 · <strong>${STATUTS[etat.statut]}</strong></p>
    <p>Identifiant <code>${echapper(etat.identifiant)}</code> · Point durable du ${horodatage(etat.actualiseLe)}</p>
    <p>Résultats API : <code>GET /api/v1/workflows/${echapper(etat.identifiant)}/results</code> (serveur local actif). Les archives JSON existantes reflètent leur dernière génération.</p>
    <dl class="chiffres">
      <div><dt>Pages lues</dt><dd>${mesures.pagesLues} / ${mesures.pagesDemandees}</dd></div>
      <div><dt>Fiches lues</dt><dd>${mesures.fichesLues} / ${mesures.fichesSelectionnees}</dd></div>
      <div><dt>Fiches indisponibles</dt><dd>${mesures.fichesIndisponibles}</dd></div>
      <div><dt>À traiter</dt><dd>${mesures.fichesRestantes}</dd></div>
      <div><dt>Durée cumulée</dt><dd>${duree(etat.dureeMs)}</dd></div>
      <div><dt>Fiches lues par minute</dt><dd>${etat.dureeMs > 0 && fichesLues.length ? decimal.format(fichesLues.length * 60_000 / etat.dureeMs) : "—"}</dd></div>
    </dl>
    <dl class="chiffres rythme">
      <div><dt>Temps moyen par profil</dt><dd>${moyenne}</dd></div>
      <div><dt>Projection pour 1 000 profils</dt><dd>${projection}</dd></div>
    </dl>
    <p><small>${NOTE_PROJECTION}${noteEssaiIncomplet}</small></p>
  </header>
  <section id="provenance">
    <h2>Provenance par page</h2>
    <p>${mesures.liensDistincts ?? "—"} liens distincts, ${mesures.doublonsCartes ?? "—"} doublons de cartes et ${mesures.doublonsEntrePages ?? "—"} doublons entre pages. La fiche conserve la première page et le premier rang retenus dans le JSON de résultats lorsqu’il est disponible.</p>
    ${pages.length ? `<div class="defilement"><table aria-label="Résultats par page">
      <thead><tr><th scope="col">Page</th><th scope="col">Liens de la page</th><th scope="col">Fiches retenues</th><th scope="col">Lues</th><th scope="col">Indisponibles</th><th scope="col">À traiter</th></tr></thead>
      <tbody>${pages.join("\n")}</tbody></table></div>` : "<p>Aucune page enregistrée.</p>"}
  </section>
  <section id="champs">
    <h2>Champs renseignés</h2>
    <p>Les taux sont calculés sur les ${fichesLues.length} fiches lues.</p>
    <table aria-label="Couverture des champs">
      <thead><tr><th scope="col">Champ</th><th scope="col">Fiches renseignées</th><th scope="col">Taux</th></tr></thead>
      <tbody>${couverture.join("\n")}</tbody>
    </table>
  </section>
  <section id="incidents">
    <h2>Reprise et incidents</h2>
    <p>Workflow · ${etat.tentatives} tentative(s), dont ${Math.max(0, etat.tentatives - 1)} reprise(s).</p>
    <p>Fiches · ${mesures.tentativesFiches} tentative(s) enregistrée(s), dont ${mesures.relancesFiches} relance(s).</p>
    ${incidents.length ? `<div class="defilement"><table aria-label="Incidents">
      <thead><tr><th scope="col">Date</th><th scope="col">Étape</th><th scope="col">Page</th><th scope="col">Rang</th><th scope="col">Code</th><th scope="col">HTTP · requête</th><th scope="col">Tentative de fiche</th></tr></thead>
      <tbody>${incidents.join("\n")}</tbody></table></div>` : "<p>Aucun incident consigné.</p>"}
  </section>
  ${bilanEnrichissement}
  ${mesuresSousPages}
  <section id="profils-collectes">
    <h2>Profils collectés</h2>
    ${profils.length ? `<p>${profils.length} fiche${profils.length > 1 ? "s" : ""} dans l’ordre des résultats. Le tiret indique un champ absent.</p>
    <div class="outils-profils">
      <label>Rechercher <input type="search" id="filtre-profils" placeholder="Nom, poste, compétence…"></label>
      <label>Ville <select id="filtre-ville"><option value="">Toutes les villes</option></select></label>
      <span id="nombre-profils" aria-live="polite"></span>
      <details class="aide-profils"><summary aria-label="Aide sur le tableau">i</summary><div>
        Clique sur un en-tête pour trier. Clique à nouveau pour inverser le tri. Fais défiler le tableau horizontalement pour voir les autres colonnes.
      </div></details>
      <span id="tri-profils" class="visuellement-masque" aria-live="polite">Tri : ordre des résultats.</span>
    </div>
    <div class="defilement defilement-profils" tabindex="0" role="region" aria-label="Tableau des profils collectés">
      <table class="profils" aria-label="Détail des profils collectés">
        <thead><tr><th scope="col">Nom</th><th scope="col">Page</th><th scope="col">Rang</th><th scope="col">Intitulé professionnel</th><th scope="col">Poste actuel</th><th scope="col">Employeur actuel</th><th scope="col">Localisation</th><th scope="col">Formation</th><th scope="col">Degré</th><th scope="col">Infos</th>${champsDetail.length ? '<th scope="col">Ville, région, pays</th><th scope="col">Expériences</th><th scope="col">Formations détaillées</th><th scope="col">Compétences visibles</th>' : ""}</tr></thead>
        <tbody>${profils.join("\n")}</tbody>
      </table>
    </div>
    <script>
      (() => {
        const table = document.querySelector('.profils');
        const filtre = document.getElementById('filtre-profils');
        const ville = document.getElementById('filtre-ville');
        const tri = document.getElementById('tri-profils');
        const compteur = document.getElementById('nombre-profils');
        const corps = table.tBodies[0];
        const lignes = Array.from(corps.rows);
        const normaliser = valeur => valeur.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLocaleLowerCase('fr');
        const villes = [...new Set(lignes.map(ligne => ligne.dataset.ville).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
        villes.forEach(nom => { const option = document.createElement('option'); option.value = nom; option.textContent = nom; ville.appendChild(option); });
        const appliquerFiltre = () => {
          const recherche = normaliser(filtre.value.trim());
          let visibles = 0;
          lignes.forEach(ligne => { ligne.hidden = !normaliser(ligne.textContent).includes(recherche) || (ville.value && ligne.dataset.ville !== ville.value); if (!ligne.hidden) visibles++; });
          compteur.textContent = visibles + ' profil(s) affiché(s) sur ' + lignes.length;
        };
        filtre.addEventListener('input', appliquerFiltre);
        ville.addEventListener('change', appliquerFiltre);
        table.tHead.rows[0].querySelectorAll('th').forEach((entete, index) => {
          const bouton = document.createElement('button');
          bouton.type = 'button'; bouton.textContent = entete.textContent; bouton.setAttribute('aria-label', 'Trier par ' + entete.textContent);
          entete.replaceChildren(bouton);
          bouton.addEventListener('click', () => {
            const ordre = entete.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
            table.tHead.querySelectorAll('th').forEach(cellule => cellule.removeAttribute('aria-sort'));
            entete.setAttribute('aria-sort', ordre);
            tri.textContent = 'Tri : ' + bouton.textContent + (ordre === 'ascending' ? ' croissant' : ' décroissant');
            lignes.sort((a, b) => {
              const gauche = a.cells[index].textContent.trim(); const droite = b.cells[index].textContent.trim();
              return (ordre === 'ascending' ? 1 : -1) * gauche.localeCompare(droite, 'fr', { numeric: true, sensitivity: 'base' });
            });
            lignes.forEach(ligne => corps.appendChild(ligne));
          });
        });
        appliquerFiltre();
      })();
    </script>` : "<p>Aucune fiche lue pour cet essai.</p>"}
  </section>`, sections);
}

export function comparaisonHtml(lignes: LigneComparaison[]): string {
  const lignesHtml = lignes.map((ligne) => {
    const nom = echapper(ligne.nom);
    const liens = ligne.fichiers.map((fichier) => lienFichier(fichier, nom + "/")).join(" ");
    const fichiers = `<td><div class="fichiers">${liens || "—"}</div></td>`;
    const date = "etat" in ligne ? `<br><small>${horodatage(ligne.etat.actualiseLe)}</small>` : "";
    const cellules = cellulesComparaison(ligne).map((cellule) => `<td>${cellule}</td>`).join("");
    return `<tr><th scope="row">${nom}${date}</th>${cellules}${fichiers}</tr>`;
  });
  return pageHtml("Comparatif des essais v03", '<li><a href="../index.html#bilan">Dossier du test technique</a></li><li><a href="bilans.md">Comparatif Markdown</a></li>', `  <header>
    <h1>Comparatif des essais v03</h1>
    <p>${lignes.length} exécution(s) locale(s). Les essais peuvent couvrir les mêmes personnes avec des critères ou des sélecteurs différents. Les chiffres s’interprètent par exécution.</p>
    <p>Les liens ouvrent les bilans et les preuves locales disponibles. Les fichiers JSON peuvent contenir des données personnelles.</p>
  </header>
  <section>
    <h2>Historique des exécutions</h2>
    ${lignes.length ? `<div class="defilement" tabindex="0" role="region" aria-label="Tableau comparatif des essais">
      <table class="comparaison" aria-label="Comparatif des essais v03">
        <thead><tr><th scope="col">Exécution</th><th scope="col">Statut</th><th scope="col">Pages lues / prévues</th><th scope="col">Fiches lues / retenues</th><th scope="col">Durée</th><th scope="col">Temps moyen par profil</th><th scope="col">Projection pour 1 000 profils</th><th scope="col">Reprises</th><th scope="col">Employeurs / liens</th><th scope="col">Fichiers</th></tr></thead>
        <tbody>${lignesHtml.join("\n")}</tbody>
      </table>
      <p><small>${NOTE_PROJECTION} Pour les essais incomplets, la projection repose sur les fiches déjà lues.</small></p>
    </div>` : "<p>Aucune exécution enregistrée.</p>"}
  </section>`);
}

function cellulesComparaison(ligne: LigneComparaison): string[] {
  if ("diagnostic" in ligne) return [ligne.diagnostic, "—", "—", "—", "—", "—", "—", "—"];
  const { etat, mesures } = ligne;
  const { moyenne, projection } = mesuresTemps(etat.dureeMs, mesures.fichesLues);
  const profils = etat.fiches.flatMap((fiche) => fiche.statut === "lue" ? [fiche.profil] : []);
  const noms = profils.filter((profil) => profil.employeurActuel).length;
  const urls = profils.filter((profil) => profil.urlEmployeurActuel).length;
  return [
    STATUTS[etat.statut], `${mesures.pagesLues} / ${mesures.pagesDemandees}`,
    `${mesures.fichesLues} / ${mesures.fichesSelectionnees}`, duree(etat.dureeMs), moyenne, projection,
    String(Math.max(0, etat.tentatives - 1)), `${noms} / ${urls}`,
  ];
}

export function comparaisonMarkdown(lignes: LigneComparaison[]): string {
  return [
    "# Comparatif des essais v03",
    "",
    "[Version HTML](bilans.html). Les chiffres s’interprètent par exécution.",
    "",
    NOTE_PROJECTION + " Pour les essais incomplets, la projection repose sur les fiches déjà lues.",
    "",
    "| Exécution | Statut | Pages lues / prévues | Fiches lues / retenues | Durée | Temps moyen par profil | Projection pour 1 000 profils | Reprises | Employeurs / liens | Fichiers |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...lignes.map((ligne) => {
      const liens = ligne.fichiers.map((fichier) => `[${LIBELLES_FICHIERS[fichier]}](${ligne.nom}/${fichier})`).join(" · ");
      return "| " + [ligne.nom, ...cellulesComparaison(ligne), liens || "—"].join(" | ") + " |";
    }),
    "",
  ].join("\n");
}
