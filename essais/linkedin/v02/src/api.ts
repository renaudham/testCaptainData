import Fastify from "fastify";
import { ErreurWorkflow } from "./service-workflows.ts";
import type { ServiceWorkflows } from "./service-workflows.ts";

const BASE = "/api/v1/workflows";
const FORMAT_ID = "^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$";
const PARAMETRES = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: { id: { type: "string", pattern: FORMAT_ID } },
};

type Parametres = { id: string };
type Demande = { keywords: "CTO"; pages: 1; arreterApresPremiere?: boolean };

export function creerApi(service: ServiceWorkflows) {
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

  api.post<{ Body: Demande }>(BASE, {
    schema: {
      body: {
        type: "object",
        additionalProperties: false,
        required: ["keywords", "pages"],
        properties: {
          keywords: { const: "CTO" },
          pages: { const: 1 },
          arreterApresPremiere: { type: "boolean" },
        },
      },
    },
  }, async (requete, reponse) => {
    const etat = await service.lancer(requete.body.arreterApresPremiere ?? false);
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

  api.addHook("onClose", async () => service.fermer());
  return api;
}
