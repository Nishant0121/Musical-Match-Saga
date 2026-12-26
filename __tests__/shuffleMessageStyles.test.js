import fs from 'fs';
import path from 'path';
import { SHUFFLE_MESSAGE_DURATION_MS } from '../src/constants.js';

const gameCss = fs.readFileSync(path.resolve(__dirname, '../styles/game.css'), 'utf8').replace(/\r\n/g, '\n');

describe('Shuffle message styles (#698)', () => {
  const rule = gameCss.match(/\n\.shuffle-message \{([^}]*)\}/)[1];

  test('the message lets taps through to the tiles', () => {
    expect(rule).toMatch(/pointer-events:\s*none/);
  });

  test('the animation lasts as long as the message is shown', () => {
    expect(rule).toContain(`animation: shuffleMessage ${SHUFFLE_MESSAGE_DURATION_MS / 1000}s`);
  });

  test('the message does not move with reduced motion', () => {
    expect(gameCss).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.shuffle-message \{\s*animation: none;/);
  });
});
