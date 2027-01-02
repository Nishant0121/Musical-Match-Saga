// domElements.js - Centralized DOM element references

// Menu elements
export const playBtn = document.getElementById('playBtn');
export const zenBtn = document.getElementById('zenBtn');
export const continueBtn = document.getElementById('continueBtn');
export const continueDetail = document.getElementById('continueDetail');
export const restartGameBtn = document.getElementById('restartGameBtn');
export const howToPlayBtn = document.getElementById('howToPlayBtn');
export const leaderboardBtn = document.getElementById('leaderboardBtn');
export const levelMapBtn = document.getElementById('levelMapBtn');
export const homeBtn = document.getElementById('homeBtn');
export const container = document.querySelector('.container');
export const heading = document.querySelector('h1');
export const subtitle = document.querySelector('.subtitle');
export const menu = document.querySelector('.menu');
export const startAgainBtn = document.getElementById('startAgainBtn');
export const keepProgressBtn = document.getElementById('keepProgressBtn');

// Game board elements
export const gameBoard = document.getElementById('gameBoard');
export const gameBoardContainer = document.getElementById('game-board-container');

// Display elements
export const movesDisplay = document.getElementById('movesDisplay');
export const scoreDisplay = document.getElementById('scoreDisplay');
export const timerDisplay = document.getElementById('timerDisplay');
export const timerModeRadios = Array.from(document.querySelectorAll('input[name="timerMode"]'));
export const themeRadios = Array.from(document.querySelectorAll('input[name="theme"]'));
export const textSizeRadios = Array.from(document.querySelectorAll('input[name="textSize"]'));
export const backgroundRadios = Array.from(document.querySelectorAll('input[name="background"]'));
export const livesDisplay = document.getElementById('livesDisplay');
export const levelDisplay = document.getElementById('levelDisplay');
export const totalScoreDisplay = document.getElementById('totalScoreDisplay');
export const highScoreDisplay = document.getElementById('highScoreDisplay');
export const highestLevelDisplay = document.getElementById('highestLevelDisplay');

export const matchesDisplay = document.getElementById('matchesDisplay');
export const endZenSessionBtn = document.getElementById('endZenSessionBtn');

export const scoreMovesWrapper = document.getElementById('score-moves-wrapper');
export const objectiveCounters = document.getElementById('objective-counters');

// Level failed modal
export const restartLevelModal = document.getElementById('restartLevelModal');
export const restartLevelTitle = document.getElementById('restartLevelTitle');
export const restartLevelReason = document.getElementById('restartLevelReason');
export const restartLevelLives = document.getElementById('restartLevelLives');
export const confirmRestartBtn = document.getElementById('confirmRestartBtn');
export const restartBackToMapBtn = document.getElementById('restartBackToMapBtn');
export const restartHomeBtn = document.getElementById('restartHomeBtn');
export const confirmRestartGameDialog = document.getElementById('confirmRestartGameDialog');

// Next level modal
export const nextLevelModal = document.getElementById('nextLevelModal');
export const confirmNextLevelBtn = document.getElementById('confirmNextLevelBtn');
export const backToMapBtn = document.getElementById('backToMapBtn');
export const nextLevelHomeBtn = document.getElementById('nextLevelHomeBtn');
export const nextLevelTitle = document.getElementById('nextLevelTitle');
export const levelMedal = document.getElementById('levelMedal');
export const levelNextMedalHint = document.getElementById('levelNextMedalHint');
export const levelLifeBonus = document.getElementById('levelLifeBonus');
export const levelBackgroundUnlock = document.getElementById('levelBackgroundUnlock');
export const levelScore = document.getElementById('levelScore');
export const levelBest = document.getElementById('levelBest');
export const newLevelBest = document.getElementById('newLevelBest');

// Settings modal
export const settingsBtn = document.getElementById('settingsBtn');
export const settingsModal = document.getElementById('settingsModal');
export const closeSettings = document.getElementById('closeSettings');

// Progress code transfer (#630)
export const copyProgressBtn = document.getElementById('copyProgressBtn');
export const progressCodeCopyStatus = document.getElementById('progressCodeCopyStatus');
export const progressCodeOutputWrap = document.getElementById('progressCodeOutputWrap');
export const progressCodeOutput = document.getElementById('progressCodeOutput');
export const progressCodeInput = document.getElementById('progressCodeInput');
export const loadProgressBtn = document.getElementById('loadProgressBtn');
export const progressCodeError = document.getElementById('progressCodeError');
export const progressCodeLoadStatus = document.getElementById('progressCodeLoadStatus');
export const confirmLoadProgressDialog = document.getElementById('confirmLoadProgressDialog');
export const confirmLoadProgressSummary = document.getElementById('confirmLoadProgressSummary');
export const cancelLoadProgressBtn = document.getElementById('cancelLoadProgressBtn');
export const confirmLoadProgressBtn = document.getElementById('confirmLoadProgressBtn');

// How to play modal
export const howToPlayModal = document.getElementById('howToPlayModal');
export const closeHowToPlay = document.getElementById('closeHowToPlay');
export const playTutorialLink = document.getElementById('playTutorialLink');

// Achievements modal
export const achievementsBtn = document.getElementById('achievementsBtn');
export const achievementsModal = document.getElementById('achievementsModal');
export const achievementsList = document.getElementById('achievementsList');
export const statsList = document.getElementById('statsList');
export const closeAchievementsBtn = document.getElementById('closeAchievementsBtn');
export const achievementToasts = document.getElementById('achievementToasts');

// Leaderboard modal
export const leaderboardModal = document.getElementById('leaderboardModal');
export const closeLeaderboard = document.getElementById('closeLeaderboard');
export const leaderboardTable = document.getElementById('leaderboardTable');
export const leaderboardBody = document.getElementById('leaderboardBody');
export const leaderboardEmpty = document.getElementById('leaderboardEmpty');

// Level map screen
export const levelMapScreen = document.getElementById('levelMapScreen');
export const levelMapHeading = document.getElementById('levelMapHeading');
export const levelMapHomeBtn = document.getElementById('levelMapHomeBtn');
export const levelMapSummary = document.getElementById('levelMapSummary');
export const levelMapViewport = document.getElementById('levelMapViewport');
export const levelMapTrack = document.getElementById('levelMapTrack');
export const levelMapList = document.getElementById('levelMapList');

// Game over modal
export const gameOverModal = document.getElementById('gameOverModal');
export const gameOverPlayAgainBtn = document.getElementById('gameOverPlayAgainBtn');
export const gameOverHomeBtn = document.getElementById('gameOverHomeBtn');
export const gameOverNewBest = document.getElementById('gameOverNewBest');
export const gameOverFinalScore = document.getElementById('gameOverFinalScore');
export const gameOverLevel = document.getElementById('gameOverLevel');
export const gameOverLeaderboardRank = document.getElementById('gameOverLeaderboardRank');

// Congratulations modal
export const congratsModal = document.getElementById('congratsModal');
export const congratsFinalScore = document.getElementById('congratsFinalScore');
export const congratsPlayAgainBtn = document.getElementById('congratsPlayAgainBtn');
export const congratsHomeBtn = document.getElementById('congratsHomeBtn');
export const congratsNewBest = document.getElementById('congratsNewBest');
export const congratsLeaderboardRank = document.getElementById('congratsLeaderboardRank');
export const congratsBackgroundUnlock = document.getElementById('congratsBackgroundUnlock');

// Keep going modal
export const keepGoingModal = document.getElementById('keepGoingModal');
export const keepGoingKeepBtn = document.getElementById('keepGoingKeepBtn');
export const keepGoingEndBtn = document.getElementById('keepGoingEndBtn');
export const keepGoingDescription = document.getElementById('keepGoingDescription');

// Zen session summary modal
export const zenSummaryModal = document.getElementById('zenSummaryModal');
export const zenSummaryScore = document.getElementById('zenSummaryScore');
export const zenSummaryBest = document.getElementById('zenSummaryBest');
export const zenSummaryNewBest = document.getElementById('zenSummaryNewBest');
export const zenSummaryMatches = document.getElementById('zenSummaryMatches');
export const zenSummaryLongestCombo = document.getElementById('zenSummaryLongestCombo');
export const zenSummaryContinueBtn = document.getElementById('zenSummaryContinueBtn');
export const zenSummaryHomeBtn = document.getElementById('zenSummaryHomeBtn');

// Confirm home modal
export const confirmHomeModal = document.getElementById('confirmHomeModal');
export const confirmHomeBtn = document.getElementById('confirmHomeBtn');
export const cancelHomeBtn = document.getElementById('cancelHomeBtn');
export const closeConfirmHomeModal = document.getElementById('closeConfirmHomeModal');
export const confirmHomeText = document.getElementById('confirmHomeText');

// Changed-in-another-tab modal
export const otherTabModal = document.getElementById('otherTabModal');
export const otherTabMessage = document.getElementById('otherTabMessage');
export const otherTabUseThisBtn = document.getElementById('otherTabUseThisBtn');
export const otherTabGoHomeBtn = document.getElementById('otherTabGoHomeBtn');

// Save notice
export const saveFailedNotice = document.getElementById('saveFailedNotice');
// Storage warning on the home screen
export const storageNotice = document.getElementById('storageNotice');
export const loadError = document.getElementById('loadError');

// Accessibility elements
export const srAnnouncer = document.getElementById('sr-announcer');