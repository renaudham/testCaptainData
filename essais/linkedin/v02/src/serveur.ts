import { parseArgs } from "node:util";
import { creerApi } from "./api.ts";
import { navigateurChoisi } from "./installation.ts";
import { creerServiceWorkflows } from "./service-workflows.ts";

try {
  const { values } = parseArgs({
    options: { autorise: { type: "boolean" }, navigateur: { type: "string" } },
  });
  const executable = values.autorise ? await navigateurChoisi(values.navigateur) : undefined;
  const api = creerApi(creerServiceWorkflows(executable));
  const adresse = await api.listen({ host: "127.0.0.1", port: 3000 });
  console.log("API locale " + adresse + (executable ? ". Collecte activée." : ". Collecte désactivée."));
  const fermer = () => {
    void api.close().catch(() => { process.exitCode = 1; });
  };
  process.once("SIGINT", fermer);
  process.once("SIGTERM", fermer);
} catch (erreur) {
  console.error(erreur instanceof Error ? erreur.message : "Le serveur local n’a pas pu démarrer.");
  process.exitCode = 1;
}
