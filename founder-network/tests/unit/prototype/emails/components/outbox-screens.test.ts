/**
 * PROTOTYPE ONLY. What the outbox page shows, rendered on the server from a plain view
 * (`/prototype/emails`; connection C5; ASSUMPTIONS H1; spec 07 A3.13: "a preview page shows each
 * digest exactly as it would be handed over, footer and stop link included").
 *
 * The rules a rendered page keeps and no service can: an email's HTML body is shown only inside a
 * locked frame and is never part of our own page; its plain-text body is shown as text; its
 * links are real links, so a Confirm page can be opened from here; and "Clear" is there while
 * there is something to clear. The Server Action is replaced: nothing is cleared here.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type {
  OpenedOutboxEmail,
  OutboxEmailSummary,
  OutboxPageView,
} from '@/prototype/emails/types';

import { OutboxPage } from '@/prototype/emails/components/OutboxPage';

vi.mock('@/prototype/emails/actions', () => ({ clearOutboxFromForm: vi.fn() }));

const EMAIL_ID = '3f2b6c1e-8a57-4d0b-9c61-2e7a5b9d4f10';
const OTHER_EMAIL_ID = '0b0e8a5e-3f0e-4c57-9d8e-5a3f6d1c2b7a';
const STOP_LINK = 'http://localhost:4330/email/stop/made-up.token';
/** An HTML body with everything a locked frame must keep from our page. */
const HTML_BODY =
  '<p id="from-the-email">Someone could use your help.</p>' +
  `<a href="${STOP_LINK}">Stop these emails</a>` +
  '<form action="https://elsewhere.example"><button>Confirm</button></form>' +
  "<script>window.top.location = 'https://elsewhere.example'</script>";

const SUMMARY: OutboxEmailSummary = {
  id: EMAIL_ID,
  kind: 'weekly_digest',
  toName: 'Mei Tanaka',
  toAddress: 'mei@brightwater.example',
  subject: 'Your week in the Founders Circle',
  keptAt: new Date('2026-11-17T13:00:00.000Z'),
  isOpen: false,
};

const OTHER_SUMMARY: OutboxEmailSummary = {
  id: OTHER_EMAIL_ID,
  kind: 'staff_flag',
  toName: null,
  toAddress: 'staff@made-up.example',
  subject: 'Founders Circle: 2 things to know about',
  keptAt: new Date('2026-11-18T07:00:00.000Z'),
  isOpen: false,
};

const OPENED: OpenedOutboxEmail = {
  id: EMAIL_ID,
  kind: 'weekly_digest',
  toName: 'Mei Tanaka',
  toAddress: 'mei@brightwater.example',
  fromAddress: 'network@made-up.example',
  subject: 'Your week in the Founders Circle',
  keptAt: new Date('2026-11-17T13:00:00.000Z'),
  textBody: `Someone could use your help.\n<b>Not this time</b>\nStop these emails: ${STOP_LINK}`,
  htmlBody: HTML_BODY,
  headers: [{ name: 'List-Unsubscribe', value: `<${STOP_LINK}/one-click>` }],
  links: [STOP_LINK],
};

function render(view: OutboxPageView): string {
  return renderToStaticMarkup(createElement(OutboxPage, { view }));
}

/** The opening tag of the one frame on the page, or '' when the page has none. */
function frameTagOf(markup: string): string {
  return /<iframe\b[^>]*>/i.exec(markup)?.[0] ?? '';
}

/** What React writes into an attribute or a text node for a piece of raw HTML. */
function escaped(html: string): string {
  return html
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#x27;');
}

/** How many times `part` appears in `markup`. */
function countOf(markup: string, part: string): number {
  return markup.split(part).length - 1;
}

const WITH_ONE_OPEN: OutboxPageView = {
  emails: [OTHER_SUMMARY, { ...SUMMARY, isOpen: true }],
  opened: { kind: 'open', email: OPENED },
};

describe('the outbox page, rendered', () => {
  it('shows an email’s HTML body in a sandboxed frame through srcDoc, with everything switched off', () => {
    const frame = frameTagOf(render(WITH_ONE_OPEN));

    // An empty `sandbox` allows nothing: no script, no form, no way out to our own page.
    expect(frame).toMatch(/\ssandbox=""/);
    expect(frame).not.toMatch(/allow-/);
    expect(frame.toLowerCase()).toContain(`srcdoc="${escaped(HTML_BODY).toLowerCase()}"`);
    expect(frame).not.toMatch(/\ssrc=/);
    expect(frame).toContain('title="HTML body of the email “Your week in the Founders Circle”"');
  });

  it('never writes the HTML body into our own page', () => {
    const markup = render(WITH_ONE_OPEN);
    const outsideTheFrame = markup.replace(frameTagOf(markup), '');

    expect(countOf(markup, '<iframe')).toBe(1);
    // Not "no script at all": React adds one of its own for a form with a Server Action.
    expect(outsideTheFrame).not.toContain('window.top.location');
    expect(outsideTheFrame).not.toContain('id="from-the-email"');
    expect(outsideTheFrame).not.toContain('elsewhere.example');
    // The one form of our own page is "Clear".
    expect(countOf(outsideTheFrame, '<form')).toBe(1);
  });

  it('shows the plain-text body as text: a tag typed into it is not a tag on the page', () => {
    const markup = render(WITH_ONE_OPEN);

    expect(markup).toContain('&lt;b&gt;Not this time&lt;/b&gt;');
    expect(markup).not.toContain('<b>Not this time</b>');
  });

  it('lists the email’s links as real links that open in a new tab, so a Confirm page can be opened', () => {
    const markup = render(WITH_ONE_OPEN);

    expect(markup).toMatch(
      new RegExp(
        `<a [^>]*href="${STOP_LINK.replaceAll('.', '\\.')}" target="_blank" rel="noopener noreferrer">`,
      ),
    );
  });

  it('shows who the email was for, who it was from, and the headers it was handed over with', () => {
    const markup = render(WITH_ONE_OPEN);

    expect(markup).toContain('Mei Tanaka &lt;mei@brightwater.example&gt;');
    expect(markup).toContain('network@made-up.example');
    expect(markup).toContain('List-Unsubscribe');
    expect(markup).toContain(escaped(`<${STOP_LINK}/one-click>`));
  });

  it('says an email has no HTML body, with no frame', () => {
    const markup = render({
      emails: [{ ...SUMMARY, isOpen: true }],
      opened: { kind: 'open', email: { ...OPENED, htmlBody: null } },
    });

    expect(markup).not.toContain('<iframe');
    expect(markup).toContain('This email has no HTML body.');
  });

  it('lists the kept emails in the order given, each a link that opens it on this page', () => {
    const markup = render({ emails: [OTHER_SUMMARY, SUMMARY], opened: { kind: 'none' } });

    expect(markup).toContain('Kept emails (2)');
    expect(markup).toContain(`href="/prototype/emails?email=${OTHER_EMAIL_ID}"`);
    expect(markup).toContain(`href="/prototype/emails?email=${EMAIL_ID}"`);
    expect(markup.indexOf(OTHER_EMAIL_ID)).toBeLessThan(markup.indexOf(EMAIL_ID));
    // An address that is not a person in the OS is shown alone.
    expect(markup).toContain('To staff@made-up.example');
    expect(markup).toContain('To Mei Tanaka &lt;mei@brightwater.example&gt;');
    expect(markup).not.toContain('<iframe');
  });

  it('marks the open email in the list with a word, not by colour alone', () => {
    const markup = render(WITH_ONE_OPEN);

    expect(countOf(markup, 'aria-current="true"')).toBe(1);
    expect(markup).toMatch(/>Open<\/span>/);
  });

  it('offers "Clear" as a button of its own form while the outbox holds an email', () => {
    const markup = render({ emails: [SUMMARY], opened: { kind: 'none' } });

    expect(countOf(markup, '<form')).toBe(1);
    expect(markup).toMatch(/<form [^>]*><button type="submit"[^>]*>Clear<\/button><\/form>/);
  });

  it('has nothing to clear in an empty outbox, and says where an email comes from', () => {
    const markup = render({ emails: [], opened: { kind: 'none' } });

    expect(markup).not.toContain('<form');
    expect(markup).toContain('No emails yet');
    expect(markup).toContain('href="/prototype/controls"');
  });

  it('says so when the address names an email the outbox does not hold', () => {
    const markup = render({ emails: [SUMMARY], opened: { kind: 'not_found' } });

    expect(markup).toContain('That email is not in the outbox. It may have been cleared.');
    expect(markup).not.toContain('<iframe');
  });

  it('renders its own main, with a way back to the Founder OS and to the controls', () => {
    const markup = render({ emails: [], opened: { kind: 'none' } });

    expect(countOf(markup, '<main')).toBe(1);
    expect(countOf(markup, '<h1')).toBe(1);
    expect(markup).toContain('href="/dashboard"');
    expect(markup).toMatch(/<a aria-current="page"[^>]*href="\/prototype\/emails"/);
  });
});
