// Panoul de administrare: evenimente, comenzi, cupoane, statistici.
import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import express from "express";
import multer from "multer";
import { acum, azi, db, tranzactie } from "./db.js";
import { LIVRARE, PLATA, STATUSURI, numar, schimbaStatus, text } from "./logica.js";

export const router = express.Router();

const EXTENSII = [".jpg", ".jpeg", ".png", ".webp"];
const MAXIM = 100000; // cel mai mare preț și cel mai mare număr de locuri acceptate

// Se execută înaintea oricărei pagini /admin, deci nu poate fi uitată la una dintre ele.
router.use((req, res, next) => {
  const utilizator = res.locals.utilizator;
  if (!utilizator) {
    return res.redirect("/autentificare");
  }
  if (utilizator.rol !== "admin") {
    return res.status(403).render("eroare.html", { mesaj: "Nu ai acces la această pagină." });
  }
  next();
});

// Citește formularul care conține și un fișier. Vine după verificarea rolului.
const formular = multer({ limits: { fileSize: 5 * 1024 * 1024 } }); // cel mult 5 MB
const citesteImaginea = formular.single("imagine");

// Verifică o zi scrisă ca "2027-02-05". O zi care nu există, ca 31 februarie, nu trece.
function ziCorecta(zi) {
  const data = new Date(zi);
  if (isNaN(data)) return false;
  return data.toISOString().slice(0, 10) === zi;
}

// Verifică data și ora trimise de formular: "2027-02-05T19:00"
function momentCorect(moment) {
  const data = new Date(moment + "Z");
  if (isNaN(data)) return false;
  return data.toISOString().slice(0, 16) === moment;
}

// ---------- Statistici (A15) ----------

router.get("/", (req, res) => {
  let pana = text(req.query.pana);
  let deLa = text(req.query.de_la);
  if (!ziCorecta(pana)) {
    pana = azi();
  }
  if (!ziCorecta(deLa) || deLa > pana) {
    // Dacă perioada lipsește, arătăm ultimele 30 de zile.
    const inceput = new Date(pana);
    inceput.setUTCDate(inceput.getUTCDate() - 29);
    deLa = inceput.toISOString().slice(0, 10);
  }

  // Comenzile anulate nu sunt venituri.
  const peZile = db.prepare(
    `SELECT date(creata_la) AS zi, COUNT(*) AS comenzi, SUM(total) AS venituri
     FROM comenzi
     WHERE status != 'anulată' AND date(creata_la) BETWEEN ? AND ?
     GROUP BY zi ORDER BY zi`
  ).all(deLa, pana);
  const top = db.prepare(
    `SELECT comanda_produse.titlu, SUM(cantitate) AS bilete, SUM(cantitate * pret) AS valoare
     FROM comanda_produse JOIN comenzi ON comenzi.id = comanda_produse.comanda_id
     WHERE status != 'anulată' AND date(creata_la) BETWEEN ? AND ?
     GROUP BY eveniment_id ORDER BY bilete DESC LIMIT 5`
  ).all(deLa, pana);

  let venituri = 0;
  let comenzi = 0;
  let maxim = 1; // cea mai bună zi; bara ei din grafic are 100%
  for (const zi of peZile) {
    venituri += zi.venituri;
    comenzi += zi.comenzi;
    maxim = Math.max(maxim, zi.venituri);
  }
  let medie = 0;
  if (comenzi > 0) {
    medie = Math.round(venituri / comenzi);
  }
  res.render("admin/statistici.html", { venituri, comenzi, medie, peZile, top, maxim, deLa, pana });
});

// ---------- Evenimente ----------

router.get("/evenimente", (req, res) => {
  const evenimente = db.prepare(
    `SELECT evenimente.*, categorii.nume AS categorie
     FROM evenimente JOIN categorii ON categorii.id = evenimente.categorie_id
     WHERE activ = 1 ORDER BY evenimente.id DESC`
  ).all();
  res.render("admin/evenimente.html", { evenimente });
});

// Transformă formularul în valorile care se salvează în baza de date.
function citesteEveniment(date) {
  const eveniment = {
    titlu: text(date.titlu),
    descriere: text(date.descriere),
    locatie: text(date.locatie),
    categorie_id: numar(date.categorie_id),
    pret: numar(date.pret),
    stoc: numar(date.stoc),
    data_eveniment: text(date.data_eveniment),
    evidentiat: 0,
  };
  if (date.evidentiat) {
    eveniment.evidentiat = 1;
  }
  return eveniment;
}

function valideazaEveniment(eveniment) {
  const erori = [];
  if (!eveniment.titlu) {
    erori.push("Completează titlul.");
  }
  if (!eveniment.descriere) {
    erori.push("Completează descrierea.");
  }
  if (!eveniment.locatie) {
    erori.push("Completează locația.");
  }
  const categorie = db.prepare("SELECT id FROM categorii WHERE id = ?").get(eveniment.categorie_id);
  if (!categorie) {
    erori.push("Alege o categorie.");
  }
  if (eveniment.pret === null || eveniment.pret < 1 || eveniment.pret > MAXIM) {
    erori.push(`Prețul trebuie să fie un număr întreg, între 1 și ${MAXIM} de lei.`);
  }
  if (eveniment.stoc === null || eveniment.stoc > MAXIM) {
    erori.push(`Numărul de locuri trebuie să fie un număr întreg, între 0 și ${MAXIM}.`);
  }
  if (!momentCorect(eveniment.data_eveniment)) {
    erori.push("Alege data și ora evenimentului.");
  }
  return erori;
}

// Extensia fișierului încărcat, cu litere mici: ".jpg"
function extensie(fisier) {
  return path.extname(fisier.originalname).toLowerCase();
}

// Salvează imaginea în static/imagini și întoarce numele ei.
function salveazaImaginea(fisier) {
  const nume = randomUUID() + extensie(fisier); // nume generat de noi, nu cel trimis de utilizator
  writeFileSync(path.join(import.meta.dirname, "static", "imagini", nume), fisier.buffer);
  return nume;
}

// Fiecare preț nou ajunge în istoric; de aici se calculează reducerea.
function salveazaPret(evenimentId, pret) {
  db.prepare("INSERT INTO istoric_preturi (eveniment_id, pret, de_la) VALUES (?, ?, ?)")
    .run(evenimentId, pret, acum());
}

router.get("/evenimente/nou", (req, res) => {
  res.render("admin/eveniment.html", { eveniment: {}, evenimentId: null });
});

router.post("/evenimente/nou", citesteImaginea, (req, res) => {
  const e = citesteEveniment(req.body);
  const erori = valideazaEveniment(e);
  if (!req.file || !EXTENSII.includes(extensie(req.file))) {
    erori.push("Încarcă o imagine JPG, PNG sau WEBP.");
  }
  if (erori.length > 0) {
    req.mesajeEroare(erori);
    // Trimitem formularul înapoi, ca administratorul să nu-l completeze din nou.
    return res.render("admin/eveniment.html", { eveniment: req.body, evenimentId: null });
  }

  const imagine = salveazaImaginea(req.file);
  tranzactie(() => {
    const rezultat = db.prepare(
      `INSERT INTO evenimente (titlu, descriere, locatie, categorie_id, pret, stoc, data_eveniment,
                               evidentiat, imagine, creat_la)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(e.titlu, e.descriere, e.locatie, e.categorie_id, e.pret, e.stoc,
          e.data_eveniment.replace("T", " "), e.evidentiat, imagine, acum());
    salveazaPret(rezultat.lastInsertRowid, e.pret);
  });
  req.mesaj("succes", "Evenimentul a fost adăugat.");
  res.redirect("/admin/evenimente");
});

function evenimentActiv(id) {
  return db.prepare("SELECT * FROM evenimente WHERE id = ? AND activ = 1").get(id);
}

router.get("/evenimente/:id", (req, res, next) => {
  const eveniment = evenimentActiv(req.params.id);
  if (!eveniment) return next();
  res.render("admin/eveniment.html", { eveniment, evenimentId: eveniment.id, stocVechi: eveniment.stoc });
});

router.post("/evenimente/:id", citesteImaginea, (req, res, next) => {
  const vechi = evenimentActiv(req.params.id);
  if (!vechi) return next();

  const e = citesteEveniment(req.body);
  const erori = valideazaEveniment(e);
  if (req.file && !EXTENSII.includes(extensie(req.file))) {
    erori.push("Încarcă o imagine JPG, PNG sau WEBP.");
  }
  // stoc_vechi este numărul de locuri de la deschiderea formularului. Dacă între timp s-au vândut bilete,
  // nu salvăm, altfel am pune la loc locurile vândute.
  if (numar(req.body.stoc_vechi) !== vechi.stoc) {
    erori.push(`Între timp s-a schimbat numărul de locuri. Acum sunt ${vechi.stoc}. Verifică și salvează din nou.`);
    req.body.stoc = vechi.stoc;
  }
  if (erori.length > 0) {
    req.mesajeEroare(erori);
    return res.render("admin/eveniment.html", { eveniment: req.body, evenimentId: vechi.id, stocVechi: vechi.stoc });
  }

  // Rămâne imaginea veche dacă nu se încarcă alta.
  let imagine = vechi.imagine;
  if (req.file) {
    imagine = salveazaImaginea(req.file);
  }
  tranzactie(() => {
    db.prepare(
      `UPDATE evenimente
       SET titlu = ?, descriere = ?, locatie = ?, categorie_id = ?, pret = ?, stoc = ?,
           data_eveniment = ?, evidentiat = ?, imagine = ?
       WHERE id = ?`
    ).run(e.titlu, e.descriere, e.locatie, e.categorie_id, e.pret, e.stoc,
          e.data_eveniment.replace("T", " "), e.evidentiat, imagine, vechi.id);
    if (e.pret !== vechi.pret) {
      salveazaPret(vechi.id, e.pret);
    }
  });
  req.mesaj("succes", "Evenimentul a fost salvat.");
  res.redirect("/admin/evenimente");
});

// Evenimentul este doar ascuns, fiindcă poate apărea în comenzi vechi.
router.post("/evenimente/:id/sterge", (req, res) => {
  db.prepare("UPDATE evenimente SET activ = 0 WHERE id = ?").run(req.params.id);
  req.mesaj("succes", "Evenimentul a fost șters din magazin.");
  res.redirect("/admin/evenimente");
});

// ---------- Comenzi ----------

router.get("/comenzi", (req, res) => {
  const comenzi = db.prepare("SELECT * FROM comenzi ORDER BY creata_la DESC, id DESC").all();
  res.render("admin/comenzi.html", { comenzi });
});

router.get("/comenzi/:id", (req, res, next) => {
  const comanda = db.prepare("SELECT * FROM comenzi WHERE id = ?").get(req.params.id);
  if (!comanda) return next();
  const produse = db.prepare("SELECT * FROM comanda_produse WHERE comanda_id = ?").all(comanda.id);
  res.render("admin/comanda.html", { comanda, produse, statusuri: STATUSURI, livrare: LIVRARE, plata: PLATA });
});

router.post("/comenzi/:id", (req, res, next) => {
  const comanda = db.prepare("SELECT id FROM comenzi WHERE id = ?").get(req.params.id);
  if (!comanda) return next();
  const status = text(req.body.status);
  if (!STATUSURI.includes(status)) {
    req.mesaj("eroare", "Status necunoscut.");
  } else if (schimbaStatus(comanda.id, status)) {
    req.mesaj("succes", `Statusul este acum „${status}”.`);
  } else {
    req.mesaj("eroare", "O comandă anulată nu mai poate fi modificată.");
  }
  res.redirect("/admin/comenzi/" + comanda.id);
});

// ---------- Cupoane (A8) ----------

function arataCupoanele(res) {
  const cupoane = db.prepare("SELECT * FROM cupoane ORDER BY id DESC").all();
  res.render("admin/cupoane.html", { cupoane });
}

router.get("/cupoane", (req, res) => {
  arataCupoanele(res);
});

router.post("/cupoane", (req, res) => {
  const cod = text(req.body.cod).toUpperCase();
  const tip = text(req.body.tip);
  const valoare = numar(req.body.valoare);
  const limita = numar(req.body.limita);
  const valabilDe = text(req.body.valabil_de);
  const valabilPana = text(req.body.valabil_pana);

  const erori = [];
  if (!/^[A-Z0-9]+$/.test(cod)) { // doar litere mari și cifre, cel puțin una
    erori.push("Codul trebuie să conțină doar litere și cifre.");
  } else if (db.prepare("SELECT 1 FROM cupoane WHERE cod = ?").get(cod)) {
    erori.push("Există deja un cupon cu acest cod.");
  }
  if (tip !== "procent" && tip !== "fix") {
    erori.push("Alege tipul reducerii.");
  }
  if (valoare < 1 || (tip === "procent" && valoare > 100)) { // un câmp necompletat este null, adică sub 1
    erori.push("Valoarea reducerii nu este corectă.");
  }
  if (limita < 1) {
    erori.push("Limita de folosiri trebuie să fie cel puțin 1.");
  }
  if (!ziCorecta(valabilDe) || !ziCorecta(valabilPana)) {
    erori.push("Alege perioada de valabilitate.");
  } else if (valabilDe > valabilPana) {
    erori.push("Perioada se termină înainte să înceapă.");
  }
  if (erori.length > 0) {
    req.mesajeEroare(erori);
    return arataCupoanele(res);
  }

  db.prepare(
    "INSERT INTO cupoane (cod, tip, valoare, valabil_de, valabil_pana, limita) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(cod, tip, valoare, valabilDe, valabilPana, limita);
  req.mesaj("succes", "Cuponul a fost adăugat.");
  res.redirect("/admin/cupoane");
});

router.post("/cupoane/:id/sterge", (req, res) => {
  db.prepare("DELETE FROM cupoane WHERE id = ?").run(req.params.id);
  req.mesaj("succes", "Cuponul a fost șters.");
  res.redirect("/admin/cupoane");
});
