/*
 * How many queued applications run at once (SPEC 4.9: "It runs 2 applications at a time by
 * default, and the user can choose 1 to 3"). Apart, so Settings can keep it without reading the
 * runner.
 */
export const AT_ONCE = { least: 1, most: 3, usual: 2 } as const;
