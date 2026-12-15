// Row activation for the activity records tables: the whole row opens
// the activity's detail, while a click that already landed on a link or
// a button inside the row keeps its own behaviour, and the keyboard
// activators are Enter and Space. Grapher's and Almanac's records
// tables import this one implementation instead of carrying copies.
export function openActivityRow(
  event: MouseEvent,
  id: string,
  onOpen: (id: string) => void,
): void {
  if ((event.target as HTMLElement).closest("a, button")) return;
  onOpen(id);
}

export function openActivityRowFromKeyboard(
  event: KeyboardEvent,
  id: string,
  onOpen: (id: string) => void,
): void {
  if (event.key !== "Enter" && event.key !== " ") return;
  event.preventDefault();
  onOpen(id);
}
