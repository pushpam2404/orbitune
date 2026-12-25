import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickByName, squashName } from '../../server/musicbrainz.js';
import { pickGenre } from '../../server/itunes.js';

test('squashName keeps non-Latin names apart', () => {
  assert.notEqual(squashName('米津玄師'), squashName('宇多田ヒカル'));
  assert.equal(squashName('Beyoncé'), squashName('Beyonce'));
});

test('pickByName takes a clear match and leaves shared names to the song check', () => {
  const drake = { name: 'Drake', score: 86 };
  assert.equal(pickByName('Drake', [{ name: 'Drake', score: 62 }, drake], 900), drake);
  assert.equal(pickByName('DIVINE', [{ name: 'Divine', score: 80 }, { name: 'DIVINE', score: 68 }], 900), undefined);
  assert.equal(pickByName('King', [{ name: 'King', score: 68 }], 5447), undefined);
  assert.equal(pickByName('Nobody Known', [{ name: 'Nobody', score: 90 }], 1), null);
});

test('pickGenre only counts songs credited to the artist', () => {
  const songs = [
    { artistName: 'AP Dhillon, Gurinder Gill & Intense', trackName: 'Excuses', primaryGenreName: 'Worldwide' },
    { artistName: 'AP Dhillon', trackName: 'Brown Munde', primaryGenreName: 'Punjabi Pop' },
    { artistName: 'Kumar Sanu', trackName: 'Excuses', primaryGenreName: 'Bollywood' }
  ];
  assert.deepEqual(pickGenre('AP Dhillon', songs), ['Punjabi Pop']);
  assert.deepEqual(pickGenre('Nobody', songs), []);
});
