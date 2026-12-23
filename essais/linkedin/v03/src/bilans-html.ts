import { ORIGINE, pagesDemandees, pagesLues, urlProfilCanonique } from "./contrat.ts";
import type { Etat, ExperienceProfil, MesureSousPageProfil, Profil } from "./contrat.ts";
import type { compteur } from "./stockage.ts";

export const FICHIERS_BILAN = ["bilan.html", "bilan.md", "resultats.json", "etat.json"] as const;
export type FichierBilan = typeof FICHIERS_BILAN[number];
type Mesures = ReturnType<typeof compteur>;

export type LigneComparaison =
  | { nom: string; fichiers: FichierBilan[]; etat: Etat; mesures: Mesures }
  | { nom: string; fichiers: FichierBilan[]; diagnostic: "État absent" | "État illisible" };

const STATUTS: Record<Etat["statut"], string> = {
  en_cours: "En cours",
  termine: "Terminé",
  partiel: "Partiel",
  bloque: "Bloqué",
  echec: "Échec",
};

const LIBELLES_FICHIERS: Record<FichierBilan, string> = {
  "bilan.html": "Bilan HTML",
  "bilan.md": "Markdown",
  "resultats.json": "Résultats JSON archivés",
  "etat.json": "État JSON",
};

const CHAMPS: [keyof Profil, string][] = [
  ["nom", "Nom"], ["intitule", "Intitulé professionnel"], ["localisation", "Localisation"],
  ["posteActuel", "Poste actuel"], ["employeurActuel", "Employeur actuel"],
  ["urlEmployeurActuel", "Lien LinkedIn de l’employeur"], ["formation", "Formation"],
  ["aPropos", "Extrait Infos"], ["degreRelation", "Degré de relation"],
];
const CHAMPS_DETAIL: [keyof Profil, string][] = [
  ["ville", "Ville"], ["region", "Région"], ["pays", "Pays"], ["zoneLocalisation", "Zone du profil"],
  ["experiences", "Expériences"], ["formations", "Formations détaillées"], ["competences", "Compétences visibles"],
];
const DEGRES = { 1: "1er", 2: "2e", 3: "3e+" };
const STATUTS_SOUS_PAGE: Record<MesureSousPageProfil["statut"], string> = {
  absente: "Lien absent",
  non_tentee: "Non ouverte",
  lue: "Lue",
  partielle: "Partielle",
  echec: "Échec",
};

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const decimalTempsMoyen = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const millisecondes = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const pourcentage = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });
const dateUTC = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short", timeStyle: "medium", timeZone: "UTC",
});
const NOTE_PROJECTION = "La moyenne inclut la recherche et les reprises mesurées. La projection suppose des fiches accessibles et un rythme constant.";

function horodatage(valeur: string): string {
  const date = new Date(valeur);
  return Number.isNaN(date.getTime()) ? "—" : dateUTC.format(date) + " UTC";
}

function echapper(valeur: string): string {
  return valeur.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function texteOuTiret(valeur?: string | null): string {
  return valeur?.trim() ? echapper(valeur) : "—";
}

function listeDetails(lignes: (string | null | undefined)[][]): string {
  const libelles = lignes.map((ligne) => ligne.filter(Boolean).join(" · ")).filter(Boolean);
  return libelles.length ? `<ul>${libelles.map((libelle) => `<li>${echapper(libelle)}</li>`).join("")}</ul>` : "—";
}

function listeExperiences(experiences: ExperienceProfil[]): string {
  if (!experiences.length) return "—";
  return `<ul>${experiences.map(({ poste, employeur, periode, lieuTravail, typeContrat, description }) => {
    const libelle = echapper([poste, employeur, periode, typeContrat].filter(Boolean).join(" · "));
    const lieu = lieuTravail ? `<br><small>Lieu de travail</small> ${echapper(lieuTravail)}` : "";
    const details = description ? `<details><summary>Voir la description</summary><p>${echapper(description)}</p></details>` : "";
    return `<li>${libelle}${lieu}${details}</li>`;
  }).join("")}</ul>`;
}

function lienOuTexte(libelle: string | null, url: string | null): string {
  const texte = texteOuTiret(libelle);
  return url ? `<a href="${echapper(url)}">${texte}</a>` : texte;
}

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

function duree(ms: number): string {
  return decimal.format(ms / 1000) + " s";
}

function dureeLisible(ms: number): string {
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

function mesuresTemps(dureeMs: number, fichesLues: number) {
  if (!Number.isFinite(dureeMs) || dureeMs <= 0 || fichesLues <= 0) {
    return { moyenne: "—", projection: "—" };
  }
  const msParProfil = dureeMs / fichesLues;
  return {
    moyenne: decimalTempsMoyen.format(msParProfil / 1000) + " s",
    projection: dureeLisible(msParProfil * 1000),
  };
}

function pageHtml(titre: string, navigation: string, contenu: string): string {
  const profondeur = navigation.includes("../../../../index.html") || navigation.includes("../bilans.html") ? "../" : "";
  const racine = profondeur ? "../../../../index.html" : "../../../index.html";
  const historique = profondeur + "bilans.html";
  const comparaison = profondeur + "comparaison-run-12.html";
  const sousPages = profondeur + "comparaison-sous-pages/bilan.html";
  const estHistorique = titre === "Comparatif des essais v03";
  const estComparaison = titre === "Comparaison de couverture et de durée · v03";
  const estSousPages = titre === "Comparaison des sous-pages de profils · v03";
  const lienMenu = (url: string, texte: string, actif: boolean) =>
    `<li><a href="${url}"${actif ? ' aria-current="page"' : ""}>${texte}</a></li>`;
  const menu = lienMenu(racine, "Dossier principal", false)
    + lienMenu(historique, "Historique des essais", estHistorique)
    + lienMenu(comparaison, "Comparaison des runs 12 et 13", estComparaison)
    + lienMenu(sousPages, "Sous-pages de profils", estSousPages)
    + (!estHistorique && !estComparaison && !estSousPages ? `<li><span aria-current="page">${titre}</span></li>` : "");
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Captain Data · ${titre}</title>
  <style>
    :root{color-scheme:light;--papier:#f5f7fb;--encre:#17243b;--marine:#18395d;--trait:#e2e8f0}
    *{box-sizing:border-box}
    body{margin:0;background:var(--papier);color:var(--encre);font:16px/1.6 system-ui,sans-serif}
    main{width:min(1120px,calc(100% - 32px));margin:28px auto 60px}
    a{color:#155da8;text-underline-offset:3px}
    nav ul{display:flex;flex-wrap:wrap;gap:8px 18px;list-style:none;padding:0}
    .menu-pages a[aria-current="page"],.menu-pages span[aria-current="page"]{background:var(--marine);color:white;padding:5px 10px;border-radius:6px;text-decoration:none}
    .ariane ol{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0}
    .ariane li+li::before{content:"›";margin-right:8px;color:#465a76}
    header,section{background:white;border:1px solid var(--trait);border-radius:16px;padding:clamp(16px,3vw,26px);margin-top:16px}
    h1,h2{color:var(--marine);margin:0 0 8px;line-height:1.2}
    p{margin:8px 0}
    .defilement{overflow:auto}
    table{width:100%;border-collapse:collapse;font-size:.94rem}
    th,td{padding:10px 12px;border-bottom:1px solid var(--trait);text-align:left;vertical-align:top}
    thead th{background:var(--marine);color:white}
    tbody tr:nth-child(odd){background:#f4f8fc}
    .comparaison{min-width:960px}
    .enrichissement{min-width:760px}
    .profils{min-width:1040px;overflow-wrap:anywhere}
    .profils th[scope="row"]{min-width:120px}
    .profils .infos{min-width:180px;white-space:pre-line}
    .profils .details-profil{min-width:160px}
    .profils .details-profil ul{margin:0;padding-inline-start:1.15em}
    .chiffres{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:12px 0 2px}
    .chiffres div{background:#eaf3ff;padding:10px 12px;border-radius:10px}
    .chiffres dd{margin:0;font-weight:700;color:var(--marine)}
    .rythme{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
    .rythme div{border:1px solid #b7d2ef}
    .rythme dd{font-size:1.55rem;line-height:1.3}
    .fichiers{display:flex;flex-wrap:wrap;gap:0 10px}
    small{color:#465a76}
    code{overflow-wrap:anywhere}
    @media print{body{background:white}main{width:100%;margin:0}.comparaison,.enrichissement,.profils,.profils th[scope="row"],.profils .infos,.profils .details-profil{min-width:0}}
  </style>
</head>
<body>
<main>
  <nav class="ariane" aria-label="Fil d’Ariane"><ol><li><a href="${racine}">Dossier</a></li>${estHistorique ? "" : `<li><a href="${historique}">Historique des essais</a></li>`}<li aria-current="page">${titre}</li></ol></nav>
  <nav class="menu-pages" aria-label="Pages du dossier"><ul>${menu}</ul></nav>
  <nav aria-label="Dans cette page et fichiers"><ul>${navigation}</ul></nav>
${contenu}
</main>
</body>
</html>
`;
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
  return `<td><strong>${statut}</strong>${annonce}${motif}<br>${bilanMesure(mesure)}</td>`;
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
  return pageHtml(titre, '<li><a href="../../../../index.html#bilan">Dossier du test technique</a></li>', `  <header>
    <h1>${titre}</h1>
    <p>Échantillon fixe de profils · fiche seule, puis Expériences, puis Compétences.</p>
    ${note ? `<p>${echapper(note)}</p>` : ""}
  </header>
  ${tableauSousPages(profils)}`);
}

export function bilanHtml(nom: string, etat: Etat, mesures: Mesures, fichiers: FichierBilan[]): string {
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
  const bilanEnrichissement = fichesLues.length ? `<section>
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
  const incidents = etat.incidents.map(({ date, code, etape, rang, numeroPage, statutHttp, typeRequete, tentativeFiche }) =>
    `<tr><td>${horodatage(date)}</td><td>${etape}</td><td>${numeroPage ?? "—"}</td><td>${rang ?? "—"}</td><td><code>${code}</code></td><td>${statutHttp ? "HTTP " + statutHttp + " · " + typeRequete : "—"}</td><td>${tentativeFiche ?? "—"}</td></tr>`);
  const profils = fichesLues.map(({ cible, profil }) => {
    const urlProfil = urlProfilCanonique(cible.urlProfil) === cible.urlProfil ? cible.urlProfil : null;
    const urlSociete = urlSocieteValide(profil.urlEmployeurActuel);
    const employeur = profil.employeurActuel || (urlSociete ? "Fiche société" : null);
    const degre = profil.degreRelation ? DEGRES[profil.degreRelation] : "—";
    const lieu = [profil.ville, profil.region, profil.pays].filter(Boolean).join(" · ");
    const zone = profil.zoneLocalisation ? `<small>Zone du profil</small> ${echapper(profil.zoneLocalisation)}` : "";
    const geographie = [echapper(lieu), zone].filter(Boolean).join("<br>") || "—";
    const detail = champsDetail.length ? `
        <td>${geographie}</td>
        <td class="details-profil">${listeExperiences(profil.experiences ?? [])}</td>
        <td class="details-profil">${listeDetails((profil.formations ?? []).map(({ etablissement, diplomeDomaine, periode }) => [etablissement, diplomeDomaine, periode]))}</td>
        <td class="details-profil">${listeDetails((profil.competences ?? []).map((competence) => [competence]))}</td>` : "";
    return `<tr>
        <th scope="row">${lienOuTexte(profil.nom, urlProfil)}</th><td>${cible.numeroPage ?? 1}</td><td>${cible.rang}</td>
        <td>${texteOuTiret(profil.intitule)}</td><td>${texteOuTiret(profil.posteActuel)}</td><td>${lienOuTexte(employeur, urlSociete)}</td>
        <td>${texteOuTiret(profil.localisation)}</td><td>${texteOuTiret(profil.formation)}</td><td>${degre}</td>
        <td class="infos">${texteOuTiret(profil.aPropos)}</td>${detail}
      </tr>`;
  });
  const navigation = '<li><a href="../bilans.html">Comparatif des essais</a></li>'
    + (mesuresSousPages ? '<li><a href="#bilan-sous-pages">Gain des sous-pages</a></li>' : "")
    + '<li><a href="#profils-collectes">Profils collectés</a></li>'
    + fichiers.filter((fichier) => fichier !== "bilan.html").map((fichier) => `<li>${lienFichier(fichier)}</li>`).join("");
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
  <section>
    <h2>Provenance par page</h2>
    <p>${mesures.liensDistincts ?? "—"} liens distincts, ${mesures.doublonsCartes ?? "—"} doublons de cartes et ${mesures.doublonsEntrePages ?? "—"} doublons entre pages. La fiche conserve la première page et le premier rang retenus dans le JSON de résultats lorsqu’il est disponible.</p>
    ${pages.length ? `<div class="defilement"><table aria-label="Résultats par page">
      <thead><tr><th scope="col">Page</th><th scope="col">Liens de la page</th><th scope="col">Fiches retenues</th><th scope="col">Lues</th><th scope="col">Indisponibles</th><th scope="col">À traiter</th></tr></thead>
      <tbody>${pages.join("\n")}</tbody></table></div>` : "<p>Aucune page enregistrée.</p>"}
  </section>
  <section>
    <h2>Champs renseignés</h2>
    <p>Les taux sont calculés sur les ${fichesLues.length} fiches lues.</p>
    <table aria-label="Couverture des champs">
      <thead><tr><th scope="col">Champ</th><th scope="col">Fiches renseignées</th><th scope="col">Taux</th></tr></thead>
      <tbody>${couverture.join("\n")}</tbody>
    </table>
  </section>
  <section>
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
    <div class="defilement" tabindex="0" role="region" aria-label="Tableau des profils collectés">
      <table class="profils" aria-label="Détail des profils collectés">
        <thead><tr><th scope="col">Nom</th><th scope="col">Page</th><th scope="col">Rang</th><th scope="col">Intitulé professionnel</th><th scope="col">Poste actuel</th><th scope="col">Employeur actuel</th><th scope="col">Localisation</th><th scope="col">Formation</th><th scope="col">Degré</th><th scope="col">Infos</th>${champsDetail.length ? '<th scope="col">Ville, région, pays</th><th scope="col">Expériences</th><th scope="col">Formations détaillées</th><th scope="col">Compétences visibles</th>' : ""}</tr></thead>
        <tbody>${profils.join("\n")}</tbody>
      </table>
    </div>` : "<p>Aucune fiche lue pour cet essai.</p>"}
  </section>`);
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
  return pageHtml("Comparatif des essais v03", '<li><a href="../../../index.html#bilan">Dossier du test technique</a></li><li><a href="bilans.md">Comparatif Markdown</a></li>', `  <header>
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
