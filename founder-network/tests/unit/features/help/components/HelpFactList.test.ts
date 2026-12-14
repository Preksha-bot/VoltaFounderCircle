/**
 * What a co-founder is shown when one helper sent both a reply and a call offer under the SAME
 * id (ASSUMPTIONS G15; spec 08 S9).
 *
 * Both ids are made in the helper's browser, and nothing stops a request made by hand from
 * reusing one for the reply and the offer on a blocker. The two lines sit in one list, so each
 * list item is keyed by its kind as well as its id (`reply:…`, `call_offer:…`), as the "Help
 * you've given" list already does.
 *
 * A key is not part of the markup, so the keys are read off the elements the component returns.
 */

import { createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { HelpFactList } from '@/features/help/components/HelpFactList';
import type { HelpFact } from '@/features/help/types';

const SHARED_ID = '5c0f6a0e-0000-4000-8000-0000000000c1';
const FACT: HelpFact = {
  id: SHARED_ID,
  helper: {
    personId: '5c0f6a0e-0000-4000-8000-000000000001',
    fullName: 'Mei Tanaka',
    companyName: 'Lumen Health',
  },
  sentAt: new Date('2026-11-18T15:00:00.000Z'),
};

/** The key of every `<li>` under a node, in order, as the component wrote them. */
function listItemKeys(node: ReactNode): string[] {
  if (Array.isArray(node)) {
    const children: readonly ReactNode[] = node;
    return children.flatMap(listItemKeys);
  }
  if (!isValidElement<{ readonly children?: ReactNode }>(node)) return [];
  const own = node.type === 'li' && node.key !== null ? [node.key] : [];
  return [...own, ...listItemKeys(node.props.children)];
}

describe('HelpFactList', () => {
  it('keys a reply and a call offer that share an id apart, by kind', () => {
    const keys = listItemKeys(HelpFactList({ replies: [FACT], callOffers: [FACT] }));

    expect(keys).toEqual([`reply:${SHARED_ID}`, `call_offer:${SHARED_ID}`]);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('shows both lines when a reply and a call offer share an id', () => {
    const markup = renderToStaticMarkup(
      createElement(HelpFactList, { replies: [FACT], callOffers: [FACT] }),
    );

    expect(markup).toMatch(/Mei Tanaka, Lumen Health replied on [^<]*2026\./);
    expect(markup).toMatch(/Mei Tanaka, Lumen Health offered a call on [^<]*2026\./);
    expect(markup.match(/<li/g)).toHaveLength(2);
  });
});
