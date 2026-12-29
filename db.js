// Legătura cu baza de date SQLite și funcțiile pentru dată și oră.
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

// Testele folosesc altă bază de date, ca să nu o atingă pe a magazinului.
const cale = process.env.BAZA_DE_DATE || path.join(import.meta.dirname, "magazin.db");

export const db = new DatabaseSync(cale);

// Execută toate modificările din funcția primită. Dacă apare o eroare, nu se salvează niciuna.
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

// Data ca text, în ora României: "2027-02-05 19:00:00" (formatul suedez arată exact așa).
export function dataCaText(data) {
  return data.toLocaleString("sv-SE", { timeZone: "Europe/Bucharest" });
}

export function acum() {
  return dataCaText(new Date());
}

// Doar ziua de azi: "2027-02-05"
export function azi() {
  return acum().slice(0, 10);
}
