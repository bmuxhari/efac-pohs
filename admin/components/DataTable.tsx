/* A list as a table on tablet and desktop. On a phone each row becomes a small card,
   with the column name written before each value, so nothing scrolls sideways. */
import type { ReactNode } from "react";
import styles from "./DataTable.module.css";

export type DataTableColumn<Row> = {
  key: string;
  header: string;
  render: (row: Row) => ReactNode;
  align?: "start" | "center" | "end";
  isMainColumn?: boolean; // shown as the card title on a phone
  isHiddenOnSmallTablet?: boolean; // left out from 721 to 900 px wide, where the table is tight
};

type DataTableProps<Row> = {
  caption: string; // read out by screen readers
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  emptyMessage: string;
  isRowHighlighted?: (row: Row) => boolean;
};

const ALIGN_CLASS = { start: "", center: styles["data-table-cell-center"], end: styles["data-table-cell-end"] };

export function DataTable<Row>({ caption, columns, rows, rowKey, emptyMessage, isRowHighlighted }: DataTableProps<Row>) {
  if (rows.length === 0) return <p className={styles["data-table-empty-message"]}>{emptyMessage}</p>;
  return (
    <div className={styles["data-table-scroll-area"]}>
      <table className={styles["data-table"]}>
        <caption className="admin-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className={`${ALIGN_CLASS[column.align ?? "start"]} ${column.isHiddenOnSmallTablet ? styles["data-table-cell-small-tablet-hidden"] : ""}`}
              >
                {column.header || <span className="admin-visually-hidden">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} className={isRowHighlighted?.(row) ? styles["data-table-row-highlighted"] : ""}>
              {columns.map((column) => (
                <td
                  key={column.key}
                  data-label={column.header}
                  className={[
                    ALIGN_CLASS[column.align ?? "start"],
                    column.isMainColumn ? styles["data-table-main-cell"] : "",
                    column.header ? "" : styles["data-table-actions-cell"],
                    column.isHiddenOnSmallTablet ? styles["data-table-cell-small-tablet-hidden"] : "",
                  ].join(" ")}
                >
                  {column.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
