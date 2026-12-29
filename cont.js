// Conturi: înregistrare, autentificare, comenzile mele, bilete.
import bcrypt from "bcryptjs";
import express from "express";
import QRCode from "qrcode";
import { azi, db } from "./db.js";
import { LIVRARE, PLATA, STATUSURI_BILET_VALID, text } from "./logica.js";

export const router = express.Router();

// Verificare simplă: ceva@domeniu.ro. [^\s@]+ înseamnă cel puțin un caracter care nu este spațiu sau @.
export function emailCorect(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function gasesteUtilizator(email) {
  return db.prepare("SELECT * FROM utilizatori WHERE email = ?").get(email);
}

// ---------- Înregistrare și autentificare ----------

// Ține minte în sesiune cine a intrat în cont, apoi trimite clientul la altă pagină.
// Sesiunea primește un număr nou, ca unul vechi, aflat de altcineva, să nu mai fie bun.
function intraInCont(req, res, utilizatorId, pagina) {
  const cos = req.session.cos;
  const cupon = req.session.cupon;
  req.session.regenerate(() => {
    req.session.utilizatorId = utilizatorId;
    req.session.cos = cos;
    req.session.cupon = cupon;
    res.redirect(pagina);
  });
}

router.get("/inregistrare", (req, res) => {
  res.render("inregistrare.html");
});

router.post("/inregistrare", (req, res) => {
  const nume = text(req.body.nume);
  const email = text(req.body.email).toLowerCase();
  const parola = text(req.body.parola);

  const erori = [];
  if (nume.length < 3) {
    erori.push("Scrie numele complet.");
  }
  if (!emailCorect(email)) {
    erori.push("Adresa de email nu este corectă.");
  }
  if (parola.length < 8) {
    erori.push("Parola trebuie să aibă cel puțin 8 caractere.");
  }
  if (gasesteUtilizator(email)) {
    erori.push("Există deja un cont cu acest email.");
  }
  if (erori.length > 0) {
    req.mesajeEroare(erori);
    return res.render("inregistrare.html");
  }

  // Salvăm doar hash-ul parolei, niciodată parola. 10 arată cât de greu este de calculat.
  const hash = bcrypt.hashSync(parola, 10);
  const rezultat = db.prepare("INSERT INTO utilizatori (nume, email, parola_hash) VALUES (?, ?, ?)")
    .run(nume, email, hash);
  intraInCont(req, res, rezultat.lastInsertRowid, "/cos");
});

router.get("/autentificare", (req, res) => {
  res.render("autentificare.html");
});

router.post("/autentificare", (req, res) => {
  const email = text(req.body.email).toLowerCase();
  const parola = text(req.body.parola);

  const utilizator = gasesteUtilizator(email);
  if (!utilizator || !bcrypt.compareSync(parola, utilizator.parola_hash)) {
    req.mesaj("eroare", "Email sau parolă greșită.");
    return res.render("autentificare.html");
  }

  const cos = req.session.cos || {};
  if (Object.keys(cos).length > 0) {
    intraInCont(req, res, utilizator.id, "/cos");
  } else {
    intraInCont(req, res, utilizator.id, "/");
  }
});

router.post("/deconectare", (req, res) => {
  req.session.destroy(() => {
    res.redirect("/");
  });
});

// ---------- Comenzile clientului ----------

function doarCuCont(req, res, next) {
  if (!res.locals.utilizator) return res.redirect("/autentificare");
  next();
}

router.get("/comenzile-mele", doarCuCont, (req, res) => {
  const comenzi = db.prepare("SELECT * FROM comenzi WHERE utilizator_id = ? ORDER BY id DESC")
    .all(res.locals.utilizator.id);
  res.render("comenzile_mele.html", { comenzi });
});

// Confirmarea și detaliile comenzii, plus biletele cu cod QR.
router.get("/comanda/:id", doarCuCont, async (req, res, next) => {
  // Condiția pe utilizator_id oprește un client să vadă comanda altuia.
  const comanda = db.prepare("SELECT * FROM comenzi WHERE id = ? AND utilizator_id = ?")
    .get(req.params.id, res.locals.utilizator.id);
  if (!comanda) return next();
  const produse = db.prepare("SELECT * FROM comanda_produse WHERE comanda_id = ?").all(comanda.id);

  // Biletele apar doar după ce administratorul confirmă comanda.
  let bilete = [];
  if (STATUSURI_BILET_VALID.includes(comanda.status)) {
    bilete = db.prepare(
      `SELECT bilete.cod, evenimente.titlu, evenimente.data_eveniment, evenimente.locatie
       FROM bilete
       JOIN comanda_produse ON comanda_produse.id = bilete.comanda_produse_id
       JOIN evenimente ON evenimente.id = comanda_produse.eveniment_id
       WHERE comanda_produse.comanda_id = ?`
    ).all(comanda.id);

    // Codul QR conține adresa paginii care verifică biletul.
    const site = req.protocol + "://" + req.get("host");
    for (const bilet of bilete) {
      bilet.qr = await QRCode.toDataURL(site + "/bilet/" + bilet.cod);
    }
  }
  res.render("comanda.html", { comanda, produse, bilete, livrare: LIVRARE, plata: PLATA });
});

// Pagina deschisă când se scanează codul QR la intrare.
router.get("/bilet/:cod", (req, res) => {
  const bilet = db.prepare(
    `SELECT evenimente.titlu, evenimente.data_eveniment, evenimente.locatie, comenzi.status
     FROM bilete
     JOIN comanda_produse ON comanda_produse.id = bilete.comanda_produse_id
     JOIN comenzi ON comenzi.id = comanda_produse.comanda_id
     JOIN evenimente ON evenimente.id = comanda_produse.eveniment_id
     WHERE bilete.cod = ?`
  ).get(req.params.cod);

  // Biletul este bun până la sfârșitul zilei în care are loc evenimentul.
  let valid = false;
  if (bilet && STATUSURI_BILET_VALID.includes(bilet.status) && bilet.data_eveniment.slice(0, 10) >= azi()) {
    valid = true;
  }
  res.render("verifica_bilet.html", { bilet, valid });
});
