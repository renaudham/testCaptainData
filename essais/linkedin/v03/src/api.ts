import Fastify from "fastify";
import { PAGES_RECHERCHE } from "./contrat.ts";
import type { NombrePages } from "./contrat.ts";
import { ErreurWorkflow } from "./service-workflows.ts";
import type { ServiceWorkflows } from "./service-workflows.ts";
import { URL_CONNEXION } from "./session.ts";
import type { ServiceSession } from "./session.ts";

const BASE = "/api/v1/workflows";
const SESSION = "/api/v1/session";
const FORMAT_ID = "^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$";
const PARAMETRES = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: { id: { type: "string", pattern: FORMAT_ID } },
};

type Parametres = { id: string };
type Demande = { keywords: "CTO"; pages: NombrePages; arreterApresPremiere?: boolean };

export function creerApi(service: ServiceWorkflows, collecteActive = false, session?: ServiceSession) {
  const api = Fastify({
    logger: false,
    bodyLimit: 4096,
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  api.addHook("onRequest", async (requete, reponse) => {
    const hote = requete.headers.host ?? "";
    if (!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i.test(hote) || requete.headers.origin !== undefined) {
      return reponse.code(403).send({ code: "origine_non_autorisee", message: "Utilise un client HTTP local." });
    }
    reponse.header("Cache-Control", "no-store");
    if (requete.method === "POST" && !/^application\/json(?:\s*;|$)/i.test(requete.headers["content-type"] ?? "")) {
      return reponse.code(415).send({ code: "json_requis", message: "Le corps doit être de type application/json." });
    }
  });

  api.setErrorHandler((erreur, _requete, reponse) => {
    if (erreur instanceof ErreurWorkflow) {
      return reponse.code(erreur.statut).send({ code: erreur.code, message: erreur.message });
    }
    const statut = erreur instanceof Error && "statusCode" in erreur ? erreur.statusCode : undefined;
    if (typeof statut === "number" && statut >= 400 && statut < 500) {
      return reponse.code(statut).send({ code: "requete_invalide", message: "Vérifie le format de la requête." });
    }
    return reponse.code(500).send({ code: "erreur_interne", message: "Le serveur n’a pas pu traiter la demande." });
  });

  api.get("/", async () => ({
    service: "Captain Data",
    etat: "disponible",
    collecte: collecteActive ? "active" : "desactivee",
    session: session ? "disponible" : "navigateur_non_configure",
    message: collecteActive
      ? "Le pilote peut être déclenché avec Postman."
      : "L’API répond. La collecte est désactivée car le serveur est en mode passif.",
    routes: {
      ouvrirSession: "POST " + SESSION,
      lancer: "POST " + BASE,
      suivre: "GET " + BASE + "/:id",
      resultats: "GET " + BASE + "/:id/results",
      reprendre: "POST " + BASE + "/:id/resume",
    },
  }));

  api.post(SESSION, { schema: { body: { type: "object", maxProperties: 0 } } }, async (_requete, reponse) => {
    if (!session) {
      throw new ErreurWorkflow(503, "navigateur_non_configure", "Configure le navigateur sur le serveur local.");
    }
    const pageConnexionChargee = await session.ouvrir();
    const message = pageConnexionChargee
      ? "LinkedIn est ouvert dans le navigateur dédié. Connecte-toi manuellement si la page le demande."
      : `Le navigateur dédié est ouvert. Ouvre ${URL_CONNEXION} dans cette fenêtre si la page ne s’affiche pas.`;
    return reponse.code(202).send({ statut: "ouverte", pageConnexionChargee, message });
  });

  api.post<{ Body: Demande }>(BASE, {
    schema: {
      body: {
        type: "object",
        additionalProperties: false,
        required: ["keywords", "pages"],
        properties: {
          keywords: { const: "CTO" },
          pages: { enum: [...PAGES_RECHERCHE] },
          arreterApresPremiere: { type: "boolean" },
        },
      },
    },
  }, async (requete, reponse) => {
    const etat = await service.lancer(requete.body.arreterApresPremiere ?? false, requete.body.pages);
    const statusUrl = BASE + "/" + etat.workflowId;
    return reponse.code(202).header("Location", statusUrl).send({ ...etat, statusUrl });
  });

  api.get<{ Params: Parametres }>(BASE + "/:id", { schema: { params: PARAMETRES } },
    async (requete) => service.statut(requete.params.id));
  api.get<{ Params: Parametres }>(BASE + "/:id/results", { schema: { params: PARAMETRES } },
    async (requete) => service.resultats(requete.params.id));
  api.post<{ Params: Parametres }>(BASE + "/:id/resume", {
    schema: { params: PARAMETRES, body: { type: "object", maxProperties: 0 } },
  }, async (requete, reponse) => {
    const etat = await service.reprendre(requete.params.id);
    const statusUrl = BASE + "/" + etat.workflowId;
    return reponse.code(202).header("Location", statusUrl).send({ ...etat, statusUrl });
  });

  api.post<{ Params: Parametres }>(BASE + "/:id/companies", {
    schema: { params: PARAMETRES, body: { type: "object", maxProperties: 0 } },
  }, async (requete, reponse) => {
    if (!service.lancerSocietes) throw new ErreurWorkflow(503, "collecte_desactivee", "Collecte sociétés indisponible.");
    return reponse.code(202).send(await service.lancerSocietes(requete.params.id));
  });
  api.post<{ Params: Parametres }>(BASE + "/:id/companies/refresh", {
    schema: { params: PARAMETRES, body: { type: "object", maxProperties: 0 } },
  }, async (requete, reponse) => {
    if (!service.lancerSocietes) throw new ErreurWorkflow(503, "collecte_desactivee", "Collecte sociétés indisponible.");
    return reponse.code(202).send(await service.lancerSocietes(requete.params.id, true));
  });
  api.get<{ Params: Parametres }>(BASE + "/:id/companies", { schema: { params: PARAMETRES } }, async (requete) => {
    if (!service.resultatsSocietes) throw new ErreurWorkflow(503, "collecte_desactivee", "Collecte sociétés indisponible.");
    return service.resultatsSocietes(requete.params.id);
  });

  api.addHook("onClose", async () => { await Promise.all([service.fermer(), session?.fermer()]); });
  return api;
}
