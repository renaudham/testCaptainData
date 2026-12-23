import { VERSION } from "./installation.ts";
import { regenererBilans } from "./stockage.ts";

try {
  const { htmlGeneres, sansEtat, etatIllisible, indisponibles } = await regenererBilans(VERSION);
  console.log(`${htmlGeneres} bilan(s) HTML · ${sansEtat} sans état · ${etatIllisible} état(s) illisible(s) · ${indisponibles} indisponible(s).`);
  console.log("Comparatifs locaux disponibles dans bilans.html et bilans.md.");
  if (etatIllisible || indisponibles) process.exitCode = 1;
} catch {
  console.error("La génération des comparatifs locaux a échoué.");
  process.exitCode = 1;
}
