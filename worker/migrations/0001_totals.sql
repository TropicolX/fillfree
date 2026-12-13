-- The day's totals: a count under each name, and nothing else. No report and no address is kept.
CREATE TABLE totals (
  day TEXT NOT NULL,
  name TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (day, name)
) WITHOUT ROWID;
