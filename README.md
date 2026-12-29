# Rândul 7 – bilete la evenimente locale

Magazin online de bilete la concerte, stand-up, teatru și workshop-uri. Proiect de laborator la Comerț Electronic.

- **Student:** STANESCU RADU GABRIEL, GRUPA 34
- **Tema:** Bilete la evenimente locale
- **Site publicat:** <https://bilete-evenimente.onrender.com>

## Tehnologii

| Rol          | Tehnologie                                                                   |
| ------------ | ---------------------------------------------------------------------------- |
| Limbaj       | JavaScript, în Node.js 24.15 sau mai nou                                     |
| Framework    | Express, cu șabloane Nunjucks                                                |
| Bază de date | SQLite (un singur fișier, `magazin.db`), prin modulul `node:sqlite` din Node |
| Interfață    | HTML și CSS scrise de la zero, puțin JavaScript în browser                   |
| Parole       | hash bcrypt, cu biblioteca bcryptjs                                          |
| Coduri QR    | biblioteca qrcode                                                            |
| Hosting      | Render, planul gratuit                                                       |

## Instalare și rulare locală (Windows)

1. Instalează Node.js, versiunea LTS, de la <https://nodejs.org>.
2. Deschide un terminal în folderul proiectului și rulează, pe rând:

```
npm install
npm start
```

3. Deschide <http://localhost:3000>.

La prima pornire, baza de date se creează singură, cu date de test. Ca să o iei de la zero, oprește magazinul (Ctrl+C) și rulează `npm run populare`. Atenție: comenzile și conturile create între timp se șterg.

Fișierul `.env` este opțional. `.env.example` arată ce poate conține: cheia secretă a sesiunii și portul.

## Conturi și date de test

| Rol           | Email                  | Parolă     |
| ------------- | ---------------------- | ---------- |
| Administrator | admin@randul7.example  | admin1234  |
| Client        | client@randul7.example | client1234 |

Cupoane: `STUDENT10` (10%), `BUN20` (20 de lei), `EXPIRAT` (pentru a vedea mesajul de eroare).
Nu există plată online, deci nu este nevoie de card de test.

## Cerințe implementate

**Nivelul 1:** pagina principală, catalog cu 18 evenimente în 4 categorii, pagina evenimentului, coș, finalizarea comenzii, confirmare, panou de administrare cu parolă, lista comenzilor, bază de date, afișare pe telefon, Git și README.

**Nivelul 2:** conturi cu parole hash-uite (bcrypt), roluri client și administrator, „Comenzile mele”, statusul comenzii, gestionarea stocului, căutare, filtrare și sortare, reduceri calculate din minimul ultimelor 30 de zile, validare pe server, interogări parametrizate și afișare escapată, pagini legale, banner de cookies, linkuri ANPC și SOL, site publicat prin HTTPS.

**Nivelul 3:**

- **A6** – evenimente similare: aceeași categorie, cu prețul cel mai apropiat
- **A8** – coduri de reducere procentuale sau fixe, cu perioadă și limită de folosiri
- **A15** – statistici de vânzări: venituri pe perioadă, grafic pe zile, cele mai vândute evenimente
- **A16** – teste automate: `npm test`

**Specific temei:** locuri limitate la fiecare eveniment și câte un bilet cu cod QR pentru fiecare loc, afișat după confirmarea comenzii.

## Structura codului

| Fișier                  | Ce conține                                               |
| ----------------------- | -------------------------------------------------------- |
| `app.js`                | pornirea aplicației și configurarea                      |
| `magazin.js`            | paginile clientului: catalog, eveniment, coș, finalizare |
| `cont.js`               | înregistrare, autentificare, comenzile mele, bilete      |
| `admin.js`              | panoul de administrare                                   |
| `logica.js`             | regulile magazinului: prețuri, cupoane, comenzi          |
| `db.js`, `schema.sql`   | conexiunea și structura bazei de date                    |
| `populare.js`           | datele de test                                           |
| `teste.js`              | testele automate                                         |
| `templates/`, `static/` | paginile HTML, respectiv stilul, fontul și imaginile     |

## Publicare pe Render

1. Pune proiectul într-un repository GitHub.
2. Creează un cont pe <https://render.com> și alege **New**, apoi **Web Service**, cu repository-ul proiectului.
3. Completează: **Language** Node, **Build Command** `npm install`, **Start Command** `npm start`, **Instance Type** Free.
4. La **Environment Variables** adaugă `NODE_ENV` cu valoarea `production` și `SECRET_KEY` cu un text lung și aleator.

**Limitarea planului gratuit:** după 15 minute fără vizitatori, site-ul adoarme, iar prima deschidere durează aproximativ un minut. La fiecare adormire sau repornire se pierd fișierele create între timp: conturile noi, comenzile, biletele și imaginile încărcate. Magazinul recreează atunci singur datele de test. Pentru un magazin real ar fi nevoie de un disc permanent sau de o bază de date separată.

## Surse și utilizarea AI

- **Claude (Anthropic)** a fost folosit ca asistent AI.
- Biblioteci: Express, express-session, Nunjucks, Multer, bcryptjs, qrcode.
- Font: Bricolage Grotesque, licență SIL Open Font (`static/font/LICENTA-FONT.txt`).
- Firma, locațiile, evenimentele și persoanele sunt fictive.
