/**
 * Hands the browser a file to save, as a download from one of fillfree's own pages. It needs no
 * permission: the file is made in the page and never leaves the computer.
 */
export function saveFile(
  name: string,
  contents: string | Uint8Array,
  type = 'application/json',
): void {
  // Bytes as a copy in a buffer of their own: a Blob doesn't take a view of one that may be shared.
  const part = typeof contents === 'string' ? contents : contents.slice();
  const url = URL.createObjectURL(new Blob([part], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  // In the page for its click, which Firefox needs, then gone.
  document.body.append(link);
  link.click();
  link.remove();
  // After the browser has taken the file: letting go of it at once can stop the download.
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 60_000);
}
