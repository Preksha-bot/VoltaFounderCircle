/**
 * How the network page reads its own address (CONTRACTS section 4; spec 03 R30, R37, R45; spec
 * 07 A1.5).
 */

import { describe, expect, it } from 'vitest';

import { readNetworkPageRequest } from '@/app/(os)/network/network-page-request';

describe('readNetworkPageRequest', () => {
  it('opens "How can I help?" when the address names no tab', () => {
    expect(readNetworkPageRequest({})).toEqual({
      tab: 'help',
      query: null,
      topicId: null,
      returnTo: '/network',
    });
  });

  it('opens each of the three tabs by its word', () => {
    expect(readNetworkPageRequest({ tab: 'help' }).tab).toBe('help');
    expect(readNetworkPageRequest({ tab: 'find' }).tab).toBe('find');
    expect(readNetworkPageRequest({ tab: 'directory' }).tab).toBe('directory');
  });

  it('opens "How can I help?" for a tab word it does not know', () => {
    for (const word of ['founders', 'FIND', '', 'toString', '__proto__']) {
      expect(readNetworkPageRequest({ tab: word })).toMatchObject({
        tab: 'help',
        returnTo: '/network',
      });
    }
  });

  it('takes the first value of a parameter that was given twice', () => {
    const request = readNetworkPageRequest({ tab: ['directory', 'find'] });

    expect(request.tab).toBe('directory');
  });

  it('reads the topic and the search words for Find help', () => {
    const request = readNetworkPageRequest({ tab: 'find', topic: 'pricing', q: '  procurement ' });

    expect(request).toEqual({
      tab: 'find',
      query: 'procurement',
      topicId: 'pricing',
      returnTo: '/network?tab=find&q=procurement&topic=pricing',
    });
  });

  it('opens Find help with nothing pre-set when the address carries nothing', () => {
    expect(readNetworkPageRequest({ tab: 'find', q: '   ', topic: '' })).toEqual({
      tab: 'find',
      query: null,
      topicId: null,
      returnTo: '/network?tab=find',
    });
  });

  it('ignores a topic and search words on the other two tabs', () => {
    const onTheBoard = readNetworkPageRequest({ topic: 'pricing', q: 'procurement' });
    const onTheDirectory = readNetworkPageRequest({ tab: 'directory', topic: 'pricing' });

    expect(onTheBoard).toMatchObject({ tab: 'help', query: null, topicId: null });
    expect(onTheBoard.returnTo).toBe('/network');
    expect(onTheDirectory).toMatchObject({ query: null, topicId: null });
    expect(onTheDirectory.returnTo).toBe('/network?tab=directory');
  });

  it('passes a topic on as given: the service checks it against the topic list', () => {
    const request = readNetworkPageRequest({ tab: 'find', topic: "Sales' or 1=1 --" });

    expect(request.topicId).toBe("Sales' or 1=1 --");
  });

  it('writes its own address so that it stays a path on this site, whatever was typed', () => {
    const request = readNetworkPageRequest({
      tab: 'find',
      q: 'a&b=c #d',
      topic: '//elsewhere.example',
      next: 'https://elsewhere.example',
    });

    expect(request.returnTo).toBe(
      '/network?tab=find&q=a%26b%3Dc+%23d&topic=%2F%2Felsewhere.example',
    );
  });
});
