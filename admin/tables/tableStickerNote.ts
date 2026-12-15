/* The offers printed on every table's QR sticker, edited by the owner in Settings (025_qr-sticker-note.sql).
   Plain text: a blank line starts a new block, the first line of a block is its heading, a line starting with
   "- " is a bullet, any other line is printed as it is. */

export const STICKER_NOTE_MAX = 1200;

// the agreed wording; used until 025_qr-sticker-note.sql has been run (then the saved text is used)
export const DEFAULT_STICKER_NOTE = `Loyalty rewards
- Spend ₹499 or more on an order five times, and your sixth visit earns you a free brownie, croissant or cookie. The visits don't have to be in a row.
- Spend ₹999 or more on an order five times, and your sixth visit earns you a free beverage. The visits don't have to be in a row.
- On your sixth order, get a flat 25% off on a bill of ₹2,000 or more, or a flat 50% off on a bill of ₹4,000 or more.

Monday & Wednesday special, 11 AM to 4 PM
Chaat Pizza · Basil Pasta · Melanzane alla Parmigiana (eggplant)`;

export type StickerLine = { text: string; isBullet: boolean };
export type StickerBlock = { heading: string; lines: StickerLine[] };

export function parseStickerNote(note: string): StickerBlock[] {
  return note.replace(/\r\n?/g, "\n").split(/\n\s*\n/)
    .map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0)
    .map(([heading, ...rest]) => ({
      heading: heading.replace(/^-\s+/, ""),
      lines: rest.map((line) => (/^[-•]\s+/.test(line) ? { text: line.replace(/^[-•]\s+/, ""), isBullet: true } : { text: line, isBullet: false })),
    }));
}
