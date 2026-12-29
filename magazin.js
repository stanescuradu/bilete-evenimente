// Partea de client: prima pagină, catalog, eveniment, coș, finalizarea comenzii.
import express from "express";
import { emailCorect } from "./cont.js";
import { acum, db } from "./db.js";
import {
  LIVRARE, PLATA, EroareComanda, adaugaReduceri, calculeazaTotal, citesteCos, doarCifre,
  gasesteCupon, gasesteEveniment, numar, plaseazaComanda, text, verificaCupon,
} from "./logica.js";

export const router = express.Router();

const PAGINI_LEGALE = ["termeni", "confidentialitate", "cookies", "retur", "contact"];
const MAXIM_BILETE = 10;

router.get("/", (req, res) => {
  const evenimente = db.prepare(
    `SELECT * FROM evenimente WHERE activ = 1 AND data_eveniment > ? AND evidentiat = 1
     ORDER BY data_eveniment LIMIT 7`
  ).all(acum());
  adaugaReduceri(evenimente);
  res.render("acasa.html", { primul: evenimente[0], celelalte: evenimente.slice(1) });
});

// „Ceramică” devine „ceramica”: normalize desparte litera de semnul ei, iar replace șterge semnele.
function faraDiacritice(titlu) {
  return titlu.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

router.get("/evenimente", (req, res) => {
  const cautare = text(req.query.q);
  const categorie = numar(req.query.categorie);
  const pretMin = numar(req.query.pret_min);
  const pretMax = numar(req.query.pret_max);
  const sortare = text(req.query.sortare) || "data"; // dacă lipsește, ordonăm după data evenimentului

  // Interogarea crește cu fiecare filtru completat; valorile merg separat, prin „?”.
  let sql = "SELECT * FROM evenimente WHERE activ = 1 AND data_eveniment > ?";
  const valori = [acum()];
  if (categorie) {
    sql += " AND categorie_id = ?";
    valori.push(categorie);
  }
  if (pretMin !== null) {
    sql += " AND pret >= ?";
    valori.push(pretMin);
  }
  if (pretMax !== null) {
    sql += " AND pret <= ?";
    valori.push(pretMax);
  }

  // Textul din ORDER BY este scris de noi, niciodată luat de la utilizator.
  if (sortare === "nou") sql += " ORDER BY creat_la DESC";
  else if (sortare === "pret_crescator") sql += " ORDER BY pret";
  else if (sortare === "pret_descrescator") sql += " ORDER BY pret DESC";
  else sql += " ORDER BY data_eveniment";

  let evenimente = db.prepare(sql).all(...valori);
  if (cautare) {
    // SQLite nu știe că „ă” și „a” sunt aproape la fel, deci căutăm în JavaScript.
    evenimente = evenimente.filter((e) => faraDiacritice(e.titlu).includes(faraDiacritice(cautare)));
  }
  adaugaReduceri(evenimente);
  res.render("catalog.html", { evenimente, cautare, categorie, pretMin, pretMax, sortare });
});

router.get("/eveniment/:id", (req, res, next) => {
  const eveniment = gasesteEveniment(req.params.id);
  if (!eveniment) return next(); // ajunge la pagina 404 din app.js

  // A6: evenimente din aceeași categorie, cu prețul cel mai apropiat.
  const similare = db.prepare(
    `SELECT * FROM evenimente
     WHERE activ = 1 AND data_eveniment > ? AND stoc > 0 AND categorie_id = ? AND id != ?
     ORDER BY ABS(pret - ?) LIMIT 3`
  ).all(acum(), eveniment.categorie_id, eveniment.id, eveniment.pret);

  adaugaReduceri([eveniment]);
  adaugaReduceri(similare);
  res.render("eveniment.html", { eveniment, similare, maxim: Math.min(eveniment.stoc, MAXIM_BILETE) });
});

// ---------- Coșul: în sesiune, ca {"id eveniment": cantitate} ----------

// Verifică stocul și scrie cantitatea în coș. Întoarce true dacă a reușit.
function puneInCos(req, eveniment, cantitate) {
  const maxim = Math.min(eveniment.stoc, MAXIM_BILETE);
  if (cantitate === null || cantitate < 1 || cantitate > maxim) {
    req.mesaj("eroare", `La „${eveniment.titlu}” poți comanda între 1 și ${maxim} bilete.`);
    return false;
  }
  const cos = req.session.cos || {};
  cos[eveniment.id] = cantitate;
  req.session.cos = cos;
  return true;
}

router.post("/cos/adauga/:id", (req, res, next) => {
  const eveniment = gasesteEveniment(req.params.id);
  if (!eveniment) return next();

  let cantitate = numar(req.body.cantitate);
  const cos = req.session.cos || {};
  if (cantitate > 0 && cos[eveniment.id]) {
    cantitate += cos[eveniment.id]; // evenimentul este deja în coș, deci adunăm biletele
  }

  if (puneInCos(req, eveniment, cantitate)) {
    req.mesaj("succes", "Biletele sunt în coș.");
    res.redirect("/cos");
  } else {
    res.redirect("/eveniment/" + eveniment.id);
  }
});

router.post("/cos/modifica/:id", (req, res, next) => {
  const eveniment = gasesteEveniment(req.params.id);
  if (!eveniment) return next();
  puneInCos(req, eveniment, numar(req.body.cantitate));
  res.redirect("/cos");
});

router.post("/cos/sterge/:id", (req, res) => {
  const cos = req.session.cos || {};
  delete cos[req.params.id];
  res.redirect("/cos");
});

router.post("/cos/cupon", (req, res) => {
  const cod = text(req.body.cod).toUpperCase();
  req.session.cupon = null;
  if (cod) {
    const eroare = verificaCupon(gasesteCupon(cod));
    if (eroare) {
      req.mesaj("eroare", eroare);
    } else {
      req.session.cupon = cod;
      req.mesaj("succes", "Codul de reducere a fost aplicat.");
    }
  }
  res.redirect("/cos");
});

// Citește coșul din sesiune și scoate evenimentele care nu mai sunt disponibile.
function liniileCosului(req) {
  const linii = citesteCos(req.session.cos || {});
  const cos = {};
  for (const linie of linii) {
    cos[linie.eveniment.id] = linie.cantitate;
  }
  req.session.cos = cos;
  return linii;
}

// Întoarce cuponul aplicat sau null, dacă nu există ori nu mai este valabil.
function cuponulCosului(req) {
  if (!req.session.cupon) return null;
  const cupon = gasesteCupon(req.session.cupon);
  if (verificaCupon(cupon)) {
    req.session.cupon = null;
    req.mesaj("eroare", "Codul de reducere nu mai este valabil.");
    return null;
  }
  return cupon;
}

router.get("/cos", (req, res) => {
  const linii = liniileCosului(req);
  const cupon = cuponulCosului(req);
  for (const linie of linii) {
    linie.maxim = Math.min(linie.eveniment.stoc, MAXIM_BILETE);
  }
  res.render("cos.html", { linii, cupon, sume: calculeazaTotal(linii, cupon, 0) });
});

// ---------- Finalizarea comenzii ----------

// Verificarea de pe server; cea din browser poate fi ocolită.
function valideazaComanda(client) {
  const erori = [];
  if (client.nume.length < 3) {
    erori.push("Scrie numele complet.");
  }
  if (!doarCifre(client.telefon) || client.telefon.length !== 10 || client.telefon[0] !== "0") {
    erori.push("Telefonul trebuie să aibă 10 cifre și să înceapă cu 0.");
  }
  if (!emailCorect(client.email)) {
    erori.push("Adresa de email nu este corectă.");
  }
  if (client.adresa.length < 10) {
    erori.push("Scrie adresa completă: stradă, număr, localitate.");
  }
  if (client.livrare !== "electronic" && client.livrare !== "curier") {
    erori.push("Alege metoda de livrare.");
  }
  if (client.plata !== "transfer" && client.plata !== "ramburs") {
    erori.push("Alege metoda de plată.");
  }
  if (client.livrare === "electronic" && client.plata === "ramburs") {
    erori.push("Biletul electronic se plătește prin transfer bancar.");
  }
  if (!client.acord) {
    erori.push("Trebuie să accepți termenii și condițiile.");
  }
  return erori;
}

// Finalizarea are nevoie de cont și de cel puțin un eveniment în coș.
function doarCuContSiCos(req, res, next) {
  if (!res.locals.utilizator) {
    req.mesaj("eroare", "Intră în cont ca să trimiți comanda.");
    return res.redirect("/autentificare");
  }
  if (liniileCosului(req).length === 0) {
    req.mesaj("eroare", "Coșul este gol.");
    return res.redirect("/evenimente");
  }
  next();
}

function arataFinalizarea(req, res, client) {
  const linii = liniileCosului(req);
  const sume = calculeazaTotal(linii, cuponulCosului(req), 0);
  res.render("finalizare.html", { linii, sume, client, livrare: LIVRARE, plata: PLATA });
}

router.get("/finalizare", doarCuContSiCos, (req, res) => {
  // Prima deschidere: completăm ce știm din cont.
  const utilizator = res.locals.utilizator;
  arataFinalizarea(req, res, {
    nume: utilizator.nume,
    email: utilizator.email,
    livrare: "electronic",
    plata: "transfer",
  });
});

router.post("/finalizare", doarCuContSiCos, (req, res) => {
  const client = {
    nume: text(req.body.nume),
    telefon: text(req.body.telefon).replaceAll(" ", ""),
    email: text(req.body.email),
    adresa: text(req.body.adresa),
    livrare: text(req.body.livrare),
    plata: text(req.body.plata),
    acord: text(req.body.acord),
  };
  const erori = valideazaComanda(client);
  if (erori.length > 0) {
    req.mesajeEroare(erori);
    return arataFinalizarea(req, res, client);
  }

  // Dacă prețul, coșul sau cuponul s-a schimbat de când a văzut pagina, clientul confirmă noul total.
  const sume = calculeazaTotal(liniileCosului(req), cuponulCosului(req), 0);
  if (numar(req.body.total_vazut) !== sume.total) {
    req.mesaj("eroare", "Totalul comenzii s-a schimbat. Verifică-l și trimite din nou.");
    return arataFinalizarea(req, res, client);
  }

  let comandaId;
  try {
    comandaId = plaseazaComanda(res.locals.utilizator.id, req.session.cos, client, req.session.cupon || null);
  } catch (eroare) {
    if (eroare instanceof EroareComanda) {
      req.mesaj("eroare", eroare.message);
      return res.redirect("/cos");
    }
    throw eroare; // altă eroare, neașteptată: ajunge la pagina de eroare din app.js
  }

  req.session.cos = {};
  req.session.cupon = null;
  req.mesaj("succes", "Comanda a fost plasată. Mulțumim!");
  res.redirect("/comanda/" + comandaId);
});

router.get("/pagina/:nume", (req, res, next) => {
  if (!PAGINI_LEGALE.includes(req.params.nume)) return next();
  res.render("legal/" + req.params.nume + ".html");
});
