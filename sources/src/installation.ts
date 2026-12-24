import { access, lstat } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";

export const VERSION = fileURLToPath(new URL("../", import.meta.url));
export const RUNS = fileURLToPath(new URL("../../runs/", import.meta.url));
export const PROFIL = join(VERSION, ".browser-profile");

export async function navigateurChoisi(chemin?: string): Promise<string> {
  const executable = chemin ?? process.env.P01_NAVIGATEUR;
  if (!executable || !isAbsolute(executable) || !/^(?:chrome|msedge)(?:\.exe)?$/i.test(basename(executable))) {
    throw new Error("Indique le chemin absolu de Chrome ou Microsoft Edge.");
  }
  await access(executable).catch(() => { throw new Error("Le navigateur indiqué est inaccessible."); });
  if (!(await lstat(executable)).isFile()) throw new Error("Le navigateur indiqué doit être un fichier.");
  return executable;
}
