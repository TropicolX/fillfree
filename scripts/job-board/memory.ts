/**
 * The most memory this process has taken, to say once it's done. A machine has only so much for a
 * reader (`.github/workflows/jobs.yml`), and what they keep grows with the board.
 */
export const memorySaid = (): string =>
  `${(process.resourceUsage().maxRSS / 1024 ** 2).toFixed(1)} GB of memory at most`;
