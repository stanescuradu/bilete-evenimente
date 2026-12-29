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

// scoate diacriticele si literele mari
function faraDiacritice(titlu) {
  return titlu.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

router.get("/evenimente", (req, res) => {
  const cautare = text(req.query.q);
  const categorie = numar(req.query.categorie);
  const pretMin = numar(req.query.pret_min);
  const pretMax = numar(req.query.pret_max);
  const sortare = text(req.query.sortare) || "data";

  // valorile merg separat, prin ?, ca sa nu se poata face SQL injection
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

  // textul din ORDER BY e fix, nu vine de la utilizator
  if (sortare === "nou") sql += " ORDER BY creat_la DESC";
  else if (sortare === "pret_crescator") sql += " ORDER BY pret";
  else if (sortare === "pret_descrescator") sql += " ORDER BY pret DESC";
  else sql += " ORDER BY data_eveniment";

  let evenimente = db.prepare(sql).all(...valori);
  if (cautare) {
    // SQLite nu gaseste ceramica daca titlul are diacritice, asa ca filtrez aici
    evenimente = evenimente.filter((e) => faraDiacritice(e.titlu).includes(faraDiacritice(cautare)));
  }
  adaugaReduceri(evenimente);
  res.render("catalog.html", { evenimente, cautare, categorie, pretMin, pretMax, sortare });
});

router.get("/eveniment/:id", (req, res, next) => {
  const eveniment = gasesteEveniment(req.params.id);
  if (!eveniment) return next(); // ajunge la pagina 404

  // A6: aceeasi categorie, pret apropiat
  const similare = db.prepare(
    `SELECT * FROM evenimente
     WHERE activ = 1 AND data_eveniment > ? AND stoc > 0 AND categorie_id = ? AND id != ?
     ORDER BY ABS(pret - ?) LIMIT 3`
  ).all(acum(), eveniment.categorie_id, eveniment.id, eveniment.pret);

  adaugaReduceri([eveniment]);
  adaugaReduceri(similare);
  res.render("eveniment.html", { eveniment, similare, maxim: Math.min(eveniment.stoc, MAXIM_BILETE) });
});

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
    cantitate += cos[eveniment.id]; // era deja in cos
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

// scoate din cos evenimentele care nu mai sunt disponibile
function liniileCosului(req) {
  const linii = citesteCos(req.session.cos || {});
  const cos = {};
  for (const linie of linii) {
    cos[linie.eveniment.id] = linie.cantitate;
  }
  req.session.cos = cos;
  return linii;
}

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

// verific si pe server, pentru ca validarea din browser se poate ocoli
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
  // completez ce stiu din cont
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

  // daca totalul s-a schimbat intre timp, clientul trebuie sa il confirme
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
    throw eroare;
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
