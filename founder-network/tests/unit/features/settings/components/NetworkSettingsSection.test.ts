/**
 * What the Founders Circle's section of the Settings page shows (connection C9), rendered on the
 * server from a plain view: the address the weekly email links to, the five switches in the
 * positions that are saved, the directory switch where Volta's consent list or the founder's own
 * choice puts it (F6; Laura 20 Nov, L4), the four contact fields, and the been-there list handed
 * to the board feature's own component.
 *
 * The saves themselves are tested against the database in `tests/integration/settings/`. Here
 * the Server Actions and the board feature are replaced, so nothing but this feature's own
 * components is rendered.
 */

import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import type { BeenThereTopic } from '@/features/board';

import { ALL_SWITCHES_ON, DIGEST_SWITCH_NAMES } from '@/features/settings/digest-switches';
import type { NetworkSettingsSectionView } from '@/features/settings/types';

import { NetworkSettingsSection } from '@/features/settings/components/NetworkSettingsSection';

vi.mock('@/features/settings/actions', () => ({
  setDigestSwitchAction: vi.fn(),
  setDirectoryListingAction: vi.fn(),
  updateContactDetailsAction: vi.fn(),
}));

vi.mock('@/features/board', () => ({
  MyBeenThereList: ({ topics }: { topics: readonly BeenThereTopic[] }): ReactElement =>
    createElement(
      'ul',
      { 'data-part': 'been-there' },
      topics.map((entry) => createElement('li', { key: entry.topic.id }, entry.topic.specificName)),
    ),
}));

const BEEN_THERE: readonly BeenThereTopic[] = [
  {
    topic: { id: 'first-customer', broadName: 'Sales', specificName: 'First paying customer' },
    sources: ['solved'],
    since: new Date('2026-10-02T12:00:00.000Z'),
  },
];

/** A founder who has just opened Settings for the first time: the row as the database makes it. */
const FIRST_VISIT: NetworkSettingsSectionView = {
  settings: {
    switches: ALL_SWITCHES_ON,
    contact: {
      email: 'mei@brightwater.example',
      slackMemberId: null,
      bookingUrl: null,
      videoUrl: null,
    },
    directory: { choice: 'none', isOnConsentList: false, isListed: false },
  },
  beenThere: [],
  isSlackLinkAvailable: true,
};

/** The line under the directory switch that says why it is on (F6; Laura 20 Nov, L4). */
const LISTED_BY_CONSENT_LIST_NOTE = "It's on because you said yes on Volta's consent form.";

/** The section's markup with the quotes and apostrophes React escapes turned back into text. */
function render(view: NetworkSettingsSectionView): string {
  return renderToStaticMarkup(createElement(NetworkSettingsSection, { view }))
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&amp;', '&');
}

/** Every `<input>` of the markup, as its own tag text. */
function inputTags(markup: string): string[] {
  return markup.match(/<input[^>]*>/g) ?? [];
}

/** The one `<input>` with the given `name`. Fails the test when there is none. */
function inputNamed(markup: string, name: string): string {
  const tag = inputTags(markup).find((candidate) => candidate.includes(`name="${name}"`));
  if (tag === undefined) throw new Error(`No input named ${name} was rendered.`);
  return tag;
}

function isChecked(tag: string): boolean {
  return /\schecked(=|\s|\/|>)/.test(tag);
}

describe("the Founders Circle's section of the Settings page (C9)", () => {
  it('is the target of /settings#founder-network, under its own title', () => {
    const markup = render(FIRST_VISIT);

    expect(markup).toMatch(/^<section id="founder-network"/);
    expect(markup).toMatch(/<h2[^>]*>Founders Circle<\/h2>/);
  });

  it('shows one switch for the whole email, then one for each of its four parts (E-3)', () => {
    const markup = render(FIRST_VISIT);

    const switchNames = inputTags(markup)
      .filter((tag) => tag.includes('role="switch"'))
      .map((tag) => /name="([^"]+)"/.exec(tag)?.[1]);

    expect(switchNames).toEqual([...DIGEST_SWITCH_NAMES, 'directory']);
  });

  it("names the asks part with the weekly email's own heading, and the directory by its tab's name", () => {
    const markup = render(FIRST_VISIT);

    // Spec 03 B1 and ASSUMPTIONS F5: the two names the drafts give, word for word.
    expect(markup).toContain("A founder is stuck on something you've been through");
    expect(markup).toMatch(/<h3[^>]*>Founder directory<\/h3>/);
    expect(markup).toContain('List me in the Founder directory');
  });

  it('says on each switch what else switching it off stops', () => {
    const markup = render(FIRST_VISIT);

    /** The hint a switch points at with `aria-describedby`, as text. */
    function hintOf(name: string): string {
      const hintId = /aria-describedby="([^"]+)"/.exec(inputNamed(markup, name))?.[1];
      if (hintId === undefined) throw new Error(`The switch ${name} has no hint.`);
      return new RegExp(`<p id="${hintId}"[^>]*>([^<]*)</p>`).exec(markup)?.[1] ?? '';
    }

    // The whole email and the asks part: off also means no asks (spec 06 M11b).
    expect(hintOf('digest')).toContain("won't be asked to help");
    expect(hintOf('asks_part')).toContain('At most 2 a month');
    expect(hintOf('asks_part')).toContain("won't be asked to help");
    // Part 1 also carries "Did you and … talk?" (G10); part 3 also tells a helper that the
    // founder they helped wants to talk (G13).
    expect(hintOf('replies_part')).toContain('whether you talked');
    expect(hintOf('thanks_part')).toContain('wants to talk');
  });

  it('shows every email switch on on a first visit (E-6)', () => {
    const markup = render(FIRST_VISIT);

    for (const name of DIGEST_SWITCH_NAMES) {
      expect(isChecked(inputNamed(markup, name)), name).toBe(true);
    }
  });

  it('starts the directory switch off for a founder who is not on the consent list (F6)', () => {
    const markup = render(FIRST_VISIT);

    expect(isChecked(inputNamed(markup, 'directory'))).toBe(false);
    expect(markup).not.toContain(LISTED_BY_CONSENT_LIST_NOTE);
  });

  it('starts the directory switch on for a founder on the consent list, and says why (F6)', () => {
    const markup = render({
      ...FIRST_VISIT,
      settings: {
        ...FIRST_VISIT.settings,
        directory: { choice: 'none', isOnConsentList: true, isListed: true },
      },
    });

    expect(isChecked(inputNamed(markup, 'directory'))).toBe(true);
    expect(markup).toContain(LISTED_BY_CONSENT_LIST_NOTE);
    expect(markup).toContain('You can switch it off here.');
  });

  it('shows the directory switch as the founder left it, whatever the consent list says (F6)', () => {
    const switchedOff = render({
      ...FIRST_VISIT,
      settings: {
        ...FIRST_VISIT.settings,
        directory: { choice: 'hidden', isOnConsentList: true, isListed: false },
      },
    });
    const switchedOn = render({
      ...FIRST_VISIT,
      settings: {
        ...FIRST_VISIT.settings,
        directory: { choice: 'listed', isOnConsentList: true, isListed: true },
      },
    });

    expect(isChecked(inputNamed(switchedOff, 'directory'))).toBe(false);
    expect(isChecked(inputNamed(switchedOn, 'directory'))).toBe(true);
    // The line is for a switch the founder never touched: their own choice needs no reason.
    expect(switchedOff).not.toContain(LISTED_BY_CONSENT_LIST_NOTE);
    expect(switchedOn).not.toContain(LISTED_BY_CONSENT_LIST_NOTE);
  });

  it('says the directory shows name and company, and nothing about what the company does (P-10)', () => {
    const markup = render(FIRST_VISIT);

    expect(markup).toContain(
      'Shows other founders in the network your name, your photo if you added one, and your company with what it chose to show.',
    );
    expect(markup).not.toContain('what it does');
    expect(markup).not.toContain('what your company does');
    expect(markup).not.toContain('Off until you switch it on');
  });

  it('shows each switch in the position that is saved', () => {
    const markup = render({
      ...FIRST_VISIT,
      settings: {
        ...FIRST_VISIT.settings,
        switches: { ...ALL_SWITCHES_ON, isAsksPartOn: false, isStatusPartOn: false },
        directory: { choice: 'listed', isOnConsentList: false, isListed: true },
      },
    });

    expect(isChecked(inputNamed(markup, 'digest'))).toBe(true);
    expect(isChecked(inputNamed(markup, 'replies_part'))).toBe(true);
    expect(isChecked(inputNamed(markup, 'asks_part'))).toBe(false);
    expect(isChecked(inputNamed(markup, 'thanks_part'))).toBe(true);
    expect(isChecked(inputNamed(markup, 'status_part'))).toBe(false);
    expect(isChecked(inputNamed(markup, 'directory'))).toBe(true);
  });

  it('says the part choices are kept, only while the whole email is off', () => {
    const whileOn = render(FIRST_VISIT);
    const whileOff = render({
      ...FIRST_VISIT,
      settings: {
        ...FIRST_VISIT.settings,
        switches: { ...ALL_SWITCHES_ON, isDigestOn: false },
      },
    });

    expect(whileOn).not.toContain('The weekly email is off.');
    expect(whileOff).toContain('The weekly email is off.');
    expect(isChecked(inputNamed(whileOff, 'replies_part'))).toBe(true);
  });

  it('shows the four contact details as saved, with one Save for all of them', () => {
    const markup = render({
      ...FIRST_VISIT,
      settings: {
        ...FIRST_VISIT.settings,
        contact: {
          email: 'mei@brightwater.example',
          slackMemberId: 'U1H63D8SZ',
          bookingUrl: 'https://cal.example/mei',
          videoUrl: 'https://video.example/mei',
        },
      },
    });

    expect(inputNamed(markup, 'email')).toContain('value="mei@brightwater.example"');
    expect(inputNamed(markup, 'slackMemberId')).toContain('value="U1H63D8SZ"');
    expect(inputNamed(markup, 'bookingUrl')).toContain('value="https://cal.example/mei"');
    expect(inputNamed(markup, 'videoUrl')).toContain('value="https://video.example/mei"');
    expect(markup.match(/<button[^>]*type="submit"/g)).toHaveLength(1);
  });

  it('shows an empty box for a detail the founder has not given', () => {
    const markup = render(FIRST_VISIT);

    for (const name of ['slackMemberId', 'bookingUrl', 'videoUrl']) {
      expect(inputNamed(markup, name), name).toContain('value=""');
    }
  });

  it('says where to find the Slack member ID (G18), and has no phone number field (G17)', () => {
    const markup = render(FIRST_VISIT);

    expect(markup).toContain('"Copy member ID"');
    expect(markup).not.toMatch(/type="tel"/);
    expect(markup.toLowerCase()).not.toContain('phone');
  });

  it("says no Slack button can be shown yet when Volta's workspace ID is not set (G14)", () => {
    const connected = render(FIRST_VISIT);
    const notConnected = render({ ...FIRST_VISIT, isSlackLinkAvailable: false });

    expect(connected).not.toContain("Volta's Slack isn't connected here yet");
    expect(notConnected).toContain("Volta's Slack isn't connected here yet");
  });

  it('gives every control a label of its own', () => {
    const markup = render(FIRST_VISIT);

    const controlIds = inputTags(markup).map((tag) => /\sid="([^"]+)"/.exec(tag)?.[1]);

    expect(controlIds).toHaveLength(10);
    for (const controlId of controlIds) {
      expect(controlId).toBeDefined();
      expect(markup, controlId).toContain(`<label for="${controlId}"`);
    }
  });

  it("hands the founder's been-there list to the board's own list, under its heading (R4)", () => {
    const markup = render({ ...FIRST_VISIT, beenThere: BEEN_THERE });

    expect(markup).toContain("What you've been through");
    expect(markup).toMatch(/<ul data-part="been-there"><li>First paying customer<\/li><\/ul>/);
  });

  it('shows nothing a save reported before the founder has changed anything', () => {
    const markup = render(FIRST_VISIT);

    expect(markup).not.toContain('Saved.');
    expect(markup).not.toContain('role="alert"');
  });
});
