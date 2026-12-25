export function pageHtml(titre: string, navigation: string, contenu: string, sections = ""): string {
  const profondeur = navigation.includes("../../index.html") || navigation.includes("../bilans.html") ? "../" : "";
  const racine = profondeur ? "../../index.html" : "../index.html";
  const historique = profondeur + "bilans.html";
  const comparaison = profondeur + "comparaison-run-12.html";
  const sousPages = profondeur + "comparaison-sous-pages/bilan.html";
  const estHistorique = titre === "Comparatif des essais v03";
  const estComparaison = titre === "Comparaison de couverture et de durée · v03";
  const estSousPages = titre === "Comparaison des sous-pages de profils · v03";
  const lienMenu = (url: string, texte: string, actif: boolean) =>
    `<li><a href="${url}"${actif ? ' aria-current="page"' : ""}>${texte}</a></li>`;
  const menu = lienMenu(racine, "Dossier principal", false)
    + lienMenu(historique, "Historique des essais", estHistorique)
    + lienMenu(comparaison, "Comparaison des runs 12 et 13", estComparaison)
    + lienMenu(sousPages, "Sous-pages de profils", estSousPages)
    + (!estHistorique && !estComparaison && !estSousPages ? `<li><span aria-current="page">${titre}</span></li>` : "");
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Captain Data · ${titre}</title>
  <style>
    :root{color-scheme:light;--papier:#f5f7fb;--encre:#17243b;--marine:#18395d;--trait:#e2e8f0}
    *{box-sizing:border-box}
    body{margin:0;background:var(--papier);color:var(--encre);font:16px/1.6 system-ui,sans-serif}
    main{width:min(1120px,calc(100% - 32px));margin:28px auto 60px}
    a{color:#155da8;text-underline-offset:3px}
    nav ul{display:flex;flex-wrap:wrap;gap:8px 18px;list-style:none;padding:0}
    .menu-pages a[aria-current="page"],.menu-pages span[aria-current="page"]{background:var(--marine);color:white;padding:5px 10px;border-radius:6px;text-decoration:none}
    .ariane ol{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0}
    .ariane li+li::before{content:"›";margin-right:8px;color:#465a76}
    header,section{background:white;border:1px solid var(--trait);border-radius:16px;padding:clamp(16px,3vw,26px);margin-top:16px}
    h1,h2{color:var(--marine);margin:0 0 8px;line-height:1.2}
    p{margin:8px 0}
    .defilement{overflow:auto}
    table{width:100%;border-collapse:collapse;font-size:.94rem}
    th,td{padding:10px 12px;border-bottom:1px solid var(--trait);text-align:left;vertical-align:top}
    thead th{background:var(--marine);color:white}
    tbody tr:nth-child(odd){background:#f4f8fc}
    .comparaison{min-width:960px}
    .enrichissement{min-width:760px}
    .profils{width:max-content;min-width:100%;table-layout:fixed;overflow-wrap:break-word}
    .profils th,.profils td{min-width:200px;width:200px}
    .profils th:nth-child(2),.profils td:nth-child(2),.profils th:nth-child(3),.profils td:nth-child(3){min-width:75px;width:75px}
    .profils .infos,.profils th:nth-child(10){min-width:260px;width:260px;white-space:pre-line}
    .profils .details-profil,.profils th:nth-child(n+12){min-width:300px;width:300px}
    .profils .details-profil ul{margin:0;padding-inline-start:1.15em}
    .defilement-profils{width:100%;max-width:100%;max-height:calc(100vh - 150px);overflow:auto;scrollbar-gutter:stable;border:1px solid var(--trait)}
    .outils-profils{display:flex;align-items:end;gap:12px;flex-wrap:wrap;margin:12px 0}
    .outils-profils label{display:flex;flex-direction:column;gap:4px;font-size:.9rem;font-weight:600}
    .outils-profils input,.outils-profils select{font:inherit;font-weight:400;padding:7px 9px;border:1px solid #aebed0;border-radius:6px;max-width:100%}
    .outils-profils #nombre-profils{padding:7px 0}
    .aide-profils{position:relative;align-self:center}
    .aide-profils summary{display:grid;place-items:center;width:25px;height:25px;border:1px solid #155da8;border-radius:50%;color:#155da8;font-weight:700;cursor:pointer;list-style:none}
    .aide-profils summary::-webkit-details-marker{display:none}
    .aide-profils div{position:absolute;z-index:4;right:0;top:32px;width:min(280px,80vw);padding:12px;background:white;border:1px solid #aebed0;border-radius:8px;box-shadow:0 4px 12px #17243b26;font-size:.9rem}
    .visuellement-masque{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
    :is(.profils,.organisations) thead th{position:sticky;top:0;z-index:1}
    :is(.profils,.organisations) thead button{color:inherit;background:transparent;border:0;font:inherit;font-weight:700;text-align:left;cursor:pointer}
    :is(.profils,.organisations) thead button::after{content:" ↕";color:#c3ddff}
    :is(.profils,.organisations) thead th[aria-sort="ascending"] button::after{content:" ▲";color:white}
    :is(.profils,.organisations) thead th[aria-sort="descending"] button::after{content:" ▼";color:white}
    :is(.profils,.organisations) thead button:focus-visible{outline:2px solid white;outline-offset:3px}
    .profils summary{cursor:pointer;color:#155da8}
    .defilement-organisations{max-height:clamp(240px,65vh,680px);border-radius:8px}
    .organisations{min-width:1100px;table-layout:fixed;border-collapse:separate;border-spacing:0;overflow-wrap:anywhere}
    .organisations th:first-child{width:205px}
    .organisations th:nth-child(2){width:130px}
    .organisations th:nth-child(3){width:165px}
    .organisations th:nth-child(4),.organisations th:nth-child(5){width:145px}
    .organisations th:nth-child(6){width:210px}
    .organisations th:last-child{width:100px}
    .organisations thead button{padding:0}
    .organisations tbody th{background:white}
    .organisations tbody tr:nth-child(odd) th{background:#f4f8fc}
    .apercu-organisation{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
    #outils-organisations[hidden]{display:none}
    #nombre-organisations{padding:7px 0}
    .alerte-organisations{background:#fff1df;border-color:#c46708;color:#482800}
    .alerte-organisations h2{color:#713900}
    .fiche-organisation{padding:12px 0;scroll-margin-top:16px;overflow-wrap:anywhere}
    .fiche-organisation summary{cursor:pointer;color:var(--marine);font-size:1.15rem;font-weight:700}
    .fiche-organisation dl{display:grid;grid-template-columns:minmax(0,160px) minmax(0,1fr);gap:8px 18px}
    .fiche-organisation dt{font-weight:600}
    .fiche-organisation dd{margin:0;white-space:pre-line}
    .fiche-organisation ul{margin:0;padding-inline-start:1.25em}
    @media(min-width:680px){
      .organisations th:first-child{position:sticky;left:0;box-shadow:1px 0 var(--trait)}
      .organisations thead th:first-child{z-index:2}
    }
    @media(max-width:540px){
      .fiche-organisation dl{display:block}
      .fiche-organisation dd{margin-bottom:8px}
    }
    .chiffres{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;margin:12px 0 2px}
    .chiffres div{background:#eaf3ff;padding:10px 12px;border-radius:10px}
    .chiffres dd{margin:0;font-weight:700;color:var(--marine)}
    .rythme{grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))}
    .rythme div{border:1px solid #b7d2ef}
    .rythme dd{font-size:1.55rem;line-height:1.3}
    .fichiers{display:flex;flex-wrap:wrap;gap:0 10px}
    small{color:#465a76}
    code{overflow-wrap:anywhere}
    .bilan-avec-menu{display:grid;grid-template-columns:220px minmax(0,1fr);gap:20px;align-items:start}
    .menu-sections{position:sticky;top:16px;background:white;border:1px solid var(--trait);border-radius:12px;padding:14px}
    .menu-sections ol{display:block;list-style:decimal;padding-left:22px;margin:0}
    .menu-sections li{padding:4px 0}.menu-sections a{text-decoration:none}
    .contenu-bilan{min-width:0;counter-reset:sections}
    .contenu-bilan>section>h2::before{counter-increment:sections;content:counter(sections) ". ";}
    .etat-sous-page strong{display:inline-block;border-radius:6px;padding:2px 8px}
    .etat-lue strong{background:#d9f3e5;color:#145333}.etat-partielle strong{background:#fff0d6;color:#7a4300}
    .etat-echec strong{background:#fde2e2;color:#8a2020}.etat-absente strong,.etat-non_tentee strong{background:#e5effb;color:#194e7d}
    @media(max-width:800px){.bilan-avec-menu{display:block}.menu-sections{position:static;margin-top:16px}}
    @media print{body{background:white}main{width:100%;margin:0}.bilan-avec-menu{display:block}.menu-sections{display:none}.comparaison,.enrichissement,.profils,.profils th[scope="row"],.profils .infos,.profils .details-profil{min-width:0}}
  </style>
</head>
<body>
<main>
  <nav class="ariane" aria-label="Fil d’Ariane"><ol><li><a href="${racine}">Dossier</a></li>${estHistorique ? "" : `<li><a href="${historique}">Historique des essais</a></li>`}<li aria-current="page">${titre}</li></ol></nav>
  <nav class="menu-pages" aria-label="Pages du dossier"><ul>${menu}</ul></nav>
  <nav aria-label="Dans cette page et fichiers"><ul>${navigation}</ul></nav>
${sections ? `<div class="bilan-avec-menu"><nav class="menu-sections" aria-label="Sections du bilan"><strong>Dans ce bilan</strong><ol>${sections}</ol></nav><div class="contenu-bilan">${contenu}</div></div>` : contenu}
</main>
</body>
</html>
`;
}
