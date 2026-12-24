import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { lstat, open, readdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";

export function fichierAbsent(erreur: unknown): boolean {
  return erreur instanceof Error && "code" in erreur && erreur.code === "ENOENT";
}

export async function fichierOrdinaire(chemin: string): Promise<boolean> {
  try {
    return (await lstat(chemin)).isFile();
  } catch (erreur) {
    if (fichierAbsent(erreur)) return false;
    throw erreur;
  }
}

export async function lireJsonBorne(
  chemin: string,
  maximum: number,
  fichierInvalide: string,
  jsonInvalide: string,
): Promise<{ valeur: unknown } | null> {
  try {
    const infos = await lstat(chemin);
    if (!infos.isFile() || infos.size > maximum) throw new Error(fichierInvalide);
    const fichier = await open(chemin, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const ouvert = await fichier.stat();
      if (!ouvert.isFile() || ouvert.size > maximum) throw new Error(fichierInvalide);
      if (ouvert.dev !== infos.dev || ouvert.ino !== infos.ino) {
        const courant = await lstat(chemin);
        if (!courant.isFile() || ouvert.dev !== courant.dev || ouvert.ino !== courant.ino) throw new Error(fichierInvalide);
      }

      // Un octet supplémentaire révèle une croissance après le contrôle de taille.
      const octets = Buffer.allocUnsafe(ouvert.size + 1);
      let longueur = 0;
      while (longueur < octets.length) {
        const { bytesRead } = await fichier.read(octets, longueur, octets.length - longueur, longueur);
        if (bytesRead === 0) break;
        longueur += bytesRead;
      }
      if (longueur > ouvert.size) throw new Error(fichierInvalide);
      try {
        const texte = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(octets.subarray(0, longueur));
        return { valeur: JSON.parse(texte) };
      } catch {
        throw new Error(jsonInvalide);
      }
    } finally {
      await fichier.close();
    }
  } catch (erreur) {
    if (fichierAbsent(erreur)) return null;
    throw erreur;
  }
}

export function texteJson(valeur: unknown): string {
  return JSON.stringify(valeur, null, 2) + "\n";
}

export async function fichierAtomique(dossier: string, nom: string, contenu: string, verifierVerrou?: () => void): Promise<void> {
  const cible = join(dossier, nom);
  const temporaire = join(dossier, "." + nom + "-" + randomUUID() + ".tmp");
  const fichier = await open(temporaire, "wx", 0o600);
  try {
    try {
      await fichier.writeFile(contenu, "utf8");
      await fichier.sync();
    } finally {
      await fichier.close();
    }
    for (let tentative = 0; ; tentative++) {
      verifierVerrou?.();
      try {
        await rename(temporaire, cible);
        return;
      } catch (erreur) {
        const code = (erreur as NodeJS.ErrnoException | undefined)?.code;
        // Windows peut retenir brièvement le fichier pendant une lecture concurrente.
        if (process.platform !== "win32" || tentative >= 4
          || !["EACCES", "EBUSY", "EPERM"].includes(code ?? "")) throw erreur;
        await pause(40 * 2 ** tentative);
      }
    }
  } finally {
    await rm(temporaire, { force: true });
  }
}

export async function dossiersEssais(racine: string): Promise<string[]> {
  return (await readdir(racine, { withFileTypes: true }))
    .filter((entree) => entree.isDirectory() && /^run-\d{2,}$/.test(entree.name))
    .map((entree) => entree.name)
    .sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
}
