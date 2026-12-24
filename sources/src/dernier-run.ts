/* WARNING — LECTURE BRUTE DES ÉTATS DU DERNIER RUN
 * CE RÉSUMÉ LIT LES JSON HORS DES LECTEURS VALIDÉS CONTACTS ET SOCIÉTÉS.
 * IL PEUT INTERPRÉTER UN ÉTAT QUE CES LECTEURS REJETTERAIENT.
 */

import { randomUUID } from "node:crypto";
import { access, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import verrou from "proper-lockfile";

export async function actualiserDernierRun(racine: string): Promise<void> {
  const cible = join(racine, "dernier-run.js");
  await writeFile(cible, "", { flag: "a" });
  const liberer = await verrou.lock(cible, { realpath: false, stale: 10_000, retries: { retries: 10, minTimeout: 100 } });
  try {
    const noms = (await readdir(racine, { withFileTypes: true }))
      .filter((entree) => entree.isDirectory() && /^run-\d{2,}$/.test(entree.name))
      .map((entree) => entree.name).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
    const nom = noms.at(-1);
    if (!nom) return;
    const dossier = join(racine, nom);
    /* WARNING — LECTURE DIRECTE DES DEUX FICHIERS D’ÉTAT
     * LES LIMITES DE TAILLE ET LA VALIDATION DE STRUCTURE NE SONT PAS APPLIQUÉES.
     * UNE ERREUR DE LECTURE OU DE PARSAGE SOCIÉTÉS EST TRAITÉE COMME UNE ABSENCE.
     */
    const etat = JSON.parse(await readFile(join(dossier, "etat.json"), "utf8"));
    const societes = await readFile(join(dossier, "etat-societes.json"), "utf8").then(JSON.parse).catch(() => null);
    const infos = { nom, statut: etat.statut, lues: etat.fiches.filter((fiche: { statut: string }) => fiche.statut === "lue").length,
      total: etat.fiches.length, societes: societes ? societes.societes.length : null,
      societesRestantes: societes ? societes.societes.filter((s: { aReenrichir?: boolean; statut: string }) => s.aReenrichir || s.statut === "a_traiter").length : null,
      blocage: societes?.blocage ?? null,
      bilanContacts: await access(join(dossier, "bilan.html")).then(() => true).catch(() => false),
      bilanSocietes: await access(join(dossier, "bilan-societes.html")).then(() => true).catch(() => false) };
    const script = `(() => { const d = ${JSON.stringify(infos)}; for (const e of document.querySelectorAll('[data-dernier-run]')) { e.textContent = ''; const p = document.createElement('p'); p.textContent = d.nom + ' · ' + d.statut + ' · ' + d.lues + ' profils lus sur ' + d.total + (d.societes === null ? '' : ' · ' + d.societes + ' sociétés enregistrées, ' + d.societesRestantes + ' à traiter' + (d.blocage ? ' · collecte sociétés bloquée' : '')); e.append(p); if (d.bilanContacts) { const a = document.createElement('a'); a.href = 'runs/' + d.nom + '/bilan.html'; a.textContent = 'Ouvrir le bilan contacts'; e.append(a); } if (d.bilanSocietes) { const s = document.createElement('a'); s.href = 'runs/' + d.nom + '/bilan-societes.html'; s.textContent = ' · Ouvrir le bilan sociétés'; e.append(s); } } })();\n`;
    const temporaire = join(racine, `.dernier-run-${randomUUID()}.tmp`);
    try { await writeFile(temporaire, script, "utf8"); await rename(temporaire, join(racine, "dernier-run.js")); }
    finally { await rm(temporaire, { force: true }); }
  } finally { await liberer(); }
}
