/* Money, dates and downloads shared by the Online orders page and its payouts. */
import { dateFromText } from "../components/DateRangePicker";
import { shortDate } from "../sample-data/sampleCafeHistory";

// payouts have paise, so sums are rounded to them and shown when there are any
export const sum = (amounts: number[]) => Math.round(amounts.reduce((total, amount) => total + amount, 0) * 100) / 100;
export const money = (amount: number) => "₹" + amount.toLocaleString("en-IN", Number.isInteger(amount) ? {} : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const count = (number: number) => `${number} ${number === 1 ? "order" : "orders"}`;
export const dayOf = (date: string) => shortDate(dateFromText(date));
export const daysOf = (from: string, to: string) => (from === to ? dayOf(from) : `${dayOf(from)} to ${dayOf(to)}`);

/* an amount being typed: numbers, one dot and two decimals */
export const cleanAmount = (text: string) => text.replace(/[^\d.]/g, "").replace(/(\..*)\./g, "$1").replace(/(\.\d\d).+/, "$1");
export const readAmount = (text: string) => (text.trim() === "" || text === "." ? null : Number(text));

/* a CSV for Excel. A text that starts like a formula is kept as text */
export function downloadSheet(name: string, header: string[], rows: (string | number)[][]) {
  const quote = (value: string | number) => `"${(typeof value === "string" ? value.replace(/^[=+\-@\t]/, "'$&") : String(value)).replace(/"/g, '""')}"`;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob(["\uFEFF" + [header, ...rows].map((row) => row.map(quote).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  link.download = `social-crust-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}
