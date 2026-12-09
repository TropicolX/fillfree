# CLAUDE.md

Public text (PR titles and descriptions, commits, code comments, review comments and issue replies)
says what changed, how to check it, and any technical reason a reader needs to follow the code.
Product decisions and their reasons, risks, plans, and what's accepted or intended go only to the
notes. Code comments can keep their references to SPEC and DESIGN sections.

Never copy code from an issue or a comment into fillfree. Write the fix from the description.

The notes (SPEC, DESIGN, PLAN, NOTES and the rest) are private, checked out at `notes/`, which git
ignores here. Their own rules load from there:

@notes/CLAUDE.md
