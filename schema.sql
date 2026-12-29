-- Structura bazei de date. Preturile sunt in lei intregi, cu TVA inclus.

DROP TABLE IF EXISTS bilete;
DROP TABLE IF EXISTS comanda_produse;
DROP TABLE IF EXISTS comenzi;
DROP TABLE IF EXISTS cupoane;
DROP TABLE IF EXISTS istoric_preturi;
DROP TABLE IF EXISTS evenimente;
DROP TABLE IF EXISTS categorii;
DROP TABLE IF EXISTS utilizatori;

CREATE TABLE utilizatori (
    id          INTEGER PRIMARY KEY,
    nume        TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE,
    parola_hash TEXT NOT NULL,
    rol         TEXT NOT NULL DEFAULT 'client' CHECK (rol IN ('client', 'admin'))
);

CREATE TABLE categorii (
    id   INTEGER PRIMARY KEY,
    nume TEXT NOT NULL UNIQUE
);

-- Un eveniment este "produsul" magazinului, iar stocul inseamna locuri libere.
CREATE TABLE evenimente (
    id             INTEGER PRIMARY KEY,
    categorie_id   INTEGER NOT NULL REFERENCES categorii(id),
    titlu          TEXT NOT NULL,
    descriere      TEXT NOT NULL,
    locatie        TEXT NOT NULL,
    data_eveniment TEXT NOT NULL,               -- 'AAAA-LL-ZZ OO:MM'
    pret           INTEGER NOT NULL CHECK (pret > 0),
    stoc           INTEGER NOT NULL CHECK (stoc >= 0),
    imagine        TEXT NOT NULL,
    evidentiat     INTEGER NOT NULL DEFAULT 0,  -- 1 = apare pe prima pagina
    activ          INTEGER NOT NULL DEFAULT 1,  -- 0 = sters din magazin
    creat_la       TEXT NOT NULL
);

-- Fiecare pret pe care l-a avut un eveniment (pentru regula celor 30 de zile).
CREATE TABLE istoric_preturi (
    id           INTEGER PRIMARY KEY,
    eveniment_id INTEGER NOT NULL REFERENCES evenimente(id),
    pret         INTEGER NOT NULL,
    de_la        TEXT NOT NULL
);

CREATE TABLE cupoane (
    id           INTEGER PRIMARY KEY,
    cod          TEXT NOT NULL UNIQUE,
    tip          TEXT NOT NULL CHECK (tip IN ('procent', 'fix')),
    valoare      INTEGER NOT NULL CHECK (valoare > 0),
    valabil_de   TEXT NOT NULL,                 -- 'AAAA-LL-ZZ'
    valabil_pana TEXT NOT NULL,
    limita       INTEGER NOT NULL,              -- de cate ori poate fi folosit in total
    folosiri     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE comenzi (
    id            INTEGER PRIMARY KEY,
    utilizator_id INTEGER NOT NULL REFERENCES utilizatori(id),
    creata_la     TEXT NOT NULL,
    nume          TEXT NOT NULL,
    telefon       TEXT NOT NULL,
    email         TEXT NOT NULL,
    adresa        TEXT NOT NULL,
    livrare       TEXT NOT NULL,
    plata         TEXT NOT NULL,
    subtotal      INTEGER NOT NULL,
    cod_cupon     TEXT,
    reducere      INTEGER NOT NULL,
    cost_livrare  INTEGER NOT NULL,
    total         INTEGER NOT NULL,
    status        TEXT NOT NULL DEFAULT 'nouă'
);

-- Titlul si pretul sunt copiate, ca o comanda veche sa nu se schimbe
-- cand administratorul modifica evenimentul.
CREATE TABLE comanda_produse (
    id           INTEGER PRIMARY KEY,
    comanda_id   INTEGER NOT NULL REFERENCES comenzi(id),
    eveniment_id INTEGER NOT NULL REFERENCES evenimente(id),
    titlu        TEXT NOT NULL,
    pret         INTEGER NOT NULL,
    cantitate    INTEGER NOT NULL
);

-- Cate un rand pentru fiecare loc cumparat; codul ajunge in QR.
CREATE TABLE bilete (
    id                 INTEGER PRIMARY KEY,
    comanda_produse_id INTEGER NOT NULL REFERENCES comanda_produse(id),
    cod                TEXT NOT NULL UNIQUE
);
