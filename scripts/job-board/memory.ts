/**
 * The most memory this process has taken, to say once it's done. The readers that run beside each
 * other have a limit each (`.github/workflows/jobs.yml`), and what they keep grows with the board.
 */
export const memorySaid = (): string =>
  `${(process.resourceUsage().maxRSS / 1024 ** 2).toFixed(1)} GB of memory at most`;
