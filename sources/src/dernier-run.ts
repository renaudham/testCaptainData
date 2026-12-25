import { join } from "node:path";
import verrou from "proper-lockfile";
import { lireEtat } from "./etat-contacts-local.ts";
import { lireEtatSocietes } from "./etat-societes-local.ts";
import { dossiersEssais, fichierAtomique, fichierOrdinaire } from "./fichiers-locaux.ts";

const FICHIER = "dernier-run.js";

export async function actualiserDernierRun(racine: string): Promise<void> {
  const cible = join(racine, FICHIER);
  const liberer = await verrou.lock(cible, { realpath: false, stale: 10_000, retries: { retries: 10, minTimeout: 100 } });
  try {
    const nom = (await dossiersEssais(racine)).at(-1);
    if (!nom) {
      if (!(await fichierOrdinaire(cible))) await fichierAtomique(racine, FICHIER, "// Aucun bilan local disponible.\n");
      return;
    }
    const dossier = join(racine, nom);
    const etat = await lireEtat(dossier);
    if (!etat) return;
    const societes = await lireEtatSocietes(dossier);
    const bilanContacts = await fichierOrdinaire(join(dossier, "bilan.html"));
    const bilanSocietes = await fichierOrdinaire(join(dossier, "bilan-societes.html"));
    // L’état sociétés est facultatif tant qu’aucun bilan sociétés n’a été publié.
    if (!societes && bilanSocietes) return;
    const infos = {
      nom,
      statut: etat.statut,
      lues: etat.fiches.filter((fiche) => fiche.statut === "lue").length,
      total: etat.fiches.length,
      societes: societes?.societes.length ?? null,
      societesRestantes: societes?.societes.filter((s) => s.aReenrichir || s.statut === "a_traiter").length ?? null,
      blocage: societes?.blocage ?? null,
      bilanContacts,
      bilanSocietes,
    };
    const script = `(() => { const d = ${JSON.stringify(infos)}; for (const e of document.querySelectorAll('[data-dernier-run]')) { e.textContent = ''; const p = document.createElement('p'); p.textContent = d.nom + ' · ' + d.statut + ' · ' + d.lues + ' profils lus sur ' + d.total + (d.societes === null ? '' : ' · ' + d.societes + ' sociétés enregistrées, ' + d.societesRestantes + ' à traiter' + (d.blocage ? ' · collecte sociétés bloquée' : '')); e.append(p); if (d.bilanContacts) { const a = document.createElement('a'); a.href = 'runs/' + d.nom + '/bilan.html'; a.textContent = 'Ouvrir le bilan contacts'; e.append(a); } if (d.bilanSocietes) { const s = document.createElement('a'); s.href = 'runs/' + d.nom + '/bilan-societes.html'; s.textContent = ' · Ouvrir le bilan organisations'; e.append(s); } } })();\n`;
    await fichierAtomique(racine, FICHIER, script);
  } finally {
    await liberer();
  }
}
