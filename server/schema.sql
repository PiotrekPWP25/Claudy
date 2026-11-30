CREATE TABLE IF NOT EXISTS scores (
  grp        TEXT    NOT NULL,           -- kod grupy
  id         TEXT    NOT NULL,           -- losowe id komputera (hex)
  nick       TEXT    NOT NULL,
  day        TEXT    NOT NULL,           -- YYYY-MM-DD (Europe/Warsaw)
  tokens     INTEGER NOT NULL DEFAULT 0, -- input + output tego dnia
  streak     INTEGER,                    -- seria limitów 5h (tylko w wierszu z dzisiejszym dniem)
  best       INTEGER,                    -- rekord serii
  updated_at TEXT    NOT NULL,
  PRIMARY KEY (grp, id, day)
);
