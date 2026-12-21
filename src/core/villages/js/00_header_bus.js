(() => {
  const STORE_KEY = "{{STORE_KEY}}";
  const ThemeBus = {
    emit(hookName, ...args) {
      try {
        if (window.ThemeHooks && typeof window.ThemeHooks[hookName] === "function") {
          return window.ThemeHooks[hookName](...args);
        }
      } catch (err) { /* theme hook isolated */ }
      return undefined;
    }
  };
  const DEFAULT_STATE = { xp: 0, level: 1, tier: 1, goalCurrent: 0, goalTarget: 25, companionNames: ["", "", "", "", "", ""], totalHarvests: 0, topSupporter: "", topSupporterScore: 0, supporterScores: {}, streamStreakDays: 1, lastStreamDate: "", layoutOverrides: { building: null, hud: null, toast: null } };
  const DIFFICULTY_MULT = { easy: 0.7, normal: 1.0, hard: 1.5 };
  const BUSY_STATES = new Set(["celebrating", "follow", "sub", "support", "raid", "levelup", "harvest", "dance", "vspin", "hspin", "float", "zoomies", "teleport", "magic", "vortex", "giant", "hearts", "bubble", "blast", "balloon", "pressure", "firecracker", "fly-patrol", "fly-coven", "pet", "bonk", "hug", "peek", "wave", "cheer", "cry", "blush", "pout", "faint", "glitch"]);
  const DANCE_STYLES = ["dance-groove", "dance-wave", "dance-shuffle", "dance-spin", "dance-boogie", "dance-conga", "dance-hopscotch", "dance-wiggle", "dance-levitate"];
  const COMP_REACT_CLASSES = [
    "comp-harvest",
    "comp-greet",
    "comp-hug",
    "comp-cheer",
    "comp-react-follow",
    "comp-react-sub",
    "comp-react-support",
    "comp-react-raid",
    "comp-react-levelup",
    "comp-react-vspin",
    "comp-react-hspin",
    "comp-react-float",
    "comp-react-zoomies",
    "comp-react-teleport",
    "comp-react-magic",
    "comp-react-giant",
    "comp-react-hearts",
    "comp-react-bubble",
    "comp-react-blast",
    "comp-react-balloon",
    "comp-react-pressure",
    "comp-react-firecracker",
    "comp-react-fly",
    "comp-react-glitch",
    "comp-dance",
    ...DANCE_STYLES,
  ];

  let config = {};
  let state = { ...DEFAULT_STATE };
  let companionNameCursor = 0;
  let compNameTestIdx = 0;
  let milestoneTestIdx = 0;
  let hypeComboTimestamps = [];
  let hypeComboTimer = null;
  let hypeComboCooldownUntil = 0;
  let brbModeActive = false;
  let brbSavedTod = null;
  let activeGoldenHunt = null;
  let goldenHuntInterval = null;
  let vibePresetCycleIdx = 0;
  let lastKeywordReactionTime = 0;
  let keywordTestIdx = 0;
  let toastStyleTestIdx = 0;
  let resizeRelayoutTimer = null;
  let mascotX = 280;
  let mascotFacingLeft = false;
  let mascotState = "idle";
  let stateUnlockTimer = null;
  let collectibles = [];
  let companions = [];
  let renderedDecorCount = 0;
  let eventQueue = [];
  let isProcessingQueue = false;
  let lastCommandTime = 0;
  let lastFirstChatAt = 0;
  let cpTestCycleIdx = 0;
  let goalRolloverTimer = null;
  const greetedChatters = new Set();
  let lastInteractionTime = 0;
  let lastActivityTime = Date.now();
  let spawnTimer = null;
  let rainTimers = [];
  let teleportTimer = null;
  let danceTimer = null;
  let danceBeatTimer = null;
  let danceCycleIdx = 0;
  let loopTimer = null;
  let ambientTimer = null;
  let weatherTimer = null;
  let lastCpTriggerAt = 0;
  let cpWeatherOverrideTimer = null;
  let cpWeatherOverrideMode = "";
  let cpTodOverrideMode = "";
  let cpWeatherCycleIdx = 0;
  let cpPrankCycleIdx = 0;
  let cpDyeTimer = null;
  let cpDyeCycleIdx = 0;
  let frenzyUntil = 0;
  let frenzyTimer = null;
  let lastSeenRewardId = "";
  let lastSeenRewardTitle = "";
  let lastAmbientBubbleTime = 0;
  let todTimer = null;
  let skyVisitorTimer = null;
  let currentTod = "day";
  let heroIdleTargetX = null;
  let heroIdlePauseTicks = 30;
  const TOD_ORDER = ["day", "sunset", "twilight", "night"];
  const sfxPlayer = new Audio();
  const MAX_CONCURRENT_SFX = 2;
  // === EMBEDDED_DEFAULT_SFX_START ===
