import { parseArgs } from "node:util";
import { creerApi } from "./api.ts";
import { navigateurChoisi } from "./installation.ts";
import { creerServiceWorkflows } from "./service-workflows.ts";
import { creerServiceSession } from "./session.ts";

try {
  const { values } = parseArgs({
    options: { autorise: { type: "boolean" }, navigateur: { type: "string" } },
  });
  const collecteActive = values.autorise === true;
  const executable = collecteActive || values.navigateur !== undefined || process.env.P01_NAVIGATEUR !== undefined
    ? await navigateurChoisi(values.navigateur)
    : undefined;
  const workflows = creerServiceWorkflows(collecteActive ? executable : undefined);
  const api = creerApi(
    workflows,
    collecteActive,
    executable ? creerServiceSession(executable) : undefined,
  );
  const adresse = await api.listen({ host: "127.0.0.1", port: 3001 });
  console.log("API locale " + adresse + (collecteActive ? ". Collecte activée." : ". Collecte désactivée."));
  void workflows.restaurerRelances?.().catch(() => console.error("Impossible de rechercher les relances enregistrées."));
  const fermer = () => {
    void api.close().catch(() => { process.exitCode = 1; });
  };
  process.once("SIGINT", fermer);
  process.once("SIGTERM", fermer);
} catch (erreur) {
  console.error(erreur instanceof Error ? erreur.message : "Le serveur local n’a pas pu démarrer.");
  process.exitCode = 1;
}
