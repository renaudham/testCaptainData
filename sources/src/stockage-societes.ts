import { dirname } from "node:path";
import { bilanSocietesHtml } from "./bilan-societes.ts";
import type { EtatSocietes } from "./contrat-societes.ts";
import { actualiserDernierRun } from "./dernier-run.ts";
import { ecrireEtatSocietes } from "./etat-societes-local.ts";
import { fichierAtomique } from "./fichiers-locaux.ts";

export { lireEtatSocietes } from "./etat-societes-local.ts";

export async function sauverEtatSocietes(dossier: string, etat: EtatSocietes, verifierVerrou?: () => void): Promise<void> {
  await ecrireEtatSocietes(dossier, etat, verifierVerrou);
  await fichierAtomique(dossier, "bilan-societes.html", bilanSocietesHtml(etat), verifierVerrou);
  await actualiserDernierRun(dirname(dossier)).catch(() => console.error("Mise à jour du dernier run indisponible."));
}
