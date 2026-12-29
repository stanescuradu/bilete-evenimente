// Creează baza de date de la zero și o umple cu date de test.
// Rulare: npm run populare   (ATENȚIE: șterge comenzile și conturile existente)
import { readFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { dataCaText, db, tranzactie } from "./db.js";
import { plaseazaComanda, schimbaStatus } from "./logica.js";

const CATEGORII = ["Concerte", "Stand-up", "Teatru", "Workshop-uri"];

// categorie: 1 = Concerte, 2 = Stand-up, 3 = Teatru, 4 = Workshop-uri
// zile: peste câte zile are loc evenimentul; evidentiat: 1 = apare pe prima pagină
// pretVechi: doar la evenimentele reduse. Ajunge în istoricul prețurilor, de unde se calculează reducerea.
const EVENIMENTE = [
  {
    categorie: 1, titlu: "Noapte rock la Hala Veche", locatie: "Hala Veche, Brașov",
    zile: 38, ora: "20:00", pret: 90, pretVechi: 120, stoc: 180, imagine: "rock.svg", evidentiat: 1,
    descriere: "Trei trupe locale, chitare tari și un sunet pregătit special pentru o hală industrială.\nLocuri în picioare. Accesul se face de la 19:00.",
  },
  {
    categorie: 1, titlu: "Jazz la lumina lămpii", locatie: "Clubul Subsol, Brașov",
    zile: 45, ora: "21:00", pret: 70, stoc: 60, imagine: "jazz.svg", evidentiat: 1,
    descriere: "Un cvartet cântă standarde și piese proprii într-un club mic, cu mese rotunde.\nLocurile la masă se ocupă în ordinea sosirii.",
  },
  {
    categorie: 1, titlu: "Folk sub munte", locatie: "Grădina de Vară, Brașov",
    zile: 152, ora: "18:30", pret: 55, stoc: 220, imagine: "folk.svg", evidentiat: 0,
    descriere: "Seară de folk în aer liber, cu patru cântăreți și povești între piese.\nDacă plouă, concertul se mută în sală.",
  },
  {
    categorie: 1, titlu: "Puls: muzică electronică", locatie: "Hala Veche, Brașov",
    zile: 52, ora: "22:00", pret: 80, stoc: 250, imagine: "electronic.svg", evidentiat: 0,
    descriere: "Set live cu sintetizatoare și proiecții pe pereții halei, până la 3 dimineața.\nAcces permis de la 18 ani.",
  },
  {
    categorie: 1, titlu: "Pian la patru mâini", locatie: "Sala Mică, Brașov",
    zile: 60, ora: "19:00", pret: 65, stoc: 8, imagine: "pian.svg", evidentiat: 1,
    descriere: "Doi pianiști, un singur instrument și un program de la Schubert la muzică de film.\nDurata este de 75 de minute, fără pauză.",
  },
  {
    categorie: 2, titlu: "Glume de luni", locatie: "Clubul Subsol, Brașov",
    zile: 33, ora: "20:00", pret: 45, stoc: 70, imagine: "microfon.svg", evidentiat: 1,
    descriere: "Cinci comedianți testează material nou. Unele glume merg, altele nu, dar tocmai asta e partea bună.\nRecomandat de la 16 ani.",
  },
  {
    categorie: 2, titlu: "Fără filtru: seară de improvizație", locatie: "Teatrul din Pod, Brașov",
    zile: 41, ora: "19:30", pret: 50, stoc: 90, imagine: "improvizatie.svg", evidentiat: 0,
    descriere: "Publicul dă temele, actorii inventează scenele pe loc. Niciun spectacol nu seamănă cu altul.",
  },
  {
    categorie: 2, titlu: "Un ardelean grăbit", locatie: "Sala Mică, Brașov",
    zile: 57, ora: "20:00", pret: 60, stoc: 110, imagine: "ceas.svg", evidentiat: 0,
    descriere: "Spectacol de o oră despre navetă, bunici și răbdare.\nRecomandat de la 14 ani.",
  },
  {
    categorie: 2, titlu: "Open mic: primul tău microfon", locatie: "Clubul Subsol, Brașov",
    zile: 36, ora: "19:00", pret: 20, stoc: 0, imagine: "scaun.svg", evidentiat: 0,
    descriere: "Zece oameni urcă pentru prima dată pe scenă, câte cinci minute fiecare. Publicul cald este obligatoriu.",
  },
  {
    categorie: 3, titlu: "Masca și umbra", locatie: "Teatrul din Pod, Brașov",
    zile: 47, ora: "19:00", pret: 75, stoc: 95, imagine: "masti.svg", evidentiat: 1,
    descriere: "O comedie amară despre doi actori care își schimbă rolurile și nu mai știu să revină.\nDurata este de 100 de minute, cu pauză.",
  },
  {
    categorie: 3, titlu: "Cortina cade la opt", locatie: "Sala Mare, Brașov",
    zile: 64, ora: "20:00", pret: 85, stoc: 160, imagine: "cortina.svg", evidentiat: 0,
    descriere: "Un spectacol polițist în care publicul votează, la pauză, cine este vinovatul.",
  },
  {
    categorie: 3, titlu: "Luna de hârtie", locatie: "Teatrul de Păpuși, Brașov",
    zile: 40, ora: "11:00", pret: 35, pretVechi: 50, stoc: 120, imagine: "luna.svg", evidentiat: 1,
    descriere: "Poveste cu păpuși despre o fetiță care pornește să repare luna.\nPentru copii de la 4 ani, cu un adult însoțitor.",
  },
  {
    categorie: 3, titlu: "Casa cu o singură fereastră", locatie: "Teatrul din Pod, Brașov",
    zile: 71, ora: "19:30", pret: 60, stoc: 80, imagine: "fereastra.svg", evidentiat: 0,
    descriere: "Trei vecini, o fereastră comună și o iarnă lungă. Dramă de cameră, cu publicul așezat în jurul scenei.",
  },
  {
    categorie: 4, titlu: "Atelier de ceramică pentru începători", locatie: "Atelierul Lut, Brașov",
    zile: 44, ora: "10:00", pret: 160, pretVechi: 200, stoc: 12, imagine: "ceramica.svg", evidentiat: 1,
    descriere: "Modelezi prima ta cană la roată. Lutul, uneltele și arderea sunt incluse.\nObiectul se ridică după două săptămâni.",
  },
  {
    categorie: 4, titlu: "Fotografie de oraș", locatie: "Casa Foto, Brașov",
    zile: 50, ora: "09:30", pret: 120, stoc: 15, imagine: "foto.svg", evidentiat: 0,
    descriere: "Două ore de teorie și două ore pe străzi, cu aparatul sau telefonul tău.\nLa final alegem împreună cele mai bune cadre.",
  },
  {
    categorie: 4, titlu: "Gătit de iarnă: supe și pâine", locatie: "Bucătăria Comună, Brașov",
    zile: 37, ora: "17:00", pret: 140, stoc: 10, imagine: "gatit.svg", evidentiat: 0,
    descriere: "Pregătim două supe și o pâine cu maia, apoi le mâncăm împreună.\nAnunță-ne din timp dacă ai alergii.",
  },
  {
    categorie: 4, titlu: "Acuarelă de la zero", locatie: "Atelierul Lut, Brașov",
    zile: 55, ora: "16:00", pret: 95, stoc: 14, imagine: "acuarela.svg", evidentiat: 0,
    descriere: "Înveți cum curge culoarea și pleci acasă cu un peisaj terminat. Materialele sunt incluse.",
  },
  {
    categorie: 4, titlu: "Cafeaua ca la barista", locatie: "Bucătăria Comună, Brașov",
    zile: 62, ora: "11:00", pret: 110, stoc: 12, imagine: "cafea.svg", evidentiat: 0,
    descriere: "Trei metode de preparare, degustare și primul tău desen în spuma de lapte.",
  },
];

// Comenzi din ultimele săptămâni, ca statisticile să aibă ce arăta. Coșul: {id eveniment: cantitate}
const COMENZI = [
  { zile: -24, cos: { 1: 2 }, status: "livrată" },
  { zile: -20, cos: { 6: 3 }, status: "livrată" },
  { zile: -15, cos: { 14: 1, 10: 2 }, status: "confirmată" },
  { zile: -11, cos: { 12: 4 }, status: "confirmată" },
  { zile: -8, cos: { 1: 4 }, status: "confirmată" },
  { zile: -5, cos: { 2: 2 }, status: "anulată" },
  { zile: -2, cos: { 11: 2 }, status: "confirmată" },
  { zile: -1, cos: { 6: 2, 1: 1 }, status: "nouă" },
];
const ANA = {
  nume: "Ana Test", telefon: "0700000000", email: "client@randul7.example",
  adresa: "Str. Florilor nr. 1, Brașov", livrare: "electronic", plata: "transfer",
};

// Data și ora de peste câteva zile; cu minus, de acum câteva zile.
function moment(zile) {
  const data = new Date();
  data.setDate(data.getDate() + zile);
  return dataCaText(data);
}

function ziua(zile) {
  return moment(zile).slice(0, 10);
}

function adaugaUtilizator(nume, email, parola, rol) {
  db.prepare("INSERT INTO utilizatori (nume, email, parola_hash, rol) VALUES (?, ?, ?, ?)")
    .run(nume, email, bcrypt.hashSync(parola, 10), rol);
}

function adaugaPret(evenimentId, pret, deLa) {
  db.prepare("INSERT INTO istoric_preturi (eveniment_id, pret, de_la) VALUES (?, ?, ?)").run(evenimentId, pret, deLa);
}

function adaugaEveniment(e, adaugatLa) {
  const rezultat = db.prepare(
    `INSERT INTO evenimente (categorie_id, titlu, descriere, locatie, data_eveniment, pret,
                             stoc, imagine, evidentiat, creat_la)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(e.categorie, e.titlu, e.descriere, e.locatie, ziua(e.zile) + " " + e.ora, e.pret,
        e.stoc, e.imagine, e.evidentiat, adaugatLa);

  const id = rezultat.lastInsertRowid;
  if (e.pretVechi) {
    adaugaPret(id, e.pretVechi, adaugatLa);
    adaugaPret(id, e.pret, moment(-3)); // redus acum 3 zile
  } else {
    adaugaPret(id, e.pret, adaugatLa);
  }
}

function adaugaCupon(cod, tip, valoare, valabilDe, valabilPana, limita) {
  db.prepare("INSERT INTO cupoane (cod, tip, valoare, valabil_de, valabil_pana, limita) VALUES (?, ?, ?, ?, ?, ?)")
    .run(cod, tip, valoare, valabilDe, valabilPana, limita);
}

export function populeaza() {
  // schema.sql șterge tabelele vechi și le creează din nou.
  db.exec(readFileSync(path.join(import.meta.dirname, "schema.sql"), "utf8"));

  tranzactie(() => {
    adaugaUtilizator("Ana Test", "client@randul7.example", "client1234", "client");
    adaugaUtilizator("Administrator", "admin@randul7.example", "admin1234", "admin");
    for (const nume of CATEGORII) {
      db.prepare("INSERT INTO categorii (nume) VALUES (?)").run(nume);
    }
    for (let i = 0; i < EVENIMENTE.length; i++) {
      adaugaEveniment(EVENIMENTE[i], moment(-60 + i));
    }
    adaugaCupon("STUDENT10", "procent", 10, ziua(-30), ziua(180), 100);
    adaugaCupon("BUN20", "fix", 20, ziua(-30), ziua(180), 50);
    adaugaCupon("EXPIRAT", "procent", 50, ziua(-60), ziua(-1), 100);
  });

  for (const comanda of COMENZI) {
    const id = plaseazaComanda(1, comanda.cos, ANA, null);
    db.prepare("UPDATE comenzi SET creata_la = ? WHERE id = ?").run(moment(comanda.zile), id);
    if (comanda.status !== "nouă") {
      schimbaStatus(id, comanda.status);
    }
  }
}

// Se execută doar când fișierul este pornit direct, nu și când este importat de app.js.
if (import.meta.main) {
  populeaza();
  console.log("Gata. Pornește magazinul cu: npm start");
}
