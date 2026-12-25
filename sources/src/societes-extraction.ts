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

export function fusionnerRendusSociete(prioritaire: ProfilSociete, complement: ProfilSociete | null): ProfilSociete {
  if (!complement) return prioritaire;
  return {
    nom: prioritaire.nom,
    slogan: prioritaire.slogan ?? complement.slogan,
    secteur: prioritaire.secteur ?? complement.secteur,
    description: prioritaire.description ?? complement.description,
    site: prioritaire.site ?? complement.site,
    taille: prioritaire.taille ?? complement.taille,
    membres: prioritaire.membres ?? complement.membres,
    siege: prioritaire.siege ?? complement.siege,
    type: prioritaire.type ?? complement.type,
    fondation: prioritaire.fondation ?? complement.fondation,
    specialites: prioritaire.specialites ?? complement.specialites,
    abonnes: prioritaire.abonnes ?? complement.abonnes,
    lieux: prioritaire.lieux.length ? prioritaire.lieux : complement.lieux,
  };
}

// Puppeteer sérialise cette fonction : elle ne doit pas dépendre du contexte Node.
export function lireRenduSociete(nomConnu?: string): ProfilSociete | null {
  const principal = document.querySelector("main") ?? document.querySelector('[role="main"]');
  if (!principal) return null;
  const normaliser = (valeur: string) => valeur.replace(/\s+/gu, " ").trim();
  const visible = (element: Element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    && !element.closest("[hidden], .visually-hidden, .sr-only");
  const texteBrut = (element: Element | null | undefined) =>
    element instanceof HTMLElement && visible(element) ? element.innerText.trim() : "";
  const texte = (element: Element | null | undefined) => normaliser(texteBrut(element));
  const pageApropos = /^\/company\/[^/]+\/about\/?$/u.test(location.pathname);
  const titreRubrique = /^(?:présentation|à propos|vue d[’']ensemble|overview|about)$/iu;
  const titre = document.title.split("|")[0].split(":")[0].trim().toLocaleLowerCase();
  const titres = [...principal.querySelectorAll("h2, h3")].filter(visible);
  const carteEntete = principal.querySelector("[id^='pages.topCard.']");
  const titresCarte = [...(carteEntete?.querySelectorAll("h2") ?? [])].filter((element) => texte(element));
  const correspondances = titres.filter((element) => element.tagName === "H2" && texte(element).toLocaleLowerCase() === titre);
  const titreSociete = [...principal.querySelectorAll("h1")].find((element) =>
    texte(element) && (!pageApropos || !titreRubrique.test(texte(element))))
    ?? (titresCarte.length === 1 ? titresCarte[0] : null)
    ?? (correspondances.length === 1 ? correspondances[0] : null);
  const nom = texte(titreSociete) || nomConnu;
  if (!nom) return null;

  const selecteurEntete = ".org-top-card, .org-top-card-summary, [data-testid='company-top-card'], header, section";
  const entete = carteEntete ?? titreSociete?.closest(selecteurEntete)
    ?? principal.querySelector(".org-top-card, .org-top-card-summary, [data-testid='company-top-card']");
  const horsEntete = (element: Element) => element !== titreSociete && !entete?.contains(element)
    && !element.closest("nav, aside, [role='navigation'], [role='complementary']");
  const titreApropos = [...principal.querySelectorAll("h1, h2, h3")]
    .find((element) => titreRubrique.test(texte(element)) && (!pageApropos || horsEntete(element)));
  const apropos = titreApropos?.closest("section") ?? titreApropos?.parentElement?.nextElementSibling;
  const description = [...(apropos?.querySelectorAll("p") ?? [])].map(texteBrut).find(Boolean) ?? null;

  const libellesTaille = ["taille de l’entreprise", "taille de l'entreprise", "company size"];
  const libellesSlogan = ["slogan", "tagline"];
  const libellesAbonnes = ["abonnés", "abonné", "followers", "follower"];
  const libellesMembres = ["membres associés", "membre associé", "associated members", "associated member"];
  const libellesEntete = new Set([...libellesSlogan, ...libellesAbonnes, ...libellesMembres]);
  const libelles = new Set(["site web", "site internet", "website", "secteur", "secteur d’activité", "secteur d'activité", "industry",
    "siège social", "siège", "headquarters", "type", "type d’entreprise", "type d'entreprise", "company type",
    "fondée en", "fondé", "année de fondation", "founded", "domaines", "spécialités", "specialties",
    ...libellesTaille, ...libellesSlogan, ...libellesAbonnes, ...libellesMembres]);
  const champs = new Map<string, string>();
  const valeurs = new Map<string, Element>();
  const champIdentite = (label: Element) => {
    if (label.closest("aside, nav, article, [role='complementary']")) return false;
    const zone = entete?.contains(label) ? entete : apropos?.contains(label) ? apropos : null;
    const section = label.closest("section, [role='region']");
    return zone ? !section || section.contains(zone) : label.closest("dl")?.parentElement === principal;
  };
  for (const label of principal.querySelectorAll("dt")) {
    const valeur = label.nextElementSibling;
    if (valeur?.tagName !== "DD") continue;
    const cle = texte(label).toLowerCase();
    const contenu = texte(valeur);
    if (!libelles.has(cle) || !contenu || (libellesEntete.has(cle) && !champIdentite(label))) continue;
    champs.set(cle, contenu);
    valeurs.set(cle, valeur);
  }
  for (const label of principal.querySelectorAll("p")) {
    const cle = texte(label).toLowerCase();
    if (!libelles.has(cle) || champs.has(cle)
      || (libellesEntete.has(cle) && !champIdentite(label))) continue;
    const valeur = label.parentElement?.nextElementSibling;
    const contenu = texte(valeur);
    if (!valeur || !contenu) continue;
    champs.set(cle, contenu);
    valeurs.set(cle, valeur);
  }
  // Le nom connu et l'en-tête apparaissent parfois avant le contenu d'À propos.
  if (pageApropos && !titreApropos
    && ![...valeurs].some(([cle, valeur]) => !libellesEntete.has(cle) && horsEntete(valeur))) return null;

  const trouver = (...noms: string[]) => noms.map((n) => champs.get(n)).find(Boolean) ?? null;
  const selecteurSlogan = ".org-top-card-summary__tagline, .org-top-card__tagline, [data-testid='company-tagline']";
  const nombre = "[0-9]+(?:[ ,.][0-9]+)*(?:[ ]?[kKmMbB]|[ ]?(?:millier|million|milliard)s?)?\\+?";
  const expressionCompte = (libelles: string[]) =>
    `(?:voir (?:les )?|afficher (?:les )?|see (?:all )?|view (?:all )?)?(${nombre}) (?:${libelles.join("|")})`;
  const compter = (valeur: string, libelles: string[], accepteNombreSeul = false) => {
    const quantite = new RegExp(`^${expressionCompte(libelles)}$`, "iu").exec(valeur)?.[1];
    if (quantite) return quantite;
    return accepteNombreSeul && new RegExp(`^${nombre}$`, "u").test(valeur) ? valeur : null;
  };
  const compterDans = (conteneur: Element | null | undefined, libelles: string[]) => {
    if (!conteneur) return null;
    const contenu = [conteneur, ...conteneur.querySelectorAll("a, button, p, span, li, div")];
    for (const element of contenu) {
      for (const partie of texteBrut(element).split(/[·•\n]/u)) {
        const quantite = compter(normaliser(partie), libelles);
        if (quantite) return quantite;
      }
    }
    return null;
  };
  const personnel = (conteneur: Element | null | undefined) => {
    const cheminSociete = /^\/company\/[^/]+\//u.exec(location.pathname)?.[0];
    if (!cheminSociete) return null;
    for (const lien of conteneur?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? []) {
      if (lien.origin !== location.origin || lien.pathname.replace(/\/$/u, "") !== `${cheminSociete}people`) continue;
      const quantite = new RegExp(`^(?:voir (?:les )?|afficher (?:les )?|see (?:all )?|view (?:all )?)(${nombre}) (?:employees?|employés?)(?: (?:on|sur) LinkedIn)?$`, "iu")
        .exec(texte(lien))?.[1];
      if (quantite) return quantite;
    }
    return null;
  };
  const celluleTaille = libellesTaille.map((cle) => valeurs.get(cle)).find(Boolean);
  const celluleAssocies = celluleTaille?.tagName === "DD" && celluleTaille.nextElementSibling?.tagName === "DD"
    ? celluleTaille.nextElementSibling : null;
  const membres = compter(trouver(...libellesMembres) ?? "", libellesMembres, true)
    ?? compterDans(celluleTaille, libellesMembres) ?? compterDans(celluleAssocies, libellesMembres)
    ?? compterDans(apropos, libellesMembres) ?? compterDans(entete, libellesMembres) ?? personnel(entete);
  const abonnes = compter(trouver(...libellesAbonnes) ?? "", libellesAbonnes, true) ?? compterDans(entete, libellesAbonnes);
  const taille = texte(celluleTaille)
    .replace(new RegExp(`(?:^|\\s*[·•]\\s*| )${expressionCompte(libellesMembres)}$`, "iu"), "").trim() || null;

  const libelleLieux = /^(?:lieux|emplacements|adresses|implantations|nos implantations|locations|our locations)(?:\s*\([\d ,.]+\))?$/iu;
  const apresTitre = titreSociete?.nextElementSibling;
  const sloganSansMarqueur = titresCarte.length === 1 && titreSociete === titresCarte[0]
    && apresTitre?.tagName === "P" && apresTitre.nextElementSibling?.tagName === "DIV" ? texte(apresTitre) : "";
  const slogan = trouver(...libellesSlogan) ?? [...(entete?.querySelectorAll(selecteurSlogan) ?? [])].map(texte).find(Boolean)
    ?? (sloganSansMarqueur && !libelleLieux.test(sloganSansMarqueur)
      && !compterDans(apresTitre, [...libellesAbonnes, ...libellesMembres]) ? sloganSansMarqueur : null);
  const titreLieux = titres.find((element) => libelleLieux.test(texte(element)));
  const parentTitreLieux = titreLieux?.parentElement;
  const contenuLieux = parentTitreLieux !== principal && parentTitreLieux?.tagName === "DIV"
    && parentTitreLieux.querySelectorAll("h2, h3").length === 1
    && parentTitreLieux.nextElementSibling?.tagName === "DIV" ? parentTitreLieux.nextElementSibling : null;
  const sectionLieux = contenuLieux ?? titreLieux?.closest("section, [role='region'], .org-location-viewer")
    ?? principal.querySelector(".org-location-viewer, [data-testid='company-locations']");
  const selecteurAdresse = "address, .org-location-card__address-space, [data-testid='company-location-address']";
  const selecteurCarte = ".org-location-card, [data-testid='company-location'], li, [role='listitem']";
  const cartes = [...(sectionLieux?.querySelectorAll(selecteurCarte) ?? [])]
    .filter((element) => visible(element) && !element.querySelector(selecteurCarte));
  const lireAdresse = (element: Element) => {
    const adresses = [...element.querySelectorAll(selecteurAdresse)].map(texte).filter(Boolean);
    if (adresses.length) return [...new Set(adresses)].join(", ");
    const lignes = [...element.querySelectorAll("p, .org-location-card__address-line")].map(texte).filter(Boolean);
    if (lignes.length) return [...new Set(lignes)].join(", ");
    return element.querySelector("a, button") ? "" : texte(element);
  };
  const adressesHorsCarte = [...(sectionLieux?.querySelectorAll(selecteurAdresse) ?? [])]
    .filter((element) => !element.closest(selecteurCarte));
  const lieux = [...cartes, ...adressesHorsCarte].sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)
    .map((element) => element.matches(selecteurCarte) ? lireAdresse(element) : texte(element));
  if (contenuLieux && !lieux.some(Boolean)) {
    for (const titreCarte of contenuLieux.querySelectorAll("div > h3")) {
      const pays = texte(titreCarte);
      const ville = texte(titreCarte.parentElement?.querySelector(":scope > p"));
      if (pays && ville) lieux.push([...new Set([ville, pays])].join(", "));
    }
  }
  return {
    nom,
    slogan,
    secteur: trouver("secteur", "secteur d’activité", "secteur d'activité", "industry"),
    description,
    site: trouver("site web", "site internet", "website"),
    taille,
    membres,
    siege: trouver("siège social", "siège", "headquarters"),
    type: trouver("type", "type d’entreprise", "type d'entreprise", "company type"),
    fondation: trouver("fondée en", "fondé", "année de fondation", "founded"),
    specialites: trouver("domaines", "spécialités", "specialties"),
    abonnes,
    lieux: [...new Set(lieux.filter(Boolean))],
  };
}
