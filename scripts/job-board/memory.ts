/**
 * The most memory this process has taken and how long it has kept processors at work, to say once
 * it's done. A machine has only so much for a reader (`.github/workflows/jobs.yml`), and what they
 * keep grows with the board.
 */
export function memorySaid(): string {
  const { maxRSS, userCPUTime, systemCPUTime } = process.resourceUsage();
  const minutes = (userCPUTime + systemCPUTime) / 60_000_000;
  const memory = `${(maxRSS / 1024 ** 2).toFixed(1)} GB of memory at most`;
  return `${memory}, ${minutes.toFixed(1)} processor minutes`;
}
