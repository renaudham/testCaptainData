import { echapper } from "./bilan-commun.ts";
import { pageHtml } from "./page-bilan.ts";
import type { EntreeSociete, EtatSocietes } from "./contrat-societes.ts";

const STATUTS = {
  lue: "Lue à jour",
  a_traiter: "À traiter",
  a_reenrichir: "À réenrichir",
  indisponible: "Indisponible",
};

function statutSociete(societe: EntreeSociete): keyof typeof STATUTS {
  return societe.aReenrichir ? "a_reenrichir" : societe.statut;
}

function nomSociete(societe: EntreeSociete): string {
  return societe.profil?.nom.trim() || societe.urlSource.split("/").filter(Boolean).at(-1) || "Organisation sans nom";
}

export function ancreSociete(cle: string): string {
  return `societe-${encodeURIComponent(cle)}`;
}

function lienLinkedIn(url: string | null, type: "company" | "in"): string {
  if (!url) return "—";
  try {
    const cible = new URL(url);
    if (cible.protocol !== "https:" || cible.hostname !== "www.linkedin.com"
      || !cible.pathname.startsWith(`/${type}/`)) return echapper(url);
    return `<a href="${echapper(cible.href)}">${echapper(url)}</a>`;
  } catch {
    return echapper(url);
  }
}

function ligneSociete(societe: EntreeSociete): string {
  const ancre = ancreSociete(societe.cle);
  const statut = statutSociete(societe);
  const valeurs = [societe.profil?.secteur, societe.profil?.siege, societe.profil?.taille, societe.profil?.slogan];
  return `<tr data-statut="${statut}" data-fiche="${echapper(ancre)}">
      <th scope="row"><a href="#${encodeURIComponent(ancre)}">${echapper(nomSociete(societe))}</a></th>
      <td>${STATUTS[statut]}</td>
      ${valeurs.map((valeur) => `<td><span class="apercu-organisation">${valeur?.trim() ? echapper(valeur) : "—"}</span></td>`).join("")}
      <td>${societe.contacts.length}</td>
    </tr>`;
}

function detailSociete(societe: EntreeSociete): string {
  const profil = societe.profil;
  const champs: Array<[string, string | null | undefined]> = [
    ["Slogan", profil?.slogan], ["Secteur", profil?.secteur], ["Description", profil?.description],
    ["Site web", profil?.site], ["Taille déclarée", profil?.taille], ["Membres associés", profil?.membres],
    ["Siège", profil?.siege], ["Type", profil?.type], ["Fondation", profil?.fondation],
    ["Spécialités", profil?.specialites], ["Abonnés", profil?.abonnes], ["Lieux", profil?.lieux.join(" · ")],
  ];
  const details = champs.filter(([, valeur]) => valeur?.trim())
    .map(([nom, valeur]) => `<dt>${nom}</dt><dd>${echapper(valeur ?? "")}</dd>`).join("\n");
  const aliases = societe.aliases?.filter((url) => url !== societe.urlSource && url !== societe.urlFinale) ?? [];
  const contacts = societe.contacts.map((contact) =>
    `<li>${lienLinkedIn(contact.urlProfil, "in")} · page ${contact.numeroPage}, rang ${contact.rang}</li>`).join("\n");
  return `<details class="fiche-organisation" id="${echapper(ancreSociete(societe.cle))}">
      <summary>${echapper(nomSociete(societe))}</summary>
      <p>Statut · ${STATUTS[statutSociete(societe)]}</p>
      <dl>
        <dt>URL source</dt><dd>${lienLinkedIn(societe.urlSource, "company")}</dd>
        ${societe.urlFinale ? `<dt>URL finale</dt><dd>${lienLinkedIn(societe.urlFinale, "company")}</dd>` : ""}
        ${aliases.length ? `<dt>Autres URL relevées</dt><dd><ul>${aliases.map((url) => `<li>${lienLinkedIn(url, "company")}</li>`).join("")}</ul></dd>` : ""}
        ${details}
      </dl>
      <h3>Contacts associés</h3>${contacts ? `<ul>${contacts}</ul>` : "<p>Aucun contact associé.</p>"}
      <p class="fichiers"><a href="#organisations">Retour au tableau</a> <a href="bilan.html#profils-collectes">Retour au bilan contacts</a></p>
    </details>`;
}

const INTERACTIONS = `<script>
  (() => {
    const table = document.querySelector('.organisations');
    const texte = document.getElementById('filtre-organisations');
    const statut = document.getElementById('filtre-statut-organisation');
    const tri = document.getElementById('tri-organisations');
    const compteur = document.getElementById('nombre-organisations');
    const aucune = document.getElementById('aucun-resultat-organisation');
    const corps = table.tBodies[0];
    const details = document.getElementById('details-organisations');
    const fiches = new Map(Array.from(details.querySelectorAll('details'), fiche => [fiche.id, fiche]));
    const normaliser = valeur => valeur.normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').toLocaleLowerCase('fr');
    const lignes = Array.from(corps.rows, (ligne, index) => {
      const fiche = fiches.get(ligne.dataset.fiche);
      const valeurs = Array.from(ligne.cells, cellule => cellule.textContent.trim());
      const champs = Array.from(fiche.querySelectorAll('dd, li'), champ => champ.textContent);
      return { ligne, index, valeurs, recherche: normaliser([...valeurs, ...champs].join(' ')) };
    });
    const appliquerFiltre = () => {
      const mots = normaliser(texte.value.trim()).split(/\\s+/).filter(Boolean);
      let visibles = 0;
      for (const { ligne, recherche } of lignes) {
        ligne.hidden = !mots.every(mot => recherche.includes(mot)) || Boolean(statut.value && ligne.dataset.statut !== statut.value);
        if (!ligne.hidden) visibles++;
      }
      const pluriel = visibles === 1 ? '' : 's';
      compteur.textContent = visibles + ' organisation' + pluriel + ' affichée' + pluriel + ' sur ' + lignes.length;
      aucune.hidden = visibles !== 0;
    };
    texte.addEventListener('input', appliquerFiltre);
    statut.addEventListener('change', appliquerFiltre);
    const entetes = Array.from(table.tHead.rows[0].cells);
    const comparateur = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
    entetes.forEach((entete, index) => {
      const nom = entete.textContent;
      const bouton = document.createElement('button');
      bouton.type = 'button';
      bouton.textContent = nom;
      bouton.setAttribute('aria-label', 'Trier par ' + nom);
      entete.replaceChildren(bouton);
      bouton.addEventListener('click', () => {
        const croissant = entete.getAttribute('aria-sort') !== 'ascending';
        entetes.forEach(cellule => cellule.removeAttribute('aria-sort'));
        entete.setAttribute('aria-sort', croissant ? 'ascending' : 'descending');
        tri.textContent = 'Tri par ' + nom + ', ordre ' + (croissant ? 'croissant' : 'décroissant') + '.';
        lignes.sort((a, b) => {
          const gauche = a.valeurs[index];
          const droite = b.valeurs[index];
          if (gauche === '—' || droite === '—') {
            return (gauche === '—') - (droite === '—') || a.index - b.index;
          }
          return (croissant ? 1 : -1) * comparateur.compare(gauche, droite) || a.index - b.index;
        });
        for (const { ligne } of lignes) corps.appendChild(ligne);
      });
    });
    const afficherFiche = () => {
      let ancre = '';
      try { ancre = decodeURIComponent(location.hash.slice(1)); } catch { /* Fragment invalide. */ }
      const selection = fiches.get(ancre);
      details.hidden = !selection;
      for (const fiche of fiches.values()) fiche.hidden = fiche !== selection;
      if (selection) {
        selection.open = true;
        selection.querySelector('summary').focus({ preventScroll: true });
        selection.scrollIntoView({ block: 'start' });
      }
    };
    table.addEventListener('click', evenement => {
      const lien = evenement.target.closest('a');
      if (lien && lien.hash === location.hash) afficherFiche();
    });
    window.addEventListener('hashchange', afficherFiche);
    document.getElementById('outils-organisations').hidden = false;
    appliquerFiltre();
    afficherFiche();
  })();
</script>`;

export function bilanSocietesHtml(etat: EtatSocietes): string {
  const aTraiter = etat.societes.filter((societe) => societe.statut === "a_traiter" || societe.aReenrichir).length;
  const indisponibles = etat.societes.filter((societe) => societe.statut === "indisponible").length;
  const disponibles = etat.societes.filter((societe) => societe.statut === "lue" && !societe.aReenrichir).length;
  const limitation = etat.blocage === "rate_limited";
  const alerte = aTraiter || indisponibles || etat.blocage ? `<section role="status" class="alerte-organisations">
    <h2>Collecte des organisations incomplète</h2>
    <p><strong>${disponibles} fiche(s) lue(s) à jour sur ${etat.societes.length} · ${aTraiter} à traiter ou à réenrichir · ${indisponibles} indisponible(s).</strong></p>
    ${limitation ? "<p>LinkedIn a répondu HTTP 429. La collecte est bloquée après les relances automatiques.</p>" : etat.blocage ? "<p>La collecte est bloquée. Consulte l’état de l’exécution avant de reprendre.</p>" : "<p>La collecte ou le réenrichissement reste à terminer.</p>"}
    ${etat.societes.some((societe) => societe.aReenrichir && societe.profil) ? "<p>Les fiches en attente conservent leurs données précédentes, parfois limitées au nom.</p>" : ""}
  </section>` : "";
  const navigation = '<li><a href="../bilans.html">Comparatif des essais</a></li><li><a href="bilan.html">Bilan contacts</a></li>';
  const grille = etat.societes.length ? `<section id="organisations">
    <h2>Organisations collectées</h2>
    <p>Le nom ouvre la fiche détaillée. Le tiret indique une donnée manquante.</p>
    <div class="outils-profils" id="outils-organisations" hidden>
      <label>Rechercher <input type="search" id="filtre-organisations" placeholder="Nom, secteur, siège…"></label>
      <label>Statut <select id="filtre-statut-organisation"><option value="">Tous les statuts</option>
        ${Object.entries(STATUTS).map(([code, libelle]) => `<option value="${code}">${libelle}</option>`).join("")}
      </select></label>
      <span id="nombre-organisations" aria-live="polite"></span>
      <details class="aide-profils"><summary aria-label="Aide sur le tableau">i</summary><div>
        Clique sur un en-tête pour trier. Clique à nouveau pour inverser le tri. Fais défiler le tableau horizontalement pour voir les autres colonnes.
      </div></details>
      <span id="tri-organisations" class="visuellement-masque" aria-live="polite"></span>
    </div>
    <p id="aucun-resultat-organisation" hidden>Aucune organisation ne correspond aux filtres.</p>
    <div class="defilement defilement-profils defilement-organisations" tabindex="0" role="region" aria-label="Tableau des organisations">
      <table class="organisations" aria-label="Organisations collectées">
        <thead><tr><th scope="col">Nom</th><th scope="col">Statut</th><th scope="col">Secteur</th><th scope="col">Siège</th>
          <th scope="col">Taille déclarée</th><th scope="col">Slogan</th><th scope="col">Contacts</th></tr></thead>
        <tbody>${etat.societes.map(ligneSociete).join("\n")}</tbody>
      </table>
    </div>
  </section>
  <section id="details-organisations">
    <h2>Fiche détaillée</h2>
    ${etat.societes.map(detailSociete).join("\n")}
  </section>
  ${INTERACTIONS}` : "<section><p>Aucune organisation enregistrée pour cet essai.</p></section>";
  return pageHtml("Bilan organisations", navigation, `<header><h1>Bilan organisations</h1>
    <dl class="chiffres">
      <div><dt>Organisations</dt><dd>${etat.societes.length}</dd></div>
      <div><dt>Fiches lues à jour</dt><dd>${disponibles}</dd></div>
      <div><dt>À traiter ou à réenrichir</dt><dd>${aTraiter}</dd></div>
      <div><dt>Indisponibles</dt><dd>${indisponibles}</dd></div>
    </dl>
  </header>
  ${alerte}
  ${grille}`);
}
