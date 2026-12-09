#!/bin/sh
# Fails if a file `.gitignore` leaves out is committed, as `git add -f` can do: the notes' paths,
# `.env`, the build's output and the rest. Run from the repo's root.
set -eu
committed=$(git -c core.excludesFile=/dev/null ls-files --cached --ignored --exclude-standard)
if [ -n "$committed" ]; then
  echo 'Committed, though .gitignore leaves them out:' >&2
  echo "$committed" >&2
  exit 1
fi
