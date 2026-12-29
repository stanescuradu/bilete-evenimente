// Teste automate pentru coș, comenzi și prețuri (A16). Rulare: npm test
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";

// Baza de date a testelor stă doar în memorie. Trebuie aleasă înainte să se încarce db.js,
// de aceea fișierele magazinului se importă mai jos, cu await import.
process.env.BAZA_DE_DATE = ":memory:";
const { app } = await import("./app.js");
const { db, dataCaText } = await import("./db.js");
const { populeaza } = await import("./populare.js");
const { emailCorect } = await import("./cont.js");
const { EroareComanda, calculeazaTotal, citesteCos, gasesteCupon, gasesteEveniment, plaseazaComanda, pretAnterior,
        schimbaStatus, verificaCupon } = await import("./logica.js");

const CLIENT = { nume: "Ion Test", telefon: "0711111111", email: "ion@test.example",
                 adresa: "Str. Lungă nr. 2, Brașov", livrare: "electronic", plata: "transfer" };

let server;
let adresa;
before(async () => {
  server = app.listen(0); // 0 = orice port liber
  await new Promise((gata) => server.once("listening", gata));
  adresa = `http://localhost:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => populeaza()); // fiecare test pornește de la aceleași date

function stoc(id) {
  return db.prepare("SELECT stoc FROM evenimente WHERE id = ?").get(id).stoc;
}

// Trimite un formular fără să urmeze redirecționarea.
function trimite(cale, formular, cookie = "") {
  return fetch(adresa + cale, {
    method: "POST", body: new URLSearchParams(formular), headers: { cookie }, redirect: "manual",
  });
}

async function cookieDupaAutentificare(email, parola) {
  const raspuns = await trimite("/autentificare", { email, parola });
  return raspuns.headers.get("set-cookie").split(";")[0];
}

test("totalul coșului cu cupon", () => {
  const linii = citesteCos({ 2: 2, 6: 1 }); // 2 x 70 lei + 1 x 45 lei
  const fix = calculeazaTotal(linii, { tip: "fix", valoare: 20 }, 20);
  assert.equal(fix.subtotal, 185);
  assert.equal(fix.total, 185); // reducerea de 20 acoperă livrarea de 20
  const procent = calculeazaTotal(linii, { tip: "procent", valoare: 10 }, 0);
  assert.equal(procent.total, 167); // 18,5 lei se rotunjește la 18
});

test("prețul anterior este minimul din 30 de zile", () => {
  db.exec("DELETE FROM istoric_preturi WHERE eveniment_id = 2");
  // 40 de lei a fost prea demult, deci minimul din ultimele 30 de zile este 80.
  for (const [pret, zile] of [[40, 100], [100, 50], [80, 20], [90, 10], [70, 0]]) {
    const data = new Date();
    data.setDate(data.getDate() - zile);
    db.prepare("INSERT INTO istoric_preturi (eveniment_id, pret, de_la) VALUES (2, ?, ?)").run(pret, dataCaText(data));
  }
  assert.equal(pretAnterior(2), 80);
});

test("comanda scade stocul", () => {
  const inainte = stoc(2);
  plaseazaComanda(1, { 2: 3 }, CLIENT, null);
  assert.equal(stoc(2), inainte - 3);
});

test("nu se poate comanda peste stoc și nu se salvează nimic", () => {
  const comenzi = () => db.prepare("SELECT COUNT(*) AS n FROM comenzi").get().n;
  const inainte = comenzi();
  assert.throws(() => plaseazaComanda(1, { 2: 1, 5: 9 }, CLIENT, null), EroareComanda); // la evenimentul 5 sunt 8 locuri
  assert.equal(stoc(5), 8);
  assert.equal(comenzi(), inainte);
});

test("anularea pune locurile înapoi", () => {
  const inainte = stoc(2);
  const id = plaseazaComanda(1, { 2: 3 }, CLIENT, null);
  schimbaStatus(id, "anulată");
  assert.equal(stoc(2), inainte);
});

test("clientul nu intră în administrare", async () => {
  const cookie = await cookieDupaAutentificare("client@randul7.example", "client1234");
  const raspuns = await fetch(adresa + "/admin", { headers: { cookie } });
  assert.equal(raspuns.status, 403);
});

test("clientul nu vede comanda altcuiva", async () => {
  // Comanda 1 este a clientului de test, iar aici intră administratorul.
  const cookie = await cookieDupaAutentificare("admin@randul7.example", "admin1234");
  const raspuns = await fetch(adresa + "/comanda/1", { headers: { cookie } });
  assert.equal(raspuns.status, 404);
});

test("cuponul expirat sau folosit de prea multe ori este refuzat", () => {
  const bun = gasesteCupon("BUN20");
  assert.equal(verificaCupon(bun), null);
  assert.match(verificaCupon({ ...bun, folosiri: bun.limita }), /numărul maxim/);
  assert.match(verificaCupon(gasesteCupon("EXPIRAT")), /expirat/);
});

test("anularea dă înapoi folosirea cuponului", () => {
  const id = plaseazaComanda(1, { 2: 1 }, CLIENT, "BUN20");
  assert.equal(gasesteCupon("BUN20").folosiri, 1);
  schimbaStatus(id, "anulată");
  assert.equal(gasesteCupon("BUN20").folosiri, 0);
});

// Trimite formularul de editare al evenimentului 5, cu valorile lui actuale și cu schimbările primite.
async function editeazaEvenimentul5(schimbari) {
  const cookie = await cookieDupaAutentificare("admin@randul7.example", "admin1234");
  const eveniment = gasesteEveniment(5);
  const data_eveniment = eveniment.data_eveniment.replace(" ", "T");
  return trimite("/admin/evenimente/5", { ...eveniment, data_eveniment, stoc_vechi: eveniment.stoc, ...schimbari }, cookie);
}

test("editarea unui eveniment salvează titlul nou", async () => {
  await editeazaEvenimentul5({ titlu: "Titlu nou" });
  assert.equal(gasesteEveniment(5).titlu, "Titlu nou");
});

test("editarea nu suprascrie locurile vândute între timp", async () => {
  // Formularul a fost deschis când erau 8 locuri, apoi un client a cumpărat 3.
  plaseazaComanda(1, { 5: 3 }, CLIENT, null);
  await editeazaEvenimentul5({ stoc: 8, stoc_vechi: 8 });
  assert.equal(stoc(5), 5);
});

test("un preț prea mare este refuzat", async () => {
  await editeazaEvenimentul5({ pret: 100001 });
  assert.equal(gasesteEveniment(5).pret, 65);
});

test("căutarea nu ține cont de diacritice și de litere mari", async () => {
  const pagina = await (await fetch(adresa + "/evenimente?q=CERAMICA")).text();
  assert.match(pagina, /Atelier de ceramică/);
  assert.doesNotMatch(pagina, /Jazz la lumina/);
});

test("dacă prețul se schimbă înainte de comandă, clientul confirmă din nou", async () => {
  const cookie = await cookieDupaAutentificare("client@randul7.example", "client1234");
  await trimite("/cos/adauga/2", { cantitate: 1 }, cookie);
  db.exec("UPDATE evenimente SET pret = 100 WHERE id = 2"); // clientul a văzut 70 de lei

  const formular = { ...CLIENT, acord: "da", total_vazut: 70 };
  const refuzata = await trimite("/finalizare", formular, cookie);
  assert.equal(refuzata.status, 200); // rămâne pe pagina de finalizare
  const acceptata = await trimite("/finalizare", { ...formular, total_vazut: 100 }, cookie);
  assert.match(acceptata.headers.get("location"), /^\/comanda\//);
});

test("biletul la un eveniment trecut nu mai este valid", async () => {
  const id = plaseazaComanda(1, { 2: 1 }, CLIENT, null);
  schimbaStatus(id, "confirmată");
  const { cod } = db.prepare("SELECT cod FROM bilete ORDER BY id DESC LIMIT 1").get();
  assert.match(await (await fetch(adresa + "/bilet/" + cod)).text(), /Bilet valid/);

  db.exec("UPDATE evenimente SET data_eveniment = '2020-01-01 19:00' WHERE id = 2");
  assert.match(await (await fetch(adresa + "/bilet/" + cod)).text(), /Biletul nu este valid/);
});

test("adresa de email are nevoie de un domeniu complet", () => {
  assert.equal(emailCorect("ana@exemplu.ro"), true);
  for (const gresit of ["a@.", "a@b.", "ana.ro", "a b@c.ro", "a@b@c.ro"]) {
    assert.equal(emailCorect(gresit), false);
  }
});

test("un formular prea mare primește pagina de eroare a magazinului", async (t) => {
  t.mock.method(console, "error", () => {}); // eroarea este așteptată, nu o mai scriem în terminal
  const raspuns = await trimite("/autentificare", { email: "x".repeat(200000) });
  assert.match(await raspuns.text(), /A apărut o eroare/);
});
