/**
 * A simple read-only table, for the staff dashboard (spec 01, L-3: one dashboard, a view and
 * not a gate).
 *
 * Columns are described once and each says how to draw its cell, so the dashboard passes plain
 * rows. On a narrow screen the table scrolls sideways inside its own frame, which can be
 * focused and scrolled with the keyboard, and the page itself never scrolls sideways.
 *
 * The `cell` functions cannot be handed from the server to the browser as props, so the columns
 * are written in the file that renders the table: a Server Component, or, where the rows change
 * in the browser (the dashboard's search), a Client Component with the columns in its module.
 */

import type { ReactElement, ReactNode } from 'react';

import { classNames } from './class-names';
import styles from './Table.module.css';
import hiddenStyles from './VisuallyHidden.module.css';

/** One column of a {@link Table}. */
export interface TableColumn<Row> {
  /** A stable name for the column, unique within the table. */
  readonly id: string;
  /** The column's header text. */
  readonly header: string;
  /** Returns what to show in this column for a row. */
  readonly cell: (row: Row) => ReactNode;
  /** Which side the column lines up on. Use `end` for numbers. Defaults to `start`. */
  readonly align?: 'start' | 'end';
  /** Mark this column's cells as the header of their row (the name the row is about). */
  readonly isRowHeader?: boolean;
}

/** Props for {@link Table}. */
export interface TableProps<Row> {
  /** What the table shows. Names the table and its scrolling frame for screen readers. */
  readonly caption: string;
  /** Keep the caption for screen readers and hide it from sight, when a heading already says it. */
  readonly captionHidden?: boolean;
  /** The columns, left to right. */
  readonly columns: readonly TableColumn<Row>[];
  /** The rows, top to bottom. */
  readonly rows: readonly Row[];
  /** Returns a stable, unique key for a row, such as its id. */
  readonly rowKey: (row: Row) => string;
  /** What to show in place of the rows when there are none. */
  readonly emptyMessage?: ReactNode;
}

/** Renders a captioned `<table>` inside a frame that scrolls sideways when it must. */
export function Table<Row>({
  caption,
  captionHidden = false,
  columns,
  rows,
  rowKey,
  emptyMessage,
}: TableProps<Row>): ReactElement {
  return (
    // The frame is focusable so that a keyboard user can scroll a table wider than the screen.
    <div className={styles.frame} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table}>
        <caption className={classNames(styles.caption, captionHidden && hiddenStyles.hidden)}>
          {caption}
        </caption>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.id} scope="col" className={styles[column.align ?? 'start']}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => {
                const className = styles[column.align ?? 'start'];
                return column.isRowHeader === true ? (
                  <th key={column.id} scope="row" className={className}>
                    {column.cell(row)}
                  </th>
                ) : (
                  <td key={column.id} className={className}>
                    {column.cell(row)}
                  </td>
                );
              })}
            </tr>
          ))}
          {rows.length === 0 && emptyMessage !== undefined && (
            <tr>
              <td colSpan={columns.length} className={styles.empty}>
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
