// Czysta logika przeciągania kafelków (testowalna bez telefonu).
// snap: [{ id, y, h }] — położenia kafelków w chwili złapania.

// Na którą pozycję trafi przeciągany kafelek (from = jego pierwotny indeks, dy = przesunięcie palca)
export const computeTargetIndex = (snap, from, dy) => {
  const center = snap[from].y + snap[from].h / 2 + dy;
  let count = 0;
  snap.forEach((s, j) => { if (j !== from && s.y + s.h / 2 < center) count++; });
  return count;
};

// O ile przesunąć kafelek j, żeby zrobić miejsce na przeciągany
export const computeShift = (j, from, to, dragHeight) => {
  if (from === null || from < 0 || j === from) return 0;
  if (from < to && j > from && j <= to) return -dragHeight;
  if (from > to && j >= to && j < from) return dragHeight;
  return 0;
};
