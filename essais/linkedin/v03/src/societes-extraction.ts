export type ProfilSociete = {
  nom: string;
  slogan: string | null;
  secteur: string | null;
  description: string | null;
  site: string | null;
  taille: string | null;
  membres: string | null;
  siege: string | null;
  type: string | null;
  fondation: string | null;
  specialites: string | null;
  abonnes: string | null;
  lieux: string[];
};

// Puppeteer sérialise cette fonction : elle ne doit pas dépendre du contexte Node.
export function lireRenduSociete(): ProfilSociete | null {
  const principal = document.querySelector("main") ?? document.querySelector('[role="main"]');
  const titre = document.title.split("|")[0].split(":")[0].trim().toLocaleLowerCase();
  const correspondances = [...(principal?.querySelectorAll("h2") ?? [])]
    .map((element) => element.textContent?.trim() ?? "")
    .filter((texte) => texte && texte.toLocaleLowerCase() === titre);
  const nom = principal?.querySelector("h1")?.textContent?.trim()
    || (correspondances.length === 1 ? correspondances[0] : null);
  if (!principal || !nom) return null;
  const champs = new Map<string, string>();
  for (const label of principal.querySelectorAll("dt")) {
    const valeur = label.nextElementSibling;
    if (valeur?.tagName !== "DD") continue;
    const cle = (label.textContent ?? "").replace(/\s+/gu, " ").trim().toLowerCase();
    const texte = (valeur.textContent ?? "").replace(/\s+/gu, " ").trim();
    if (cle && texte) champs.set(cle, texte);
  }
  const libelles = new Set(["site web", "site internet", "website", "secteur", "secteur d’activité", "industry",
    "taille de l’entreprise", "taille de l'entreprise", "company size", "siège social", "siège", "headquarters",
    "type", "type d’entreprise", "type d'entreprise", "company type", "fondée en", "fondé", "année de fondation",
    "founded", "domaines", "spécialités", "specialties"]);
  for (const label of principal.querySelectorAll("p")) {
    const cle = (label.textContent ?? "").replace(/\s+/gu, " ").trim().toLowerCase();
    if (!libelles.has(cle)) continue;
    const valeur = label.parentElement?.nextElementSibling?.textContent?.replace(/\s+/gu, " ").trim();
    if (valeur && !champs.has(cle)) champs.set(cle, valeur);
  }
  const trouver = (...noms: string[]) => noms.map((n) => champs.get(n)).find(Boolean) ?? null;
  const sections = [...principal.querySelectorAll("section")];
  const apropos = sections.find((section) => [...section.querySelectorAll("h2")]
    .some((titre) => /^(?:présentation|à propos|overview|about)$/iu.test((titre.textContent ?? "").trim())));
  const vue = [...principal.querySelectorAll("h2")].find((h) => /^(?:vue d’ensemble|vue d'ensemble|overview)$/iu.test((h.textContent ?? "").trim()));
  const description = apropos?.querySelector("p")?.textContent?.trim()
    || vue?.parentElement?.nextElementSibling?.querySelector("p")?.textContent?.trim() || null;
  return {
    nom,
    slogan: null,
    secteur: trouver("secteur", "secteur d’activité", "industry"),
    description,
    site: trouver("site web", "site internet", "website"),
    taille: trouver("taille de l’entreprise", "taille de l'entreprise", "company size"),
    membres: null,
    siege: trouver("siège social", "siège", "headquarters"),
    type: trouver("type", "type d’entreprise", "type d'entreprise", "company type"),
    fondation: trouver("fondée en", "fondé", "année de fondation", "founded"),
    specialites: trouver("domaines", "spécialités", "specialties"),
    abonnes: null,
    lieux: [],
  };
}
