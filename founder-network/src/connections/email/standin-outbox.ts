/**
 * STAND-IN for the Founder OS's email sender (connection C5; ASSUMPTIONS H1, A1).
 *
 * Nothing is sent. Each email is kept in `prototype.outbox`, exactly as it would be handed over
 * (footer, stop link and headers included: spec 07 A3.13), and `/prototype/emails` shows it. No
 * provider is called and no account or key is needed.
 *
 * To swap for the real thing: implement `EmailConnection` over the OS's own sender (`send` hands
 * the message over with its headers; `findRecipient` reads the OS's user record), change the one
 * line in `src/app-context/index.ts`, and delete this file with `prototype.outbox` and the
 * outbox page. Being stand-in code, this file may read the stand-in tables `os.people` and
 * `prototype.outbox` directly (`docs/database.md`, section 11); features never do.
 */

import 'server-only';

import { runAs } from '@/db/actor';
import type { Database } from '@/db/types';

import type {
  EmailConnection,
  EmailKind,
  EmailMessage,
  EmailRecipient,
  EmailSendResult,
} from '../types';

/** STAND-IN ONLY. One email as the outbox keeps it, for the prototype's outbox page. */
export interface OutboxEmail {
  readonly id: string;
  /** `weekly_digest`, `staff_flag` or `staff_weekly_summary`, as the sender was told. */
  readonly kind: string;
  /**
   * Null for an address that is not a person in the OS: the weekly summary sent to the address
   * in the app's settings (I7).
   */
  readonly toPersonId: string | null;
  /** The person's name in the stand-in OS, or null when `toPersonId` is. */
  readonly toName: string | null;
  readonly toAddress: string;
  readonly fromAddress: string;
  readonly subject: string;
  readonly textBody: string;
  readonly htmlBody: string | null;
  readonly headers: Readonly<Record<string, string>>;
  /** When the outbox row was written, on the database's own clock (not the prototype's). */
  readonly keptAt: Date;
}

/** The stand-in sender: the port, plus what the prototype's outbox page needs. */
export interface StandinOutbox extends EmailConnection {
  /** STAND-IN ONLY. Every email kept so far, newest first, optionally of one kind. */
  listOutbox(filter?: { readonly kind?: EmailKind }): Promise<OutboxEmail[]>;
  /** STAND-IN ONLY. Empties the outbox and returns how many emails it held. */
  clearOutbox(): Promise<number>;
}

interface RecipientRow {
  person_id: string;
  full_name: string;
  email: string;
}

/**
 * STAND-IN ONLY. Looks a person's name and address up in the stand-in OS's own table.
 *
 * Exported so the test support's recording sender resolves recipients the same way.
 */
export async function findRecipientInStandinOs(
  db: Database,
  personId: string,
): Promise<EmailRecipient | null> {
  const rows = await runAs(db, { kind: 'service' }, (sql) =>
    sql.query<RecipientRow>(
      `select p.id as person_id, p.full_name, p.email from os.people p where p.id = $1`,
      [personId],
    ),
  );
  const [row] = rows;
  return row === undefined
    ? null
    : { personId: row.person_id, name: row.full_name, address: row.email };
}

interface OutboxRow {
  id: string;
  kind: string;
  to_person_id: string | null;
  to_name: string | null;
  to_address: string;
  from_address: string;
  subject: string;
  text_body: string;
  html_body: string | null;
  headers: Record<string, string>;
  created_at: Date;
}

function toOutboxEmail(row: OutboxRow): OutboxEmail {
  return {
    id: row.id,
    kind: row.kind,
    toPersonId: row.to_person_id,
    toName: row.to_name,
    toAddress: row.to_address,
    fromAddress: row.from_address,
    subject: row.subject,
    textBody: row.text_body,
    htmlBody: row.html_body,
    headers: row.headers,
    keptAt: row.created_at,
  };
}

/** Builds the stand-in sender over the prototype's database. */
export function createStandinOutbox(db: Database): StandinOutbox {
  return {
    findRecipient: (personId) => findRecipientInStandinOs(db, personId),

    async send(message: EmailMessage): Promise<EmailSendResult> {
      await runAs(db, { kind: 'service' }, (sql) =>
        sql.query(
          `insert into prototype.outbox
             (to_person_id, to_address, from_address, subject, text_body, html_body, headers, kind)
           values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
          [
            message.toPersonId,
            message.toAddress,
            message.fromAddress,
            message.subject,
            message.textBody,
            message.htmlBody,
            JSON.stringify(message.headers),
            message.kind,
          ],
        ),
      );
      return { status: 'sent' };
    },

    async listOutbox(filter = {}) {
      const rows = await runAs(db, { kind: 'service' }, (sql) =>
        sql.query<OutboxRow>(
          `select o.id, o.kind, o.to_person_id, p.full_name as to_name, o.to_address,
                  o.from_address, o.subject, o.text_body, o.html_body, o.headers, o.created_at
           from prototype.outbox o
           left join os.people p on p.id = o.to_person_id
           where $1::text is null or o.kind = $1
           order by o.created_at desc, o.id`,
          [filter.kind ?? null],
        ),
      );
      return rows.map(toOutboxEmail);
    },

    async clearOutbox() {
      const rows = await runAs(db, { kind: 'service' }, (sql) =>
        sql.query<{ id: string }>(`delete from prototype.outbox returning id`),
      );
      return rows.length;
    },
  };
}
