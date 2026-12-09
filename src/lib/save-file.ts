/**
 * Hands the browser a text file to save, as a download from one of fillfree's own pages. It needs
 * no permission: the file is made in the page and never leaves the computer.
 */
export function saveFile(name: string, text: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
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
