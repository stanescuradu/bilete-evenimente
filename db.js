import path from "node:path";
import { DatabaseSync } from "node:sqlite";

// testele folosesc altă bază de date
const cale = process.env.BAZA_DE_DATE || path.join(import.meta.dirname, "magazin.db");

export const db = new DatabaseSync(cale);

// ori se salvează tot, ori nimic
export function tranzactie(functie) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const rezultat = functie();
    db.exec("COMMIT");
    return rezultat;
  } catch (eroare) {
    db.exec("ROLLBACK");
    throw eroare;
  }
}

// ora României; formatul suedez arată exact așa: 2027-02-05 19:00:00
export function dataCaText(data) {
  return data.toLocaleString("sv-SE", { timeZone: "Europe/Bucharest" });
}

export function acum() {
  return dataCaText(new Date());
}

export function azi() {
  return acum().slice(0, 10);
}
