/**
 * Find help's search keeps the address in step with what is typed and picked (F13; spec 03 R45;
 * Preksha, 30 Nov): what it writes, and that a browser refusing the write never stops the
 * typing. No browser runs here, so `window.history` is a stand-in that records or refuses.
 *
 * What the search finds and shows is tested through the panel in `network-page-parts.test.ts`.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

import { EVERY_TOPIC } from '@/features/board/topic-search';

import { keepAddressInStep } from '@/features/board/components/use-find-help-search';

/** Puts a stand-in `window.history` in place and returns its `replaceState`. */
function stubReplaceState(replaceState: () => void): ReturnType<typeof vi.fn> {
  const recorded = vi.fn(replaceState);
  vi.stubGlobal('window', { history: { replaceState: recorded } });
  return recorded;
}

describe('keepAddressInStep', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes the tab, the words typed and the subtopic picked into the address', () => {
    const replaceState = stubReplaceState(() => undefined);

    keepAddressInStep('  price freeze ', {
      topicName: 'Pricing and packaging',
      subtopicId: 'pricing',
    });

    expect(replaceState).toHaveBeenCalledExactlyOnceWith(
      null,
      '',
      '/network?tab=find&q=price+freeze&topic=pricing',
    );
  });

  it('leaves an empty search and "all topics" out of the address', () => {
    const replaceState = stubReplaceState(() => undefined);

    keepAddressInStep('   ', EVERY_TOPIC);

    expect(replaceState).toHaveBeenCalledExactlyOnceWith(null, '', '/network?tab=find');
  });

  it('does not throw when the browser refuses the write, as Safari does past 100 in 30 seconds', () => {
    const replaceState = stubReplaceState(() => {
      throw new DOMException(
        'Attempt to use history.replaceState() more than 100 times per 30 seconds',
        'SecurityError',
      );
    });

    expect(() => keepAddressInStep('price', EVERY_TOPIC)).not.toThrow();
    expect(replaceState).toHaveBeenCalledTimes(1);
  });
});
