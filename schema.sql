-- Databas (Cloudflare D1 / SQLite). Så lite som möjligt sparas.

-- Insamlade annonser. id = "<källa>:<källans id>".
CREATE TABLE IF NOT EXISTS listings (
  id           TEXT PRIMARY KEY,
  source       TEXT NOT NULL,
  dedup_key    TEXT NOT NULL,           -- adress + kvm + hyra, för att slå ihop dubbletter mellan källor
  url          TEXT NOT NULL,
  title        TEXT,
  address      TEXT,
  area         TEXT,
  city         TEXT,
  lat          REAL,
  lng          REAL,
  approx_loc   INTEGER DEFAULT 0,       -- 1 = position ungefärlig (område, inte adress)
  kind         TEXT NOT NULL,           -- hyresratt | student | bostadsratt
  rent         REAL,
  fee          REAL,
  price        REAL,
  sqm          REAL,
  rooms        REAL,
  move_in      TEXT,
  how_to_apply TEXT,
  extra        TEXT,
  sig          TEXT,                    -- signatur för att se om annonsen ändrats
  first_seen   INTEGER NOT NULL,        -- ms sedan 1970
  last_seen    INTEGER NOT NULL,
  active       INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS listings_active ON listings(active, first_seen);
CREATE INDEX IF NOT EXISTS listings_dedup ON listings(dedup_key);

-- Status per källa (för statusvyn och automatisk avstängning).
CREATE TABLE IF NOT EXISTS sources (
  id           TEXT PRIMARY KEY,
  name         TEXT,
  last_run_at  INTEGER,
  last_ok_at   INTEGER,
  last_error   TEXT,
  last_count   INTEGER,
  blocked_runs INTEGER NOT NULL DEFAULT 0, -- blockeringar i rad
  paused_until INTEGER,
  disabled     INTEGER NOT NULL DEFAULT 0  -- 1 = avstängd tills någon slår på den igen
);

-- Bortfiltrerade annonser (rum, korridor, p-plats …) så att filtret kan kontrolleras.
-- Rensas efter 30 dagar.
CREATE TABLE IF NOT EXISTS rejected (
  source     TEXT NOT NULL,
  source_id  TEXT NOT NULL,
  url        TEXT,
  title      TEXT,
  reason     TEXT,
  seen_at    INTEGER NOT NULL,
  PRIMARY KEY (source, source_id)
);

-- Cache för geokodning (Nominatim). lat/lng NULL = sökt utan träff.
CREATE TABLE IF NOT EXISTS geocache (
  query TEXT PRIMARY KEY,
  lat   REAL,
  lng   REAL
);

-- Bevakningar: en per mejladress. Kriterierna sparas som JSON.
CREATE TABLE IF NOT EXISTS watches (
  email        TEXT PRIMARY KEY,
  token        TEXT NOT NULL,           -- hemlig, används i bekräftelse- och avregistreringslänkar
  confirmed    INTEGER NOT NULL DEFAULT 0,
  criteria     TEXT NOT NULL,           -- {lat,lng,radiusKm,minCost,maxCost,maxPrice,minSqm,maxSqm,minRooms,maxRooms,kinds}
  mode         TEXT NOT NULL,           -- instant | daily
  created_at   INTEGER NOT NULL,
  last_digest  INTEGER
);

-- Vilka annonser (dedup_key) som redan skickats till vem.
CREATE TABLE IF NOT EXISTS sent (
  email     TEXT NOT NULL,
  dedup_key TEXT NOT NULL,
  sent_at   INTEGER NOT NULL,
  PRIMARY KEY (email, dedup_key)
);

-- Små uppslag som källmodulerna behöver komma ihåg, t.ex. HomeQ-bolagens namn.
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT
);
