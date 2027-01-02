// levelOutcomes.js - Handles win/lose outcomes for levels
import { gameState, isReplayMode, clearSelectedCell } from './gameState.js';
import { LEVELS } from './levels.js';
import { getHighScore, saveHighScore, saveHighestLevel, addLeaderboardEntry, saveLevelBest, getAllLevelMedals } from './storage.js';
import { announce, formatScore, prefersReducedMotion } from './utils.js';
import { reportSaveFailureOnce, clearProgressOrReport, saveLevelStartOrReport } from './saveFailureNotice.js';
import { stopTimer } from './timer.js';
import { openModal } from './modal.js';
import { BOARD_SIZE, INITIAL_LIVES, MOVE_BONUS, TIME_BONUS, TIMER_MODES, WIN_WAVE_DURATION_MS, WIN_WAVE_COLUMN_DELAY_MS, LEVEL_LOSE_PAUSE_MS, REDUCED_MOTION_RESULT_PAUSE_MS, RESULT_SKIP_GRACE_MS, UI_EMOJI_TO_ICON } from './constants.js';
import { calculateMedal, createEmptyMedals, createMedalIcon, getMedalLabel, getNextMedalHint, cleanMedalCounts } from './medals.js';
import { getNewlyUnlockedBackgrounds, formatUnlockedBackgroundNotice } from './backgrounds.js';
import { updateLivesDisplay, updateScoreDisplay, updateTotalScoreDisplay } from './ui.js';
import { recordLevelWin, recordLevelWonStat, evaluateAchievements } from './achievements.js';
import {
    backToMapBtn,
    confirmNextLevelBtn,
    congratsFinalScore,
    congratsLeaderboardRank,
    congratsModal,
    congratsNewBest,
    congratsBackgroundUnlock,
    gameBoard,
    gameOverFinalScore,
    gameOverLeaderboardRank,
    gameOverLevel,
    gameOverModal,
    gameOverNewBest,
    levelBest,
    levelBackgroundUnlock,
    levelLifeBonus,
    levelMedal,
    levelNextMedalHint,
    levelScore,
    livesDisplay,
    newLevelBest,
    nextLevelModal,
    nextLevelTitle,
    restartBackToMapBtn,
    restartHomeBtn,
    restartLevelLives,
    restartLevelReason,
    restartLevelTitle,
    scoreDisplay,
    totalScoreDisplay
} from './domElements.js';

// The Best Score from when the current game started. Best Score is now saved
// after every level won, so by the end of a game it already holds this run's
// score. This lets Game Over and Congratulations still say "New best score!".
let bestScoreAtStart = null;

export function resetBestScoreAtStart() {
    bestScoreAtStart = null;
}

// Bring the baseline back after a reload from the saved game. Old saves
// without the field restore to null, so rememberBestScore() falls back to
// the current best score as before.
export function restoreBestScoreAtStart(value) {
    bestScoreAtStart = Number.isInteger(value) && value >= 0 ? value : null;
}

// Call before saving a score. A new game starts at level 1, and nothing in a
// game changes the saved best before its first level win, so level 1 refreshes it.
function rememberBestScore() {
    if (bestScoreAtStart === null || gameState.level === 1) {
        bestScoreAtStart = getHighScore();
    }
}

// Show the "New best score!" line of a result modal only when a record was set.
function toggleNewBest(line, isNewBest) {
    if (line) { line.classList.toggle('hidden', !isNewBest); }
}

// A finished game is recorded once. A repeated finish for the same game (for
// example a second call for a game that has already ended) must not add the
// entry twice. Winning a level mid-game or losing a level with lives left
// clears this, because a new game cannot finish before one of those happens.
let finishedGameRecorded = false;

export function resetFinishedGameRecorded() {
    finishedGameRecorded = false;
}

function ordinal(rank) {
    const tens = rank % 100;
    if (tens >= 11 && tens <= 13) { return `${rank}th`; }
    switch (rank % 10) {
        case 1: return `${rank}st`;
        case 2: return `${rank}nd`;
        case 3: return `${rank}rd`;
        default: return `${rank}th`;
    }
}

function recordFinishedGame(score, level, completed) {
    if (finishedGameRecorded) { return null; }
    finishedGameRecorded = true;
    // Level starts and Continues track the most generous mode actually played.
    const timerMode = TIMER_MODES[gameState.bestTimerMode] ? gameState.bestTimerMode : gameState.timerMode;
    const medals = cleanMedalCounts(gameState.medals) || createEmptyMedals();
    const { rank, saved } = addLeaderboardEntry({
        score,
        level,
        date: Date.now(),
        timerMode,
        completed,
        medals
    });
    if (!saved) { reportSaveFailureOnce(); }
    return rank;
}

// Show the "3rd best game!" line of a result modal only when the finished
// game made the leaderboard's top 10.
function showLeaderboardRank(line, rank) {
    if (!line) { return; }
    if (rank) {
        line.textContent = `${ordinal(rank)} best game!`;
        line.classList.remove('hidden');
    } else {
        line.classList.add('hidden');
    }
}

const WIN_CELEBRATION_NOTES = ['🎵', '🎶', '🎵', '🎶', '🎼', '🎵', '🎶', '✨'];
const FINAL_CELEBRATION_NOTES = ['🎵', '🎶', '🎼', '✨', '🎉', '🎵', '🎶', '🎺', '🎻', '🎹', '🎶', '🎵', '✨', '🎉'];

function launchWinCelebration(isFinalLevel) {
    if (typeof document === 'undefined' || !document.body || prefersReducedMotion()) { return; }

    const symbols = isFinalLevel ? FINAL_CELEBRATION_NOTES : WIN_CELEBRATION_NOTES;
    const container = document.createElement('div');
    container.className = `win-celebration${isFinalLevel ? ' win-celebration-final' : ''}`;
    container.setAttribute('aria-hidden', 'true');

    const baseDurationMs = isFinalLevel ? 1250 : 1000;
    const stepDelayMs = isFinalLevel ? 35 : 40;
    const totalCleanupMs = baseDurationMs + symbols.length * stepDelayMs + 100;

    symbols.forEach((symbol, index) => {
        const note = document.createElement('span');
        note.className = 'win-celebration-note';
        const iconSrc = UI_EMOJI_TO_ICON[symbol];
        if (iconSrc) {
            const img = document.createElement('img');
            img.className = 'win-celebration-icon';
            img.src = iconSrc;
            img.alt = '';
            note.appendChild(img);
        } else {
            note.textContent = symbol;
        }
        const spread = symbols.length > 1 ? index / (symbols.length - 1) : 0.5;
        const leftPct = (isFinalLevel ? 12 : 20) + spread * (isFinalLevel ? 76 : 60);
        const driftPx = (index % 2 === 0 ? -1 : 1) * (14 + (index % 3) * 10);
        note.style.left = `${leftPct.toFixed(1)}%`;
        note.style.animationDelay = `${index * stepDelayMs}ms`;
        note.style.setProperty('--drift-x', `${driftPx}px`);
        container.appendChild(note);
    });

    document.body.appendChild(container);

    let remaining = symbols.length;
    let timerId = null;
    const cleanup = () => {
        if (timerId !== null) {
            window.clearTimeout(timerId);
            timerId = null;
        }
        container.remove();
    };

    container.addEventListener('animationend', (event) => {
        event.target?.remove?.();
        remaining -= 1;
        if (remaining <= 0) { cleanup(); }
    });

    timerId = window.setTimeout(cleanup, totalCleanupMs);
}

// Calculates points for moves and seconds left without mutating gameState.
function computeWinBonus() {
    const movesLeft = Math.max(0, Number(gameState.movesLeft) || 0);
    // No time bonus when the timer is off. Otherwise divide by the mode's
    // factor so the same share of time left earns the same bonus on Normal
    // and Extra time.
    const timerOff = gameState.timerMode === 'off';
    const timerFactor = (TIMER_MODES[gameState.timerMode] || TIMER_MODES.normal).factor;
    const secondsLeft = timerOff ? 0 : Math.max(0, Number(gameState.timer) || 0);
    const moveBonus = movesLeft * MOVE_BONUS;
    const timeBonus = timerOff ? 0 : (secondsLeft / timerFactor) * TIME_BONUS;
    return { moveBonus, timeBonus, total: moveBonus + timeBonus };
}

// Adds points for moves and seconds left to the score and total score, and updates the display.
function applyWinBonus() {
    const { total } = computeWinBonus();
    gameState.score += total;
    gameState.totalScore += total;

    if (scoreDisplay) { updateScoreDisplay(scoreDisplay, gameState.score); }
    if (totalScoreDisplay) { updateTotalScoreDisplay(totalScoreDisplay, gameState.totalScore); }
}

// Starts the win wave: every tile hops, one column after another. Only a
// temporary transform, so special pieces stay where they are. With reduce
// motion there is no wave at all. Returns a function that clears the wave.
function startWinWave() {
    if (!gameBoard || prefersReducedMotion()) { return () => {}; }
    const cells = Array.from(gameBoard.querySelectorAll('.cell'));
    cells.forEach((cell, index) => {
        cell.style.setProperty('--win-wave-delay', `${(index % BOARD_SIZE) * WIN_WAVE_COLUMN_DELAY_MS}ms`);
        cell.classList.add('win-wave');
    });
    return () => {
        cells.forEach(cell => {
            cell.classList.remove('win-wave');
            cell.style.removeProperty('--win-wave-delay');
        });
    };
}

// Waits before a result dialog opens. A tap, click or key press skips the
// wait, except in the first RESULT_SKIP_GRACE_MS, so the tap that won (or
// lost) the level cannot skip it by accident. Home is not a skip: pressing
// it during the wave or pause opens nothing over the result dialog.
function waitBeforeResultDialog(durationMs, clearWave) {
    return new Promise(resolve => {
        const startedAt = Date.now();
        let finished = false;
        const finish = () => {
            if (finished) { return; }
            finished = true;
            window.clearTimeout(timerId);
            document.removeEventListener('pointerdown', skip);
            document.removeEventListener('keydown', skip);
            clearWave();
            resolve();
        };
        const skip = event => {
            if (Date.now() - startedAt < RESULT_SKIP_GRACE_MS) { return; }
            if (event.target?.closest?.('#homeBtn')) { return; }
            finish();
        };
        const timerId = window.setTimeout(finish, durationMs);
        document.addEventListener('pointerdown', skip);
        document.addEventListener('keydown', skip);
    });
}

// The result is always saved first; only showing the dialog waits. Without
// the celebrate/pause option the dialog opens straight away, as before, so
// Continue on an already-won level and End the Level are unchanged.
async function showResult(showDialog, { celebrate = false, pause = false } = {}) {
    if (!celebrate && !pause) {
        showDialog();
        return;
    }
    const reducedMotion = prefersReducedMotion();
    const durationMs = celebrate
        ? (reducedMotion ? REDUCED_MOTION_RESULT_PAUSE_MS : WIN_WAVE_DURATION_MS)
        : LEVEL_LOSE_PAUSE_MS;
    const sessionId = gameState.sessionId || 0;
    await waitBeforeResultDialog(durationMs, celebrate ? startWinWave() : () => {});
    // Leaving during the wave or pause (for example through the other-tab
    // dialog) invalidates the session: the result is already saved, and its
    // dialog must not open over the menu or a new game.
    if ((gameState.sessionId || 0) !== sessionId) { return; }
    showDialog();
}

function renderWinMedalDetails({ medal, nextHint, lifeGained }) {
    if (levelMedal) {
        const label = getMedalLabel(medal);
        const icon = createMedalIcon(medal, 22);
        levelMedal.replaceChildren();
        levelMedal.className = `level-medal level-medal--${medal}`;
        if (icon) { levelMedal.appendChild(icon); }
        const text = document.createElement('span');
        text.textContent = `${label} medal!`;
        levelMedal.appendChild(text);
    }
    if (levelNextMedalHint) {
        if (nextHint) {
            levelNextMedalHint.textContent = nextHint;
            levelNextMedalHint.classList.remove('hidden');
        } else {
            levelNextMedalHint.textContent = '';
            levelNextMedalHint.classList.add('hidden');
        }
    }
    if (levelLifeBonus) {
        if (lifeGained) {
            levelLifeBonus.innerHTML = '<span aria-hidden="true"><img class="ui-icon" src="images/icons/heart.svg" alt=""></span> +1 life';
            levelLifeBonus.classList.remove('hidden');
        } else {
            levelLifeBonus.textContent = '';
            levelLifeBonus.classList.add('hidden');
        }
    }
}

function renderBackgroundUnlock(element, unlockNotice) {
    if (!element) { return; }
    if (unlockNotice) {
        element.textContent = unlockNotice;
        element.classList.remove('hidden');
    } else {
        element.textContent = '';
        element.classList.add('hidden');
    }
}

export async function handleLevelWin({ celebrate = false } = {}) {
    // Zen sessions have no levels to win and never touch Best Score.
    if (gameState.mode === 'zen') { return; }
    const replay = isReplayMode();
    clearSelectedCell(gameBoard);
    document.querySelector('.combo-word')?.remove();
    gameState.levelComplete = true;
    gameState.timerActive = false;
    stopTimer(gameState);

    const level = gameState.level;
    const levelConfig = LEVELS[level - 1];
    const baseMoves = levelConfig?.moves ?? 0;
    const movesLeft = Math.max(0, Number(gameState.movesLeft) || 0);
    const keepGoingUsed = gameState.keepGoingUsed === true;
    const medal = calculateMedal(baseMoves, movesLeft, { keepGoingUsed });
    const nextHint = getNextMedalHint(medal, baseMoves, movesLeft, { keepGoingUsed });
    const isFinalLevel = level >= LEVELS.length;

    // Replays never touch totalScore, lives, stats, achievements, Best Score,
    // Highest Level, saved progress, or leaderboard — only the level's best
    // score and medal are saved.
    if (replay) {
        const { total: bonus } = computeWinBonus();
        const replayScore = gameState.score + bonus;
        gameState.score = replayScore;
        if (scoreDisplay) { updateScoreDisplay(scoreDisplay, replayScore); }
        const previousMedals = getAllLevelMedals();
        const levelBestResult = saveLevelBest(level, replayScore, medal);
        if (!levelBestResult.saved) { reportSaveFailureOnce(); }
        const unlockNotice = formatUnlockedBackgroundNotice(
            getNewlyUnlockedBackgrounds(previousMedals, getAllLevelMedals())
        );

        await showResult(() => {
            if (nextLevelTitle) {
                nextLevelTitle.textContent = `Level ${level} complete!`;
            }
            renderWinMedalDetails({ medal, nextHint, lifeGained: false });
            renderBackgroundUnlock(levelBackgroundUnlock, unlockNotice);
            if (levelScore) {
                levelScore.textContent = `Score: ${formatScore(replayScore)}`;
                levelScore.classList.remove('hidden');
            }
            if (levelBest) {
                levelBest.textContent = `Level best: ${formatScore(levelBestResult.best)}`;
                levelBest.classList.remove('hidden');
            }
            toggleNewBest(newLevelBest, levelBestResult.isNewBest);
            if (confirmNextLevelBtn) { confirmNextLevelBtn.classList.add('hidden'); }
            if (backToMapBtn) { backToMapBtn.classList.remove('hidden'); }
            if (nextLevelModal) {
                openModal(nextLevelModal, { initialFocus: backToMapBtn || undefined, dismissable: false });
            }
            launchWinCelebration(false);
            const medalLabel = getMedalLabel(medal);
            announce(`Level ${level} complete! ${medalLabel} medal!${nextHint ? ` ${nextHint}.` : ''}${unlockNotice ? ` ${unlockNotice}` : ''} Score: ${formatScore(replayScore)}.${levelBestResult.isNewBest ? ' New level best!' : ''}`);
        }, { celebrate });
        return;
    }

    recordLevelWin(level, gameState.movesLeft);
    recordLevelWonStat();
    evaluateAchievements();
    applyWinBonus();

    const score = gameState.score;
    const previousMedals = getAllLevelMedals();
    const levelBestResult = saveLevelBest(level, score, medal);
    if (!levelBestResult.saved) { reportSaveFailureOnce(); }
    const unlockNotice = formatUnlockedBackgroundNotice(
        getNewlyUnlockedBackgrounds(previousMedals, getAllLevelMedals())
    );

    // Track medals earned in this normal-play run for the leaderboard entry.
    const currentMedals = cleanMedalCounts(gameState.medals) || createEmptyMedals();
    currentMedals[medal] = (currentMedals[medal] || 0) + 1;
    gameState.medals = currentMedals;

    // Gold medal in normal play restores one life, up to INITIAL_LIVES.
    let lifeGained = false;
    if (medal === 'gold' && !isFinalLevel && Number.isFinite(gameState.lives) && gameState.lives < INITIAL_LIVES) {
        gameState.lives += 1;
        lifeGained = true;
        if (livesDisplay) {
            updateLivesDisplay(livesDisplay, gameState.lives, { gained: true });
        }
    }

    // gameState.totalScore is already kept live in sync with each
    // match's score gain (see boardController.js's
    // updateScoreAndObjectives), so it already includes gameState.score.
    // Save the best score after every level won, not only the last. It is
    // saved silently: only the final results announce a new best.
    rememberBestScore();
    if (!saveHighScore(gameState.totalScore).saved) { reportSaveFailureOnce(); }

    if (isFinalLevel) {
        const finalScore = gameState.totalScore;
        gameState.score = 0;

        // The score is already saved, so compare with the best from the start.
        const isNewBest = finalScore > bestScoreAtStart;
        resetBestScoreAtStart();
        if (!saveHighestLevel(LEVELS.length).saved) { reportSaveFailureOnce(); }
        clearProgressOrReport();
        // The game is over, so there is no save for useThisTab() to re-apply.
        gameState.levelEndSave = null;
        const rank = recordFinishedGame(finalScore, LEVELS.length, true);

        await showResult(() => {
            if (congratsFinalScore) {
                congratsFinalScore.textContent = `Total Score: ${formatScore(finalScore)}`;
            }
            toggleNewBest(congratsNewBest, isNewBest);
            showLeaderboardRank(congratsLeaderboardRank, rank);
            renderBackgroundUnlock(congratsBackgroundUnlock, unlockNotice);
            if (congratsModal) {
                openModal(congratsModal, { dismissable: false });
            }
            launchWinCelebration(true);
            announce(`${isNewBest
                ? `Congratulations! You completed all levels. New best score: ${formatScore(finalScore)}!`
                : `Congratulations! You completed all levels with a total score of ${formatScore(finalScore)}.`}${unlockNotice ? ` ${unlockNotice}` : ''}`);
        }, { celebrate });
        return;
    }

    // A level won mid-game is not a finished game, so nothing is recorded;
    // recording is allowed again for the game now in progress.
    resetFinishedGameRecorded();

    // Save before showing the modal, so leaving now resumes the next level.
    // Keep the live state on the completed level until Next Level is pressed.
    if (!saveHighestLevel(level).saved) { reportSaveFailureOnce(); }
    const levelStart = {
        level: level + 1,
        lives: gameState.lives,
        totalScore: gameState.totalScore,
        keepGoingUsed: false,
        bestScoreAtStart,
        medals: { ...currentMedals }
    };
    saveLevelStartOrReport({ ...levelStart, timerMode: gameState.timerMode });
    // Remember what the result dialog saved, so useThisTab() can re-apply it;
    // autoSaveProgress() does nothing once levelComplete is true.
    gameState.levelEndSave = levelStart;

    const updatedLives = gameState.lives;
    await showResult(() => {
        // Show next level modal and ensure Next Level button is visible
        if (nextLevelTitle) {
            nextLevelTitle.textContent = `Level ${level} complete!`;
        }
        renderWinMedalDetails({ medal, nextHint, lifeGained });
        renderBackgroundUnlock(levelBackgroundUnlock, unlockNotice);
        if (levelScore) {
            levelScore.textContent = `Score: ${formatScore(score)}`;
            levelScore.classList.remove('hidden');
        }
        if (levelBest) {
            levelBest.textContent = `Level best: ${formatScore(levelBestResult.best)}`;
            levelBest.classList.remove('hidden');
        }
        toggleNewBest(newLevelBest, levelBestResult.isNewBest);
        if (backToMapBtn) { backToMapBtn.classList.add('hidden'); }
        if (confirmNextLevelBtn) { confirmNextLevelBtn.classList.remove('hidden'); }
        if (nextLevelModal) {
            openModal(nextLevelModal, { initialFocus: confirmNextLevelBtn, dismissable: false });
        }
        launchWinCelebration(false);
        const medalLabel = getMedalLabel(medal);
        const lifeText = lifeGained
            ? ` Plus 1 life, now ${updatedLives} ${updatedLives === 1 ? 'life' : 'lives'}.`
            : '';
        announce(`Level ${level} complete! ${medalLabel} medal!${nextHint ? ` ${nextHint}.` : ''}${lifeText}${unlockNotice ? ` ${unlockNotice}` : ''} Score: ${formatScore(score)}.${levelBestResult.isNewBest ? ' New level best!' : ''} Ready for the next challenge.`);
    }, { celebrate });
}

const LOSS_REASONS = {
    moves: 'You ran out of moves.',
    time: 'You ran out of time.'
};

// Fills in the Level Failed dialog. A replay goes back to the level map
// instead of the home screen, and costs no life.
function renderLevelFailed({ title, reason, lives, replay }) {
    if (restartLevelTitle) { restartLevelTitle.textContent = title; }
    if (restartLevelReason) { restartLevelReason.textContent = reason; }
    if (restartLevelLives) { restartLevelLives.textContent = lives; }
    restartBackToMapBtn?.classList.toggle('hidden', !replay);
    restartHomeBtn?.classList.toggle('hidden', replay);
}

// `reason` is what ended the level: 'moves' or 'time'.
export async function handleLevelLose(restartContainer, restartBtn, nextLevelBtn, { reason = 'moves', pause = false } = {}) {
    // Zen sessions never end on their own and never cost a life.
    if (gameState.mode === 'zen') { return; }
    const replay = isReplayMode();
    clearSelectedCell(gameBoard);
    document.querySelector('.combo-word')?.remove();
    gameState.levelComplete = true;
    gameState.timerActive = false;
    stopTimer(gameState);

    if (replay) {
        gameState.score = 0;
        if (scoreDisplay) { updateScoreDisplay(scoreDisplay, gameState.score, { animate: false }); }
        await showResult(() => {
            renderLevelFailed({ title: 'Replay failed', reason: LOSS_REASONS[reason], lives: 'No life lost', replay: true });
            if (restartBtn) {
                restartBtn.classList.remove('hidden');
            }
            if (nextLevelBtn) {
                nextLevelBtn.classList.add('hidden');
            }
            if (restartContainer) {
                openModal(restartContainer, { initialFocus: restartBtn, dismissable: false });
            }
            announce(`Replay of level ${gameState.level} failed. ${LOSS_REASONS[reason]} No life lost.`);
        }, { pause });
        return;
    }

    evaluateAchievements();

    // Decrement lives and update display
    if (Number.isFinite(gameState.lives) && gameState.lives > 0) {
        gameState.lives--;
        if (livesDisplay) {
            updateLivesDisplay(livesDisplay, gameState.lives, { lost: true });
        }
    }

    // totalScore includes the current attempt's score. Discard that attempt
    // before ending the game or retrying, while preserving the completed levels' total.
    gameState.totalScore = Math.max(0, gameState.totalScore - gameState.score);
    gameState.score = 0;

    if (scoreDisplay) { updateScoreDisplay(scoreDisplay, gameState.score, { animate: false }); }
    if (totalScoreDisplay) { updateTotalScoreDisplay(totalScoreDisplay, gameState.totalScore); }

    // If out of lives, show game over modal instead of restart modal
    if (gameState.lives <= 0) {
        const level = gameState.level;
        const finalScore = gameState.totalScore;

        // Save the score if it's a record. Earlier levels may have saved it
        // already, so compare with the best from when the game started.
        rememberBestScore();
        if (!saveHighScore(finalScore).saved) { reportSaveFailureOnce(); }
        const isNewBest = finalScore > bestScoreAtStart;
        resetBestScoreAtStart();
        clearProgressOrReport();
        // The game is over, so there is no save for useThisTab() to re-apply.
        gameState.levelEndSave = null;
        const rank = recordFinishedGame(finalScore, level, false);

        await showResult(() => {
            if (gameOverFinalScore) {
                gameOverFinalScore.textContent = `Total Score: ${formatScore(finalScore)}`;
            }
            if (gameOverLevel) {
                gameOverLevel.textContent = `You reached level ${level}`;
            }
            toggleNewBest(gameOverNewBest, isNewBest);
            showLeaderboardRank(gameOverLeaderboardRank, rank);
            if (gameOverModal) {
                openModal(gameOverModal, { dismissable: false });
            }
            announce(isNewBest
                ? `Game over on level ${level}. New best score: ${formatScore(finalScore)}!`
                : `Game over on level ${level}. You've run out of lives. Total score: ${formatScore(finalScore)}.`);
        }, { pause });
        return;
    }

    // Losing a level while lives remain is not a finished game, so nothing
    // is recorded; recording is allowed again for the game now in progress.
    resetFinishedGameRecorded();
    rememberBestScore();

    const levelStart = { level: gameState.level, lives: gameState.lives, totalScore: gameState.totalScore, keepGoingUsed: gameState.keepGoingUsed === true, bestScoreAtStart };
    saveLevelStartOrReport({ ...levelStart, timerMode: gameState.timerMode });
    // Remember what the result dialog saved, so useThisTab() can re-apply it;
    // autoSaveProgress() does nothing once levelComplete is true.
    gameState.levelEndSave = levelStart;

    const livesLeft = `${gameState.lives} ${gameState.lives === 1 ? 'life' : 'lives'} left`;
    await showResult(() => {
        renderLevelFailed({ title: 'Level failed', reason: LOSS_REASONS[reason], lives: livesLeft, replay: false });
        // Toggle UI elements for restart
        if (restartBtn) {
            restartBtn.classList.remove('hidden');
        }
        if (nextLevelBtn) {
            nextLevelBtn.classList.add('hidden');
        }
        if (restartContainer) {
            openModal(restartContainer, { initialFocus: restartBtn, dismissable: false });
        }
        announce(`Level failed. ${LOSS_REASONS[reason]} ${livesLeft}.`);
    }, { pause });
}
