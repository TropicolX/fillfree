-- Each name's count over the finished days, folded in once a day (src/fold.ts), so reading the
-- totals sums these and the days not yet folded, not every day since the first report.
CREATE TABLE running (
  name TEXT PRIMARY KEY,
  n INTEGER NOT NULL
) WITHOUT ROWID;

-- The last day folded into running: one row, and none before the first fold.
CREATE TABLE folded (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  through TEXT NOT NULL
);
