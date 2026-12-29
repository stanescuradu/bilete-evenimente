// Rândul 7 - magazin online de bilete la evenimente locale.
// Pornire: npm start, apoi http://localhost:3000
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import session from "express-session";
import nunjucks from "nunjucks";
import { router as admin } from "./admin.js";
import { router as cont } from "./cont.js";
import { db } from "./db.js";
import { router as magazin } from "./magazin.js";
import { populeaza } from "./populare.js";

const DOSAR = import.meta.dirname; // folderul în care se află app.js
const LUNI = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"];

// Fișierul .env este opțional și conține cheia secretă și portul.
const FISIER_ENV = path.join(DOSAR, ".env");
if (existsSync(FISIER_ENV)) {
  process.loadEnvFile(FISIER_ENV);
}
const PE_HOSTING = process.env.NODE_ENV === "production";

// Prima pornire: baza de date este goală, deci o creăm cu datele de test.
const tabel = db.prepare("SELECT name FROM sqlite_master WHERE name = 'evenimente'").get();
if (!tabel) {
  populeaza();
}

export const app = express();
app.set("trust proxy", 1); // pe hosting, HTTPS se oprește la un server aflat în fața aplicației

// ---------- Șabloanele HTML ----------

const sabloane = nunjucks.configure(path.join(DOSAR, "templates"), {
  express: app,
  autoescape: true, // textul scris de utilizatori nu poate deveni cod HTML
  noCache: !PE_HOSTING,
});

// Filtre folosite în șabloane, de exemplu {{ e.data_eveniment|ora }}.
// Datele din baza de date arată așa: "2027-02-05 19:00"
function zi(text) {
  return Number(text.slice(8, 10));
}
function luna(text) {
  return LUNI[Number(text.slice(5, 7)) - 1];
}
function an(text) {
  return text.slice(0, 4);
}
function ora(text) {
  return text.slice(11, 16);
}
function data(text) {
  return `${zi(text)} ${luna(text)} ${an(text)}, ${ora(text)}`;
}
sabloane.addFilter("zi", zi);
sabloane.addFilter("luna", luna);
sabloane.addFilter("an", an);
sabloane.addFilter("ora", ora);
sabloane.addFilter("data", data);

// ---------- Ce se execută înaintea fiecărei pagini ----------

app.use("/static", express.static(path.join(DOSAR, "static")));

// shortcut: sesiunile stau în memorie și se pierd la repornire; pentru un magazin real, un store în baza de date
app.use(session({
  name: "session",
  secret: process.env.SECRET_KEY || randomBytes(32).toString("hex"), // semnează cookie-ul de sesiune
  resave: false,
  saveUninitialized: false,
  // sameSite: alte site-uri nu pot trimite formulare în numele clientului
  cookie: { httpOnly: true, sameSite: "lax", secure: PE_HOSTING },
}));

// Mesajele („Biletele sunt în coș”) se țin în sesiune până la următoarea pagină afișată.
app.use((req, res, next) => {
  req.mesaj = (tip, text) => {
    const mesaje = req.session.mesaje || [];
    mesaje.push({ tip, text });
    req.session.mesaje = mesaje;
  };
  req.mesajeEroare = (erori) => {
    for (const eroare of erori) {
      req.mesaj("eroare", eroare);
    }
  };
  // Șablonul baza.html cere mesajele cu această funcție, apoi ele se șterg.
  res.locals.mesaje = () => {
    const mesaje = req.session.mesaje || [];
    delete req.session.mesaje;
    return mesaje;
  };
  next();
});

// Pune formularul trimis în req.body. Vine după mesaje, ca pagina de eroare să le poată folosi.
app.use(express.urlencoded({ extended: false }));

// Ce punem în res.locals poate fi folosit în toate șabloanele.
app.use((req, res, next) => {
  if (!req.body) req.body = {}; // paginile deschise simplu nu trimit formular
  res.locals.formular = req.body;
  res.locals.cale = req.path.replace(/\/$/, ""); // fără „/” la final, pentru meniul din administrare
  res.locals.categorii = db.prepare("SELECT * FROM categorii ORDER BY id").all();

  // Contul în care s-a intrat sau undefined.
  const utilizatorId = req.session.utilizatorId || null;
  res.locals.utilizator = db.prepare("SELECT * FROM utilizatori WHERE id = ?").get(utilizatorId);

  const cos = req.session.cos || {};
  res.locals.bucatiInCos = 0;
  for (const id in cos) {
    res.locals.bucatiInCos += cos[id];
  }
  next();
});

// ---------- Paginile ----------

app.use(magazin);
app.use(cont);
app.use("/admin", admin);

// Aici ajung adresele pe care nu le-a recunoscut nicio rută.
app.use((req, res) => {
  res.status(404).render("eroare.html", { mesaj: "Pagina căutată nu există." });
});

// Un middleware cu 4 parametri primește erorile apărute în rute.
app.use((eroare, req, res, next) => {
  if (eroare.code === "LIMIT_FILE_SIZE") {
    return res.status(413).render("eroare.html", { mesaj: "Fișierul este prea mare. Limita este de 5 MB." });
  }
  console.error(eroare);
  res.status(500).render("eroare.html", { mesaj: "A apărut o eroare. Încearcă din nou." });
});

if (import.meta.main) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Magazinul merge la http://localhost:${port}`));
}
