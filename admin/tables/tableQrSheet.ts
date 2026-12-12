/* Opens table QR codes in a new tab:
   "print": A4 sticker sheets, 4 stickers a page with cut lines, and the print window opens by itself
            (choose "Save as PDF" there for a PDF file);
   "view":  one table's QR code shown large, to scan with a phone and check it opens the right table. */
import { orderLinkFor, tableQrSvg } from "./tableQrCodes";

const CAFE_NAME = "Social Crust";
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const STYLES = `
  * { box-sizing: border-box; margin: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; } /* print the sticker colours too */
  body { font-family: "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: #1b2a20; background: #efe9dd; }
  .sticker { display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center;
    background: #fbf6ec; border-radius: 6mm; padding: 7mm 6mm 6mm; }
  .sticker img.logo { width: 16mm; height: 16mm; border-radius: 50%; }
  .sticker .cafe { font-size: 15pt; font-weight: 800; letter-spacing: .02em; margin-top: 1.5mm; }
  .sticker .scan { font-size: 10pt; font-weight: 600; color: #4c6b55; text-transform: uppercase; letter-spacing: .18em; margin-top: 1mm; }
  .sticker .qr { background: #fff; padding: 4mm; border-radius: 3mm; line-height: 0; }
  .sticker .qr svg { width: 100%; height: 100%; }
  .sticker .table { font-size: 24pt; font-weight: 900; letter-spacing: .06em; }
  .sticker .link { font-size: 7pt; color: #6b7a70; word-break: break-all; }

  /* the A4 sheet: 2 × 2 stickers, each inside a dashed cut line */
  @page { size: A4; margin: 0; }
  .page { width: 210mm; height: 297mm; padding: 10mm; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr;
    gap: 0; background: #fff; margin: 0 auto 8mm; page-break-after: always; break-after: page; }
  .page:last-child { page-break-after: auto; break-after: auto; }
  .cell { border: .3mm dashed #b9b2a4; padding: 5mm; display: flex; }
  .cell .sticker { flex: 1; }
  .cell .qr { width: 62mm; height: 62mm; }
  .print-note { font-size: 11pt; text-align: center; padding: 6mm; color: #4c6b55; }
  @media print { body { background: #fff; } .page { margin: 0; } .print-note { display: none; } }

  /* one table, large, to test with a phone */
  .view { min-height: 100vh; display: grid; place-items: center; padding: 24px; }
  .view .sticker { width: min(420px, 100%); gap: 10px; box-shadow: 0 10px 40px rgba(0,0,0,.12); padding: 32px 28px 26px; }
  .view .qr { width: min(300px, 75vw); height: min(300px, 75vw); }
  .view .tip { font-size: 14px; color: #4c6b55; margin-top: 6px; }
  .view button { margin-top: 10px; font: inherit; font-weight: 700; padding: 10px 22px; border-radius: 99px; border: 0; background: #2f4a37; color: #fff; cursor: pointer; }
  @media print { .view { min-height: auto; } .view .tip, .view button { display: none; } .view .sticker { box-shadow: none; } }
`;

async function sticker(table: number, extra = "") {
  const link = orderLinkFor(table);
  return `<div class="sticker">
    <div><img class="logo" src="${esc(`${window.location.origin}/images/logo.png`)}" alt="" />
      <p class="cafe">${CAFE_NAME}</p><p class="scan">Scan to order</p></div>
    <div class="qr" role="img" aria-label="QR code for table ${table}">${await tableQrSvg(table)}</div>
    <div><p class="table">TABLE ${table}</p><p class="link">${esc(link.replace(/^https?:\/\//, ""))}</p></div>${extra}
  </div>`;
}

async function buildPage(tables: number[], mode: "print" | "view") {
  let body: string;
  if (mode === "view") {
    const table = tables[0];
    body = `<main class="view">${await sticker(table, `
      <p class="tip">Scan this with your phone: it should open the menu for Table ${table}.</p>
      <button type="button" onclick="print()">Print this QR</button>`)}</main>`;
  } else {
    const pages: string[] = [];
    for (let i = 0; i < tables.length; i += 4) {
      const cells = await Promise.all(tables.slice(i, i + 4).map(async (t) => `<div class="cell">${await sticker(t)}</div>`));
      pages.push(`<section class="page">${cells.join("")}</section>`);
    }
    body = `<p class="print-note">Choose "Save as PDF" as the printer to keep a PDF. Cut along the dashed lines.</p>${pages.join("")}`;
  }
  const title = mode === "view" ? `Table ${tables[0]} QR` : tables.length === 1 ? `Table ${tables[0]} QR sticker` : `${CAFE_NAME} table QR stickers`;
  // the print window opens by itself once the logo has loaded
  const autoPrint = mode === "print" ? `<script>addEventListener("load", () => setTimeout(print, 300));</script>` : "";
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(title)}</title><style>${STYLES}</style></head><body>${body}${autoPrint}</body></html>`;
}

/* Opens the tab at once (so the browser doesn't block it as a pop-up), then fills it in. Returns false if it was blocked. */
export function openTableQr(tables: number[], mode: "print" | "view") {
  const tab = window.open("about:blank", "_blank");
  if (!tab) return false;
  buildPage(tables, mode).then((html) => {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    tab.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }).catch(() => { tab.document.body.textContent = "We couldn't make the QR code. Please close this tab and try again."; });
  return true;
}
