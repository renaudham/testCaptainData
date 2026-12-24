import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { requetePour } from "./contrat.ts";
import type { Etat, NombrePages } from "./contrat.ts";
import { fichierAtomique, lireJsonBorne, texteJson } from "./fichiers-locaux.ts";
import { etatValide } from "./validation-etat.ts";

const ETAT = "etat.json";
// Pour 200 profils, les deux budgets de 12 Kio d’ajout par rubrique représentent
// jusqu’à 4,7 Mio de contenu. Le reste couvre les fiches de base et la mise en forme JSON.
const TAILLE_ETAT_MAX_OCTETS = 8_000_000;
const ETAT_INVALIDE = "État incompatible avec le contrat P01. Le dossier est conservé.";

export class ErreurTailleEtat extends Error {
  constructor() {
    super("État supérieur à 8 000 000 octets. Le dernier point enregistré est conservé.");
  }
}

export async function lireEtat(dossier: string): Promise<Etat | null> {
  const document = await lireJsonBorne(join(dossier, ETAT), TAILLE_ETAT_MAX_OCTETS,
    "Fichier d’état inattendu.", "JSON d’état illisible. Le dossier est conservé.");
  if (!document) return null;
  if (!etatValide(document.valeur)) throw new Error(ETAT_INVALIDE);
  return document.valeur;
}

export function nouvelEtat(nombrePages: NombrePages = 1): Etat {
  const maintenant = new Date().toISOString();
  return {
    schema: 1,
    identifiant: randomUUID(),
    requete: requetePour(nombrePages),
    creeLe: maintenant,
    actualiseLe: maintenant,
    tentatives: 0,
    dureeMs: 0,
    statut: "en_cours",
    recherche: null,
    fiches: [],
    incidents: [],
  };
}

export async function sauverEtat(dossier: string, etat: Etat, verifierVerrou?: () => void): Promise<void> {
  const contenu = texteJson(etat);
  if (Buffer.byteLength(contenu, "utf8") > TAILLE_ETAT_MAX_OCTETS) throw new ErreurTailleEtat();
  if (!etatValide(JSON.parse(contenu))) throw new Error(ETAT_INVALIDE);
  await fichierAtomique(dossier, ETAT, contenu, verifierVerrou);
}
