import { echapper } from "./bilan-commun.ts";
import { pageHtml } from "./page-bilan.ts";
import type { EtatSocietes } from "./contrat-societes.ts";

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

export function bilanSocietesHtml(etat: EtatSocietes): string {
  const aTraiter = etat.societes.filter((societe) => societe.statut === "a_traiter" || societe.aReenrichir).length;
  const indisponibles = etat.societes.filter((societe) => societe.statut === "indisponible").length;
  const disponibles = etat.societes.filter((societe) => societe.statut === "lue" && !societe.aReenrichir).length;
  const limitation = etat.blocage === "rate_limited";
  const alerte = aTraiter || indisponibles || etat.blocage ? `<section role="status" style="background:#fff1df;border:2px solid #c46708;border-radius:12px;padding:1rem 1.25rem;margin:1rem 0;color:#482800">
    <h2 style="color:#713900;margin-top:0">⚠ Collecte sociétés incomplète</h2>
    <p><strong>${disponibles} fiche(s) lue(s) à jour sur ${etat.societes.length} · ${aTraiter} à traiter ou à réenrichir · ${indisponibles} indisponible(s).</strong></p>
    ${limitation ? "<p>LinkedIn a répondu HTTP 429. La collecte est bloquée après les relances automatiques.</p>" : etat.blocage ? "<p>La collecte est bloquée. Consulte l’état de l’exécution avant de reprendre.</p>" : "<p>La collecte ou le réenrichissement reste à terminer.</p>"}
    ${etat.societes.some((societe) => societe.aReenrichir && societe.profil) ? "<p>Les fiches en attente conservent leurs données précédentes, parfois limitées au nom.</p>" : ""}
  </section>` : "";
  const cartes = etat.societes.map((societe) => {
    const profil = societe.profil;
    const champs: Array<[string, string | null | undefined]> = [
      ["Slogan", profil?.slogan], ["Secteur", profil?.secteur], ["Description", profil?.description],
      ["Site web", profil?.site], ["Taille déclarée", profil?.taille], ["Membres associés", profil?.membres],
      ["Siège", profil?.siege], ["Type", profil?.type], ["Fondation", profil?.fondation],
      ["Spécialités", profil?.specialites], ["Abonnés", profil?.abonnes], ["Lieux", profil?.lieux.join(" · ")],
    ];
    const details = champs.map(([nom, valeur]) => `<dt>${nom}</dt><dd>${valeur ? echapper(valeur) : "—"}</dd>`).join("\n");
    const contacts = societe.contacts.map((contact) => `<li>${lienLinkedIn(contact.urlProfil, "in")} · page ${contact.numeroPage}, rang ${contact.rang}</li>`).join("\n");
    return `<section id="${echapper(ancreSociete(societe.cle))}"><h2>${echapper(profil?.nom ?? "Société à traiter")}</h2>
      <p>Statut · ${echapper(societe.statut)}</p><p>URL source · ${lienLinkedIn(societe.urlSource, "company")}</p>
      <p>URL finale · ${lienLinkedIn(societe.urlFinale, "company")}</p><dl>${details}</dl>
      <h3>Contacts associés</h3>${contacts ? `<ul>${contacts}</ul>` : "<p>Aucun contact associé.</p>"}</section>`;
  });
  return pageHtml("Bilan sociétés", '<li><a href="bilan.html">Bilan contacts</a></li>',
    `<header><h1>Bilan sociétés</h1><p>${etat.societes.length} société(s). Le tiret indique une donnée non disponible.</p></header>\n${alerte}\n${cartes.join("\n")}`);
}
