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

const DOSAR = import.meta.dirname;
const LUNI = ["ian", "feb", "mar", "apr", "mai", "iun", "iul", "aug", "sep", "oct", "noi", "dec"];

// .env e opțional
const FISIER_ENV = path.join(DOSAR, ".env");
if (existsSync(FISIER_ENV)) {
  process.loadEnvFile(FISIER_ENV);
}
const PE_HOSTING = process.env.NODE_ENV === "production";

// la prima pornire nu există tabele, deci pun datele de test
const tabel = db.prepare("SELECT name FROM sqlite_master WHERE name = 'evenimente'").get();
if (!tabel) {
  populeaza();
}

export const app = express();
app.set("trust proxy", 1); // pe Render, HTTPS se oprește la un proxy din fața aplicației

const sabloane = nunjucks.configure(path.join(DOSAR, "templates"), {
  express: app,
  autoescape: true, // protecție XSS
  noCache: !PE_HOSTING,
});

// datele arată așa: 2027-02-05 19:00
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

app.use("/static", express.static(path.join(DOSAR, "static")));

// sesiunile stau în memorie, deci se pierd la repornire
app.use(session({
  name: "session",
  secret: process.env.SECRET_KEY || randomBytes(32).toString("hex"),
  resave: false,
  saveUninitialized: false,
  // sameSite: protecție CSRF
  cookie: { httpOnly: true, sameSite: "lax", secure: PE_HOSTING },
}));

// mesajele stau în sesiune până la următoarea pagină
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
  res.locals.mesaje = () => {
    const mesaje = req.session.mesaje || [];
    delete req.session.mesaje;
    return mesaje;
  };
  next();
});

// după mesaje, ca pagina de eroare să le poată afișa
app.use(express.urlencoded({ extended: false }));

// res.locals se vede în toate șabloanele
app.use((req, res, next) => {
  if (!req.body) req.body = {}; // la GET nu există formular
  res.locals.formular = req.body;
  res.locals.cale = req.path.replace(/\/$/, "");
  res.locals.categorii = db.prepare("SELECT * FROM categorii ORDER BY id").all();

  const utilizatorId = req.session.utilizatorId || null;
  res.locals.utilizator = db.prepare("SELECT * FROM utilizatori WHERE id = ?").get(utilizatorId);

  const cos = req.session.cos || {};
  res.locals.bucatiInCos = 0;
  for (const id in cos) {
    res.locals.bucatiInCos += cos[id];
  }
  next();
});

app.use(magazin);
app.use(cont);
app.use("/admin", admin);

// nicio rută nu s-a potrivit
app.use((req, res) => {
  res.status(404).render("eroare.html", { mesaj: "Pagina căutată nu există." });
});

// Express știe că e pentru erori după cei 4 parametri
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
