/** Initialen für das Wappen: die ersten Buchstaben der ersten zwei Wörter („FC Lichtblick“ = FL), sonst die ersten zwei Zeichen. */
export const initialen = (name: string): string => {
  const woerter = name.trim().split(/\s+/).filter(Boolean);
  const roh = woerter.length >= 2 ? woerter[0][0] + woerter[1][0] : name.trim().slice(0, 2);
  return roh.toUpperCase();
};
