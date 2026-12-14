CREATE TABLE IF NOT EXISTS scores (
  grp        TEXT    NOT NULL,           -- kod grupy
  id         TEXT    NOT NULL,           -- losowe id komputera (hex)
  nick       TEXT    NOT NULL,
  day        TEXT    NOT NULL,           -- YYYY-MM-DD (Europe/Warsaw)
  tokens     INTEGER NOT NULL DEFAULT 0, -- input + output tego dnia
  streak     INTEGER,                    -- seria limitów 5h (tylko w wierszu z dzisiejszym dniem)
  best       INTEGER,                    -- rekord serii
  updated_at TEXT    NOT NULL,
  fives      INTEGER,                    -- licznik okien 5h wyciśniętych na 80% (tylko w wierszu z dzisiejszym dniem)
  PRIMARY KEY (grp, id, day)
);

CREATE TABLE IF NOT EXISTS devices (
  key        TEXT NOT NULL,              -- osobisty klucz synchronizacji (32 znaki hex)
  device     TEXT NOT NULL,              -- losowe id komputera (hex)
  data       TEXT NOT NULL,              -- JSON: limity, tokeny, rekord, osiągnięcia tego komputera
  updated_at TEXT NOT NULL,
  PRIMARY KEY (key, device)
);
