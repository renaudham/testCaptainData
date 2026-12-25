import type { ExperienceProfil, FormationProfil, Profil } from "./contrat.ts";

export type RubriqueProfil = "experience" | "skills";
export type LienSousPage = { url: string | null; totalAnnonce: number | null };
export type RenduProfil = {
  profil: Profil | null;
  liens?: Record<RubriqueProfil, LienSousPage>;
  details?: { experiences: ExperienceProfil[]; competences: string[]; peutCharger: boolean };
};

export function lireRenduProfil(rubrique?: RubriqueProfil, cliquer = false): RenduProfil {
  const texte = (el?: Element | null): string | null => {
    if (!el || el.getClientRects().length === 0 || getComputedStyle(el).visibility !== "visible") return null;
    const valeur = (el instanceof HTMLElement ? el.innerText : el.textContent) ?? "";
    return valeur.replace(/\s+/g, " ").trim() || null;
  };
  const principal = document.querySelector("main, [role=main]");
  const libelleExperience = /^(expériences?|experiences?)(?:\s*\(\d+\))?$/i;
  const libelleCompetences = /^(compétences|competences|skills)(?:\s*\(\d+\))?$/i;
  const dansRubrique = (el: Element) => !el.closest("aside, [role=complementary], .visually-hidden, .sr-only");
  const titreSection = (libelle: RegExp, selecteur = "h2, [role=heading]") => {
    const correspond = (el: Element) => dansRubrique(el) && libelle.test(texte(el) ?? "");
    return [...(principal?.querySelectorAll(selecteur) ?? [])].find(correspond)
      ?? [...(principal?.querySelectorAll("section p, [role=region] p") ?? [])].find(correspond);
  };
  const contenuSection = (libelle: RegExp): Element | null => {
    const titre = titreSection(libelle);
    return titre?.nextElementSibling ?? titre?.parentElement?.nextElementSibling ?? null;
  };
  const conteneurSection = (libelle: RegExp) => titreSection(libelle)?.closest("section, [role=region]")
    ?? contenuSection(libelle);
  const lignesVisibles = (conteneur: Element) => {
    const selecteurLigne = "p, span, time, h3, [role=heading][aria-level='3'], a[href]";
    return [...conteneur.querySelectorAll(selecteurLigne)].flatMap((element) => {
      if (!dansRubrique(element) || element.closest("button, [role=button]") || element.querySelector(selecteurLigne)) return [];
      const valeur = texte(element);
      return valeur ? [{ element, valeur }] : [];
    });
  };
  const mois = /(?:janv?(?:ier|uary)?|feb(?:ruary)?|f[ée]vr?(?:ier)?|mar(?:s|ch)?|avr(?:il)?|apr(?:il)?|mai|may|jun(?:e)?|juin|jul(?:y)?|juil(?:let)?|aug(?:ust)?|août|sept?(?:embre|ember)?|oct(?:obre|ober)?|nov(?:embre|ember)?|d[ée]c(?:embre|ember)?)/u.source;
  const millesime = `(?:${mois}\\.?\\s+)?(?:19|20)\\d{2}`;
  const plageDates = new RegExp(`^${millesime}\\s*[–—-]\\s*(?:${millesime}|présent|aujourd[’']hui|present|current)(?=\\s*(?:$|·))`, "iu");
  const periodeExperience = (valeur: string) => plageDates.exec(valeur)?.[0] ?? null;
  const periodeFormation = (valeur: string) => periodeExperience(valeur) ?? (/^(?:19|20)\d{2}$/u.test(valeur) ? valeur : null);
  const paysConnu = /^(France|Belgique|Belgium|Suisse|Switzerland|Canada|États-Unis|United States|Royaume-Uni|United Kingdom|Allemagne|Germany|Luxembourg|Espagne|Spain|Italie|Italy|Portugal|Pays-Bas|Netherlands|Maroc|Morocco|Tunisie|Tunisia)$/iu;
  const cartesDatees = (section: Element | null, lirePeriode: (valeur: string) => string | null) => {
    if (!section) return [];
    const lignes = lignesVisibles(section);
    return lignes.flatMap((date, index) => {
      const periode = lirePeriode(date.valeur);
      if (!periode) return [];
      const limite = date.element.closest("li, [role=listitem], article");
      for (let bloc = date.element.parentElement; bloc && section.contains(bloc); bloc = bloc.parentElement) {
        const cadre = bloc;
        const voisines = lignes.filter((ligne) => cadre.contains(ligne.element));
        if (voisines.some((ligne) => ligne !== date && lirePeriode(ligne.valeur))) break;
        const avant = lignes.slice(0, index).filter((ligne) => cadre.contains(ligne.element)
          && !ligne.element.matches("h2, [role=heading][aria-level='2']")
          && !libelleExperience.test(ligne.valeur));
        if (avant.length > 0) return [{ lignes: avant, periode, cadre, date: date.element }];
        if (bloc === limite) break;
      }
      return [];
    });
  };
  const lireCartesExperiences = (section: Element | null) =>
    cartesDatees(section, periodeExperience).map(({ lignes, periode, cadre, date }) => {
      const [employeur, typeAffiche] = lignes[1]?.valeur.split(/\s+·\s+/, 2) ?? [];
      const experience = { poste: lignes[0].valeur, employeur: employeur ?? null, periode };
      const typeContrat = /^(?:CDI|CDD|temps plein|temps partiel|stage|alternance|freelance|indépendant|full-time|part-time|contract|internship|apprenticeship|self-employed)$/iu.test(typeAffiche ?? "")
        ? typeAffiche : null;
      const cartePoste = date.closest('a, li, [role=listitem], article') ?? cadre;
      const apresDate = lignesVisibles(cartePoste).find((ligne) => Boolean(date.compareDocumentPosition(ligne.element) & Node.DOCUMENT_POSITION_FOLLOWING));
      const partiesLieu = apresDate?.valeur.split(",").map((partie) => partie.trim()) ?? [];
      const lieuGeographique = partiesLieu.length >= 2 && partiesLieu.length <= 3
        && partiesLieu.every((partie) => /^[\p{L}][\p{L}\p{M}'’ .-]*$/u.test(partie))
        && paysConnu.test(partiesLieu.at(-1) ?? "") ? apresDate?.valeur : null;
      const lieuTravailAffiche = texte(cartePoste.querySelector('[data-testid="experience-location"]'))
        ?? /^(.+?)\s+·\s+(?:hybride|sur site|à distance|hybrid|on-site|remote)$/iu.exec(apresDate?.valeur ?? "")?.[1]
        ?? lieuGeographique;
      const wrapper = cartePoste.matches("a") ? cartePoste.parentElement : null;
      const lignesWrapper = wrapper && section?.contains(wrapper) ? lignesVisibles(wrapper) : [];
      const paragraphesHorsLien = lignesWrapper.filter(({ element, valeur }) => element.matches("p")
        && !cartePoste.contains(element) && valeur.length >= 60
        && !/^(?:compétences?|skills|recommandations?|endorsements?)\b/iu.test(valeur));
      const descriptionAffichee = texte(cartePoste.querySelector('[data-testid="experience-description"], .pvs-entity__description'))
        ?? (lignesWrapper.filter(({ valeur }) => periodeExperience(valeur)).length === 1 && paragraphesHorsLien.length === 1
          ? paragraphesHorsLien[0].valeur : null);
      const profilExperience: ExperienceProfil = {
        ...experience,
        ...(typeContrat ? { typeContrat } : {}),
        ...(lieuTravailAffiche ? { lieuTravail: lieuTravailAffiche.slice(0, 100) } : {}),
        ...(descriptionAffichee && !/@|\b(?:\d[ .-]?){8,}\b/u.test(descriptionAffichee)
          ? { description: descriptionAffichee.slice(0, 180) } : {}),
      };
      return { profilExperience, date, cadre };
    });
  const lignesCompetences = (section: Element | null) =>
    [...(section?.querySelectorAll("p") ?? [])].flatMap((element) => {
      if (!dansRubrique(element) || element.closest('[role=listitem], button, [role=button], footer, a[href*="/details/"]')) return [];
      const valeur = texte(element);
      return valeur && !libelleCompetences.test(valeur) && !/^(?:recommandations?|endorsements?|voir|afficher|show|see more|\d+\s)/iu.test(valeur)
        ? [{ element, valeur }] : [];
    });
  if (rubrique) {
    const titre = titreSection(rubrique === "experience" ? libelleExperience : libelleCompetences, "h1, h2, h3, [role=heading], p");
    const panneau = titre?.closest("section, [role=region]") ?? titre?.parentElement?.parentElement?.parentElement;
    const section = panneau && principal?.contains(panneau) ? panneau : titre ? principal : null;
    if (!section) return { profil: null };
    const competences = rubrique === "skills" ? lignesCompetences(section) : [];
    const dernierTitre = competences.at(-1)?.element;
    const boutons = dernierTitre ? [...section.querySelectorAll<HTMLElement>("button, [role=button]:not(a[href])")].filter((el) =>
      dansRubrique(el) && !el.closest("li, [role=listitem], article") && !el.matches(':disabled, [aria-disabled="true"]')
      && /^(?:voir plus|afficher plus|show more|see more)$/iu.test(texte(el) ?? "")
      && Boolean(dernierTitre.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) : [];
    if (cliquer && boutons.length === 1) boutons[0].click();
    return {
      profil: null,
      details: {
        experiences: rubrique === "experience" ? lireCartesExperiences(section).map(({ profilExperience }) => profilExperience) : [],
        competences: competences.map(({ valeur }) => valeur), peutCharger: boutons.length === 1,
      },
    };
  }
  const carte = principal?.querySelector('[data-view-name="profile-top-card"]');
  const titresPrincipaux = "h1, [role=heading][aria-level='1']";
  const titres = carte
    ? [...carte.querySelectorAll(titresPrincipaux),
       ...carte.querySelectorAll('[data-view-name="profile-top-card-verified-badge"] h2')]
    : [...(principal?.querySelectorAll(titresPrincipaux) ?? [])];
  const titreOnglet = /^(?:\(\d+\)\s*)?(.+?)\s*\|\s*LinkedIn\s*$/i.exec(document.title)?.[1]
    ?.replace(/\s+/g, " ").trim();
  // Certains rendus ont le même en-tête visible sans les attributs de la carte.
  const normaliserNom = (valeur: string) => valeur.replace(/\s*\([^()]*\)\s*/g, " ").replace(/\s+/g, " ").trim().toLocaleLowerCase();
  const titresConcordants = titreOnglet
    ? [...((carte ?? principal)?.querySelectorAll("h2") ?? [])].filter((element) => {
      const nomAffiche = texte(element);
      return nomAffiche && normaliserNom(nomAffiche) === normaliserNom(titreOnglet);
    })
    : [];
  const titreConcordant = titresConcordants.length === 1 ? titresConcordants[0] : undefined;
  const titre = titres.find((element) => texte(element)) ?? titreConcordant;
  const nom = texte(titre);
  if (!titre || !nom) return { profil: null };

  const entete = carte ?? titre.closest(".pv-top-card, section, article")
    ?? (titre === titreConcordant ? principal : titre.parentElement);
  const zoneContact = [...(principal?.querySelectorAll("a, button") ?? [])].find((element) =>
    /^(coordonnées|contact info)$/i.test(texte(element) ?? "")
  )?.closest("p")?.parentElement;
  const badgeRelation = /^\s*[·•.-]?\s*(?:(1)(?:er|st)|(2)(?:e|nd)|(3)(?:e|rd)\s*\+?)\s*$/i;
  const estIntitule = (valeur: string | null) => valeur && !badgeRelation.test(valeur.normalize("NFKC"));
  let degreRelation: Profil["degreRelation"] = null;
  for (let bloc = titre.parentElement, niveau = 0; bloc && bloc !== principal && niveau < 3; bloc = bloc.parentElement, niveau++) {
    const badge = [...bloc.querySelectorAll("p, span")].map(texte).find((valeur) =>
      valeur && badgeRelation.test(valeur.normalize("NFKC"))
    );
    if (badge) {
      degreRelation = badge.includes("1") ? 1 : badge.includes("2") ? 2 : 3;
      break;
    }
    if (bloc === entete) break;
  }
  const ligneAvantLocalisation = [...(zoneContact?.parentElement?.querySelectorAll(":scope > p") ?? [])].find((element) =>
    zoneContact && Boolean(element.compareDocumentPosition(zoneContact) & Node.DOCUMENT_POSITION_FOLLOWING)
    && estIntitule(texte(element))
  );
  let intitule = texte(entete?.querySelector(".text-body-medium.break-words, [data-testid=profile-headline]"))
    ?? texte(ligneAvantLocalisation);
  if ((carte || titre === titreConcordant) && !intitule) {
    // Dans le nouvel en-tête, l'intitulé est le paragraphe visible qui suit le bloc du nom.
    for (let bloc: Element = titre, niveau = 0; bloc !== entete && bloc.parentElement && niveau < 5; bloc = bloc.parentElement, niveau++) {
      const paragraphes = bloc.parentElement.querySelectorAll(":scope > p");
      const suivant = [...paragraphes].find((el) => {
        const valeur = texte(el);
        return estIntitule(valeur) && Boolean(bloc.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
          && !el.querySelector("a, button");
      });
      intitule = texte(suivant);
      if (intitule) break;
    }
  }
  const lieuAffiche = [...(zoneContact?.querySelectorAll(":scope > p") ?? [])].find((element) => {
    const valeur = texte(element);
    return valeur && valeur.length > 1 && !element.querySelector("a, button");
  });
  const localisation = texte(entete?.querySelector('.text-body-small.inline.t-black--light.break-words, [data-testid=profile-location]'))
    ?? texte(lieuAffiche);
  const lieux = localisation?.split(",").map((lieu) => lieu.trim()) ?? [];
  const libelleZone = /(?:\bet périphérie\b|\bgreater\b|\barea\b|\brégion de\b|\bmetro(?:politan)?s?\b|\bmétropole\b)/iu;
  const estLieuPrecis = (lieu: string) => lieu.length > 0 && !libelleZone.test(lieu);
  const paysAffiche = lieux.at(-1);
  const pays = paysAffiche && paysConnu.test(paysAffiche) ? paysAffiche : null;
  const ville = pays && lieux.length === 3 && estLieuPrecis(lieux[0]) ? lieux[0] : null;
  const region = pays && lieux.length === 3 && estLieuPrecis(lieux[1]) ? lieux[1] : null;
  const zoneLocalisation = lieux.find((lieu) => libelleZone.test(lieu)) ?? null;
  // page.evaluate exécute ce code seul dans le navigateur. Garder la syntaxe du slug
  // alignée sur url-societe.ts et émettre l’URL racine, même si le lien vise une sous-page.
  const urlSociete = (lien?: Element | null): string | null => {
    if (!(lien instanceof HTMLAnchorElement) || lien.origin !== "https://www.linkedin.com"
      || lien.username || lien.password || lien.getClientRects().length === 0
      || getComputedStyle(lien).visibility !== "visible") return null;
    const identifiant = /^\/company\/([\p{L}\p{N}_.%-]+)(?:\/|$)/u.exec(lien.pathname)?.[1];
    if (!identifiant) return null;
    try {
      const slug = decodeURIComponent(identifiant);
      if (!/^[\p{L}\p{N}_.-]{1,240}$/u.test(slug) || slug === "." || slug === "..") return null;
      return lien.origin + "/company/" + encodeURIComponent(slug) + "/";
    } catch {
      return null;
    }
  };
  const nomCompare = (valeur: string) => valeur.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();
  const nomsSociete = (lien: HTMLAnchorElement) => [
    texte(lien),
    lien.getAttribute("aria-label"),
    ...[...lien.querySelectorAll("img[alt]")].map((image) => image.getAttribute("alt")),
  ].flatMap((valeur) => {
    if (!valeur) return [];
    return [valeur, valeur.replace(/^(?:logo de |logo d['’]|logo for )| logo$/gi, "")].map(nomCompare);
  });
  const trouverLienSociete = (zone: Element | null | undefined, nomSociete: string, exclure?: Element | null): string | null => {
    const attendu = nomCompare(nomSociete);
    const urls = new Set(
      [...(zone?.querySelectorAll<HTMLAnchorElement>('a[href*="/company/"]') ?? [])]
        .filter((lien) => dansRubrique(lien) && !exclure?.contains(lien) && nomsSociete(lien).includes(attendu)).map(urlSociete)
        .filter((url): url is string => url !== null),
    );
    return urls.size === 1 ? [...urls][0] : null;
  };

  const experience = conteneurSection(libelleExperience);
  const cartesExperiences = lireCartesExperiences(experience);
  const dateActuelle = /[–—-]\s*(?:présent|aujourd[’']hui|present|current)$/iu;
  const employeurEntete = entete?.querySelector(
    '[aria-label^="Current company:" i], [aria-label^="Entreprise actuelle" i], [data-testid=profile-current-company]',
  );
  const intituleAvecEmployeur = /^(.+?)\s+(?:at|chez)\s+(.+)$/iu.exec(intitule ?? "");
  const boutonEmployeur = intituleAvecEmployeur && entete !== principal
    ? [...(entete?.querySelectorAll("button, [role=button], a[href*='/company/']") ?? [])].find((element) =>
      dansRubrique(element) && nomCompare(texte(element) ?? "") === nomCompare(intituleAvecEmployeur[2]))
    : undefined;
  const nomEntete = /^(?:Current company|Entreprise actuelle)\s*:\s*(.+)$/i.exec(employeurEntete?.getAttribute("aria-label") ?? "")?.[1]
    ?? texte(employeurEntete)
    ?? texte(boutonEmployeur)
    ?? null;
  const cartesActuelles = cartesExperiences.filter(({ profilExperience }) => dateActuelle.test(profilExperience.periode));
  const carteActuelle = cartesActuelles.find(({ profilExperience }) => nomEntete && profilExperience.employeur
    && nomCompare(profilExperience.employeur) === nomCompare(nomEntete)) ?? cartesActuelles[0];
  // Un lien peut exposer le poste, la société et la période dans un seul libellé.
  // Dans ce cas, l’en-tête doit corroborer les deux noms avant de lire la période.
  const cartesAplaties = !carteActuelle && intituleAvecEmployeur && nomEntete
    && nomCompare(intituleAvecEmployeur[2]) === nomCompare(nomEntete)
    ? [...(experience?.querySelectorAll<HTMLAnchorElement>('a[href*="/company/"]') ?? [])].flatMap((lien) => {
      const url = dansRubrique(lien) ? urlSociete(lien) : null;
      if (!url) return [];
      const prefixe = nomCompare(`${intituleAvecEmployeur[1]} ${nomEntete}`) + " ";
      const periode = [texte(lien), lien.getAttribute("aria-label")].map((valeur) => {
        const libelle = valeur ? nomCompare(valeur) : "";
        return libelle.startsWith(prefixe) ? periodeExperience(libelle.slice(prefixe.length)) : null;
      }).find((valeur) => valeur && dateActuelle.test(valeur));
      return periode ? [{ url, profilExperience: { poste: intituleAvecEmployeur[1], employeur: nomEntete, periode } }] : [];
    }) : [];
  const carteAplatie = cartesAplaties.length === 1 ? cartesAplaties[0] : null;
  const experienceActuelle = carteActuelle?.profilExperience ?? carteAplatie?.profilExperience;
  const societeAffichee = experienceActuelle?.employeur;
  const lienExperience = carteActuelle?.date.closest('a[href*="/company/"]');
  const cartePoste = carteActuelle?.date.closest("li, [role=listitem], article");
  const zonePoste = cartePoste && experience?.contains(cartePoste)
    && cartesExperiences.filter(({ date }) => cartePoste.contains(date)).length === 1 ? cartePoste : carteActuelle?.cadre;
  const employeurActuel = societeAffichee ?? nomEntete;
  const urlEmployeurActuel = carteAplatie?.url
    ?? (societeAffichee && experience?.contains(lienExperience ?? null) ? urlSociete(lienExperience) : null)
    ?? (societeAffichee ? trouverLienSociete(zonePoste, societeAffichee) : null)
    ?? (societeAffichee ? trouverLienSociete(principal, societeAffichee, experience) : null)
    ?? (nomEntete && employeurActuel === nomEntete && entete !== principal ? trouverLienSociete(entete, nomEntete) : null);
  const posteActuel = experienceActuelle?.poste ?? null;
  const experiences = cartesExperiences.map(({ profilExperience }) => profilExperience);
  if (carteAplatie) experiences.unshift(carteAplatie.profilExperience);

  const formationVisible = conteneurSection(/^(formations?|education)(?:\s*\(\d+\))?$/i);
  const formations: FormationProfil[] = cartesDatees(formationVisible, periodeFormation).map(({ lignes, periode }) => ({
    etablissement: lignes[0].valeur,
    diplomeDomaine: lignes.length === 2 ? lignes[1].valeur : null,
    periode,
  }));
  const ecolesAvecLien = [...(formationVisible?.querySelectorAll('a[href*="/school/"]') ?? [])]
    .map(texte).filter((valeur): valeur is string => valeur !== null);
  for (const etablissement of ecolesAvecLien) {
    if (!formations.some((entree) => nomCompare(entree.etablissement) === nomCompare(etablissement))) {
      formations.push({ etablissement, diplomeDomaine: null, periode: null });
    }
  }
  const formation = ecolesAvecLien[0] ?? formations[0]?.etablissement ?? null;

  const competences = [...new Set(lignesCompetences(conteneurSection(libelleCompetences)).map(({ valeur }) => valeur))];
  const infos = contenuSection(/^(infos?|about|à propos)$/i);
  const extrait = [...(infos?.querySelectorAll("p") ?? [])].map(texte)
    .find((valeur): valeur is string => valeur !== null);
  const aPropos = extrait?.slice(0, 500).trim() ?? null;
  const lienRubrique = (libelle: RegExp, genre: RubriqueProfil): LienSousPage => {
    const titre = titreSection(libelle);
    const section = conteneurSection(libelle);
    const afficher = /^(?:tout afficher|(?:afficher|voir) (?:(?:toutes?|tous) les |les )?(?:\d+(?:\s+.*)?|expériences?|compétences)|(?:show|see) all(?: \d+)?(?: (?:experiences?|skills))?)$/iu;
    const liens = [...(section?.querySelectorAll<HTMLAnchorElement>("a[href]") ?? [])]
      .filter((ancre) => dansRubrique(ancre) && afficher.test(texte(ancre) ?? "")
        && ancre.pathname.endsWith(`/details/${genre}/`));
    const urls = [...new Set(liens.map((ancre) => ancre.href))];
    const total = /\((\d+)\)\s*$/u.exec(texte(titre) ?? "")?.[1]
      ?? /\b(\d+)\b/u.exec(texte(liens[0]) ?? "")?.[1];
    return { url: urls.length === 1 ? urls[0] : null, totalAnnonce: total ? Number(total) : null };
  };
  return {
    profil: {
      nom, intitule, employeurActuel, localisation, urlEmployeurActuel, posteActuel, formation, aPropos, degreRelation,
      ville, region, pays, zoneLocalisation,
      experiences: experiences.length ? experiences : null,
      formations: formations.length ? formations : null,
      competences: competences.length ? competences : null,
    },
    liens: {
      experience: lienRubrique(libelleExperience, "experience"),
      skills: lienRubrique(libelleCompetences, "skills"),
    },
  };
}

