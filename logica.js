import { randomBytes } from "node:crypto";
import { acum, azi, db, tranzactie } from "./db.js";

export const LIVRARE = {
  electronic: { nume: "Bilet electronic, în contul tău", cost: 0 },
  curier: { nume: "Bilet tipărit, prin curier", cost: 20 },
};
export const PLATA = {
  transfer: "Transfer bancar",
  ramburs: "Plata la livrare",
};
export const STATUSURI = ["nouă", "confirmată", "expediată", "livrată", "anulată"];
export const STATUSURI_BILET_VALID = ["confirmată", "expediată", "livrată"];

// mesajul acestei erori ajunge la client
export class EroareComanda extends Error {}

export function text(valoare) {
  if (valoare === undefined) return "";
  return String(valoare).trim();
}

export function doarCifre(valoare) {
  return /^\d+$/.test(valoare);
}

// null daca textul nu e un numar intreg
export function numar(valoare) {
  const curat = text(valoare);
  if (doarCifre(curat)) return Number(curat);
  return null;
}

// undefined daca e sters sau a trecut
export function gasesteEveniment(id) {
  return db.prepare(
    `SELECT evenimente.*, categorii.nume AS categorie
     FROM evenimente JOIN categorii ON categorii.id = evenimente.categorie_id
     WHERE evenimente.id = ? AND activ = 1 AND data_eveniment > ?`
  ).get(id, acum());
}

// cel mai mic pret din cele 30 de zile dinaintea pretului actual,
// sau null daca nu e reducere
export function pretAnterior(evenimentId) {
  const istoric = db.prepare(
    "SELECT pret, de_la FROM istoric_preturi WHERE eveniment_id = ? ORDER BY de_la"
  ).all(evenimentId);
  if (istoric.length < 2) return null; // pretul nu s-a schimbat niciodata

  const actual = istoric[istoric.length - 1];
  const inceput = new Date(actual.de_la);
  inceput.setDate(inceput.getDate() - 30);

  let minim = null;
  for (let i = 0; i < istoric.length - 1; i++) {
    const pret = istoric[i].pret;
    // un pret a fost valabil pana la urmatorul
    const sfarsit = new Date(istoric[i + 1].de_la);
    if (sfarsit > inceput && (minim === null || pret < minim)) {
      minim = pret;
    }
  }

  if (minim > actual.pret) return minim;
  return null;
}

export function adaugaReduceri(evenimente) {
  for (const eveniment of evenimente) {
    const vechi = pretAnterior(eveniment.id);
    eveniment.pret_vechi = vechi;
    if (vechi) {
      eveniment.procent = Math.round((vechi - eveniment.pret) * 100 / vechi);
    }
  }
  return evenimente;
}

// cosul din sesiune: { idEveniment: cantitate }
export function citesteCos(cos) {
  const linii = [];
  for (const id in cos) {
    const eveniment = gasesteEveniment(id);
    if (eveniment) {
      linii.push({ eveniment: eveniment, cantitate: cos[id], total: eveniment.pret * cos[id] });
    }
  }
  return linii;
}

export function gasesteCupon(cod) {
  return db.prepare("SELECT * FROM cupoane WHERE cod = ?").get(cod);
}

// null inseamna ca e bun
export function verificaCupon(cupon) {
  if (!cupon) return "Codul de reducere nu există.";
  if (azi() < cupon.valabil_de) return "Codul de reducere nu este încă valabil.";
  if (azi() > cupon.valabil_pana) return "Codul de reducere a expirat.";
  if (cupon.folosiri >= cupon.limita) return "Codul de reducere a fost folosit de numărul maxim de ori.";
  return null;
}

export function calculeazaTotal(linii, cupon, costLivrare) {
  let subtotal = 0;
  for (const linie of linii) {
    subtotal += linie.total;
  }

  let reducere = 0;
  if (cupon && cupon.tip === "procent") {
    reducere = Math.floor(subtotal * cupon.valoare / 100); // rotunjit in jos, la lei intregi
  } else if (cupon) {
    reducere = Math.min(cupon.valoare, subtotal); // ca totalul sa nu fie negativ
  }

  return {
    subtotal: subtotal,
    reducere: reducere,
    cost_livrare: costLivrare,
    total: subtotal - reducere + costLivrare,
  };
}

function verificaCosul(linii, cos) {
  if (linii.length === 0 || linii.length !== Object.keys(cos).length) {
    throw new EroareComanda("Un eveniment din coș nu mai este disponibil. Verifică din nou coșul.");
  }
  for (const linie of linii) {
    if (linie.cantitate > linie.eveniment.stoc) {
      throw new EroareComanda(`Nu mai sunt destule locuri la „${linie.eveniment.titlu}”.`);
    }
  }
}

function salveazaComanda(utilizatorId, client, codCupon, sume) {
  const rezultat = db.prepare(
    `INSERT INTO comenzi (utilizator_id, creata_la, nume, telefon, email, adresa, livrare,
                          plata, subtotal, cod_cupon, reducere, cost_livrare, total)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(utilizatorId, acum(), client.nume, client.telefon, client.email, client.adresa, client.livrare,
        client.plata, sume.subtotal, codCupon, sume.reducere, sume.cost_livrare, sume.total);
  return rezultat.lastInsertRowid;
}

function salveazaBilete(comandaId, linie) {
  const eveniment = linie.eveniment;
  db.prepare("UPDATE evenimente SET stoc = stoc - ? WHERE id = ?").run(linie.cantitate, eveniment.id);

  const rezultat = db.prepare(
    "INSERT INTO comanda_produse (comanda_id, eveniment_id, titlu, pret, cantitate) VALUES (?, ?, ?, ?, ?)"
  ).run(comandaId, eveniment.id, eveniment.titlu, eveniment.pret, linie.cantitate);

  for (let i = 0; i < linie.cantitate; i++) {
    const cod = randomBytes(8).toString("hex"); // aleator, ca sa nu poata fi ghicit
    db.prepare("INSERT INTO bilete (comanda_produse_id, cod) VALUES (?, ?)").run(rezultat.lastInsertRowid, cod);
  }
}

// totul intr-o tranzactie, ca doi clienti sa nu ia acelasi loc
export function plaseazaComanda(utilizatorId, cos, client, codCupon) {
  return tranzactie(() => {
    const linii = citesteCos(cos);
    verificaCosul(linii, cos);

    let cupon = null;
    if (codCupon) {
      cupon = gasesteCupon(codCupon);
      const eroare = verificaCupon(cupon);
      if (eroare) throw new EroareComanda(eroare);
      db.prepare("UPDATE cupoane SET folosiri = folosiri + 1 WHERE id = ?").run(cupon.id);
    }

    const sume = calculeazaTotal(linii, cupon, LIVRARE[client.livrare].cost);
    const comandaId = salveazaComanda(utilizatorId, client, codCupon, sume);
    for (const linie of linii) {
      salveazaBilete(comandaId, linie);
    }
    return comandaId;
  });
}

// o comanda anulata ramane anulata
export function schimbaStatus(comandaId, statusNou) {
  return tranzactie(() => {
    const comanda = db.prepare("SELECT status, cod_cupon FROM comenzi WHERE id = ?").get(comandaId);
    if (comanda.status === "anulată") return false;

    db.prepare("UPDATE comenzi SET status = ? WHERE id = ?").run(statusNou, comandaId);

    // la anulare se intorc locurile si folosirea cuponului
    if (statusNou === "anulată") {
      db.prepare("UPDATE cupoane SET folosiri = folosiri - 1 WHERE cod = ? AND folosiri > 0").run(comanda.cod_cupon);
      const produse = db.prepare("SELECT * FROM comanda_produse WHERE comanda_id = ?").all(comandaId);
      for (const produs of produse) {
        db.prepare("UPDATE evenimente SET stoc = stoc + ? WHERE id = ?").run(produs.cantitate, produs.eveniment_id);
      }
    }
    return true;
  });
}
