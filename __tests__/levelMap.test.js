import fs from 'fs';
import path from 'path';
import { LEVELS } from '../src/levels.js';
import {
  MAP_TILE_CLASSES,
  computeLevelMapProgress,
  formatLevelMapSummary,
  getLevelMapNodePosition,
  renderLevelMap,
  cancelMascotWalk
} from '../src/levelMap.js';
import {
  LEVEL_MAP_LAST_KEY,
  getLevelMapLastLevel,
  saveLevelMapLastLevel
} from '../src/storage.js';

function createMapDom() {
  document.body.innerHTML = `
    <p id="levelMapSummary"></p>
    <div id="levelMapViewport">
      <div id="levelMapTrack">
        <ol id="levelMapList"></ol>
      </div>
    </div>
  `;
  return {
    summary: document.getElementById('levelMapSummary'),
    viewport: document.getElementById('levelMapViewport'),
    track: document.getElementById('levelMapTrack'),
    list: document.getElementById('levelMapList')
  };
}

describe('levelMap.js (#517)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cancelMascotWalk();
    jest.restoreAllMocks();
  });

  describe('computeLevelMapProgress', () => {
    test('new player starts on level 1 with 0 complete', () => {
      const progress = computeLevelMapProgress({
        highestLevel: 0,
        savedProgress: null,
        totalLevels: LEVELS.length
      });
      expect(progress).toEqual({
        currentLevel: 1,
        completedCount: 0,
        allComplete: false,
        totalLevels: LEVELS.length
      });
      expect(formatLevelMapSummary(progress)).toBe(`Level 1 of ${LEVELS.length}. 0 levels complete.`);
    });

    test('saved game uses the saved level', () => {
      const progress = computeLevelMapProgress({
        highestLevel: 4,
        savedProgress: { level: 5 },
        totalLevels: LEVELS.length
      });
      expect(progress).toEqual({
        currentLevel: 5,
        completedCount: 4,
        allComplete: false,
        totalLevels: LEVELS.length
      });
      expect(formatLevelMapSummary(progress)).toBe(`Level 5 of ${LEVELS.length}. 4 levels complete.`);
    });

    test('uses singular "level" when 1 level is complete', () => {
      const progress = computeLevelMapProgress({
        highestLevel: 1,
        savedProgress: null,
        totalLevels: LEVELS.length
      });
      expect(progress.currentLevel).toBe(2);
      expect(formatLevelMapSummary(progress)).toBe(`Level 2 of ${LEVELS.length}. 1 level complete.`);
    });

    test('after all levels are won with no active save, stands on the last circle celebrating', () => {
      const progress = computeLevelMapProgress({
        highestLevel: LEVELS.length,
        savedProgress: null,
        totalLevels: LEVELS.length
      });
      expect(progress).toEqual({
        currentLevel: LEVELS.length,
        completedCount: LEVELS.length,
        allComplete: true,
        totalLevels: LEVELS.length
      });
      expect(formatLevelMapSummary(progress)).toContain(`All ${LEVELS.length} levels complete`);
    });
  });

  describe('renderLevelMap', () => {
    test('renders one circle per level with level 1 first in DOM and climbing bottom to top', () => {
      const dom = createMapDom();
      const progress = computeLevelMapProgress({ highestLevel: 3, savedProgress: { level: 4 }, totalLevels: LEVELS.length });
      const { points } = renderLevelMap(dom, progress, { reducedMotion: true });

      const nodes = Array.from(dom.list.querySelectorAll('li.level-map-node'));
      expect(nodes).toHaveLength(LEVELS.length);
      expect(nodes[0].dataset.level).toBe('1');
      expect(nodes[LEVELS.length - 1].dataset.level).toBe(String(LEVELS.length));

      // Visually bottom-to-top: level 1 has a larger y than the last level.
      expect(points[0].y).toBeGreaterThan(points[LEVELS.length - 1].y);
      const firstPos = getLevelMapNodePosition(1, LEVELS.length);
      const lastPos = getLevelMapNodePosition(LEVELS.length, LEVELS.length);
      expect(firstPos.y).toBeGreaterThan(lastPos.y);

      // Five thin purple stave lines and decorative background glyphs are aria-hidden.
      const stave = dom.track.querySelector('.level-map-stave');
      expect(stave.getAttribute('aria-hidden')).toBe('true');
      expect(stave.querySelectorAll('.level-map-stave-line')).toHaveLength(5);
      expect(dom.track.querySelector('.level-map-decor').getAttribute('aria-hidden')).toBe('true');

      // Won levels cycle through the six tile colours; medal slots exist on every node.
      expect(nodes[0].dataset.state).toBe('won');
      expect(nodes[0].querySelector('.level-map-circle').classList.contains(MAP_TILE_CLASSES[0])).toBe(true);
      expect(nodes[1].querySelector('.level-map-circle').classList.contains(MAP_TILE_CLASSES[1])).toBe(true);
      expect(nodes[2].querySelector('.level-map-circle').classList.contains(MAP_TILE_CLASSES[2])).toBe(true);
      expect(nodes.every((node) => node.querySelector('.level-map-medal-slot') !== null)).toBe(true);

      // Current node has aria-current="step" and readable screen reader text.
      expect(nodes[3].dataset.state).toBe('current');
      expect(nodes[3].getAttribute('aria-current')).toBe('step');
      expect(nodes[3].querySelector('.sr-only').textContent).toBe('Level 4, current level');

      // Locked nodes show a padlock SVG and are non-focusable.
      expect(nodes[4].dataset.state).toBe('locked');
      expect(nodes[4].querySelector('.level-map-lock')).not.toBeNull();
      expect(dom.list.querySelectorAll('button, a, [tabindex]')).toHaveLength(0);
    });

    test('renders the current level as a clickable button when onSelectCurrent is provided', () => {
      const dom = createMapDom();
      const onSelectCurrent = jest.fn();
      const progress = computeLevelMapProgress({ highestLevel: 3, savedProgress: { level: 4 }, totalLevels: LEVELS.length });
      renderLevelMap(dom, progress, { reducedMotion: true, onSelectCurrent });

      const buttons = dom.list.querySelectorAll('button');
      expect(buttons).toHaveLength(1);
      expect(buttons[0].getAttribute('aria-label')).toBe('Level 4, current level. Play level 4');
      buttons[0].click();
      expect(onSelectCurrent).toHaveBeenCalledWith(4);
    });

    test('marks previously completed levels as won when a new saved game is below highestLevel', () => {
      const dom = createMapDom();
      const progress = computeLevelMapProgress({
        highestLevel: 5,
        savedProgress: { level: 2 },
        totalLevels: LEVELS.length
      });
      renderLevelMap(dom, progress, { reducedMotion: true });

      expect(dom.list.querySelector('[data-level="1"]').dataset.state).toBe('won');
      expect(dom.list.querySelector('[data-level="2"]').dataset.state).toBe('current');
      expect(dom.list.querySelector('[data-level="3"]').dataset.state).toBe('won');
      expect(dom.list.querySelector('[data-level="4"]').dataset.state).toBe('won');
      expect(dom.list.querySelector('[data-level="5"]').dataset.state).toBe('won');
      expect(dom.list.querySelector('[data-level="6"]').dataset.state).toBe('locked');
    });

    test('keeps the final celebration circle non-interactive even when onSelectCurrent is provided', () => {
      const dom = createMapDom();
      const onSelectCurrent = jest.fn();
      const progress = computeLevelMapProgress({
        highestLevel: LEVELS.length,
        savedProgress: null,
        totalLevels: LEVELS.length
      });
      renderLevelMap(dom, progress, { reducedMotion: true, onSelectCurrent });

      const lastNode = dom.list.querySelector(`[data-level="${LEVELS.length}"]`);
      expect(lastNode.dataset.celebrating).toBe('true');
      expect(dom.list.querySelectorAll('button, a, [tabindex]')).toHaveLength(0);
    });

    test('resets home-top padding while the level map is active', () => {
      const css = fs.readFileSync(path.resolve(__dirname, '..', 'styles', 'level-map.css'), 'utf8');
      expect(css).toMatch(/\.container\.level-map-active\s+\.home-top\s*\{[^}]*padding:\s*0\s*;/);
    });

    test('shows celebration state on the final circle when all levels are complete', () => {
      const dom = createMapDom();
      const progress = computeLevelMapProgress({
        highestLevel: LEVELS.length,
        savedProgress: null,
        totalLevels: LEVELS.length
      });
      renderLevelMap(dom, progress, { reducedMotion: true });

      const lastNode = dom.list.querySelector(`[data-level="${LEVELS.length}"]`);
      expect(lastNode.dataset.state).toBe('current');
      expect(lastNode.dataset.celebrating).toBe('true');
      expect(lastNode.querySelector('.sr-only').textContent).toContain('all levels complete');
      expect(dom.track.querySelector('.level-map-mascot--celebrating')).not.toBeNull();
    });

    test('walks forward when previousLevel < currentLevel, and opens at the current level without walking under reduced motion', () => {
      const dom = createMapDom();
      const scrollSpy = jest.fn();
      Element.prototype.scrollIntoView = scrollSpy;
      const rafCallbacks = [];
      jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      });
      const progress = computeLevelMapProgress({ highestLevel: 2, savedProgress: { level: 3 }, totalLevels: LEVELS.length });

      renderLevelMap(dom, progress, { previousLevel: 2, reducedMotion: false });
      const mascot = dom.track.querySelector('.level-map-mascot');
      expect(mascot.classList.contains('is-walking')).toBe(true);
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(rafCallbacks.length).toBeGreaterThan(0);

      cancelMascotWalk();
      scrollSpy.mockClear();
      rafCallbacks.length = 0;

      renderLevelMap(dom, progress, { previousLevel: 2, reducedMotion: true });
      const staticMascot = dom.track.querySelector('.level-map-mascot');
      expect(staticMascot.classList.contains('is-walking')).toBe(false);
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrollSpy.mock.contexts[0]).toBe(dom.list.querySelector('[data-level="3"]'));
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'center', behavior: 'auto' });
      expect(rafCallbacks).toHaveLength(0);
    });
  });

  describe('levelMapLast storage key', () => {
    test('saves valid levels, ignores invalid ones, and handles blocked storage', () => {
      expect(LEVEL_MAP_LAST_KEY).toBe('musicalMatchSaga.levelMapLast');
      expect(getLevelMapLastLevel()).toBeNull();
      expect(saveLevelMapLastLevel(5)).toBe(true);
      expect(getLevelMapLastLevel()).toBe(5);
      expect(saveLevelMapLastLevel(0)).toBe(false);
      expect(saveLevelMapLastLevel(LEVELS.length + 1)).toBe(false);
      expect(getLevelMapLastLevel()).toBe(5);

      const getSpy = jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      const setSpy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('blocked');
      });
      try {
        expect(getLevelMapLastLevel()).toBeNull();
        expect(saveLevelMapLastLevel(3)).toBe(false);
      } finally {
        getSpy.mockRestore();
        setSpy.mockRestore();
      }
    });

    test('documents musicalMatchSaga.levelMapLast in privacy.html', () => {
      const privacyHtml = fs.readFileSync(path.resolve(__dirname, '..', 'privacy.html'), 'utf8');
      expect(privacyHtml).toContain('musicalMatchSaga.levelMapLast');
    });
  });
});
