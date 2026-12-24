import { ORIGINE } from "./contrat.ts";

export function urlSocieteCanonique(valeur: string): string | null {
  try {
    // Vérifier le chemin d’origine avant que URL ne résolve d’éventuels segments "." ou "..".
    const chemin = /^https:\/\/[^/?#\\]+\/company\/([^/?#]+)(?:\/(?:home|about))?\/?(?:[?#].*)?$/i.exec(valeur);
    if (!chemin) return null;
    const url = new URL(valeur);
    if (url.origin !== ORIGINE || url.username || url.password) return null;
    const slug = decodeURIComponent(chemin[1]);
    if (!/^[\p{L}\p{N}_.-]+$/u.test(slug) || slug === "." || slug === "..") return null;
    return ORIGINE + "/company/" + encodeURIComponent(slug) + "/";
  } catch {
    return null;
  }
}
