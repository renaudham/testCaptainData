import type { ProfilSociete } from "./societes-extraction.ts";

export type ContactSociete = { urlProfil: string; numeroPage: number; rang: number };

export type EntreeSociete = {
  cle: string;
  urlSource: string;
  urlFinale: string | null;
  aliases?: string[];
  statut: "a_traiter" | "lue" | "indisponible";
  profil: ProfilSociete | null;
  contacts: ContactSociete[];
  aReenrichir?: boolean;
};

export type EtatSocietes = {
  societes: EntreeSociete[];
  blocage?: "auth_required" | "access_restricted" | "rate_limited";
  relance?: { tentatives: number; prochaine: string };
};
