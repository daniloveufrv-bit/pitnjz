const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const gamepadImg = document.getElementById("gamepad-layout");
const interactiveContainer = document.getElementById("interactive-container");
const screenBox = document.getElementById("screen-box");

// Состояния игры: 'INTRO', 'MAIN_MENU', 'CONTROLS_SCREEN', 'SELECT_BOLIDE', 'LOADING_SCREEN', 'RACE'
let gameState = "INTRO";

const themes = {
  purple:
    "https://res.cloudinary.com/dnxk3qkqz/image/upload/%D0%91%D0%B5%D0%B7_%D0%BD%D0%B0%D0%B7%D0%B2%D0%B0%D0%BD%D0%B8%D1%8F448_20260713203429_rekgiq.png",
  black:
    "https://res.cloudinary.com/dnxk3qkqz/image/upload/%D0%91%D0%B5%D0%B7_%D0%BD%D0%B0%D0%B7%D0%B2%D0%B0%D0%BD%D0%B8%D1%8F454_20260715193807_cahl7g.png",
};
let currentTheme = "purple";

const keys = {
  left: false,
  right: false,
  up: false,
  down: false,
  A: false,
  B: false,
  Binky: false,
  sun: false,
};

// --- ПРЕДЗАГРУЗКА ИЗОБРАЖЕНИЙ ---
const flagImg = new Image();
flagImg.src = "flag.png";

const trackImg = new Image();
trackImg.src = "track.png";
const crowdImg = new Image();
crowdImg.src = "crowd.png";
const kerbImg = new Image();
kerbImg.src = "kerb.png";
const grassImg = new Image();
grassImg.src = "grass.png";
const redLightImg = new Image();
redLightImg.src = "redlight.png";
const greenLightImg = new Image();
greenLightImg.src = "greenlight.png";
const stripImg = new Image();
stripImg.src = "strip.png";
const vinylBoostImg = new Image();
vinylBoostImg.src = "vinylb.png";

// Чёрная/белая машины-препятствия — тот же спрайт draw16BitBolide, просто
// другая раскраска (новые машины не рисуем, как и просили).
const OBSTACLE_PALETTES = {
  black: { base: "#1c1c22", light: "#4a4a52", dark: "#050506" },
  white: { base: "#e8e8ec", light: "#ffffff", dark: "#a8a8ae" },
};

// Некоторые PNG (например crowd.png/kerb.png) экспортированы с прозрачными
// полями вокруг самого рисунка — из-за этого при масштабировании под
// ширину полосы трибуны/бордюр выглядят мельче, чем должны. Обрезаем
// прозрачные поля один раз сразу после загрузки картинки (не в цикле
// рендера), дальше везде используем уже обрезанную версию.
function trimTransparentPadding(img, onDone) {
  img.addEventListener("load", () => {
    try {
      const off = document.createElement("canvas");
      off.width = img.naturalWidth;
      off.height = img.naturalHeight;
      const octx = off.getContext("2d");
      octx.drawImage(img, 0, 0);
      const data = octx.getImageData(0, 0, off.width, off.height).data;

      let minX = off.width,
        minY = off.height,
        maxX = 0,
        maxY = 0,
        found = false;
      for (let y = 0; y < off.height; y++) {
        for (let x = 0; x < off.width; x++) {
          const a = data[(y * off.width + x) * 4 + 3];
          if (a > 10) {
            found = true;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
          }
        }
      }
      if (!found) return; // картинка полностью прозрачная — оставляем как есть

      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      const trimmed = document.createElement("canvas");
      trimmed.width = w;
      trimmed.height = h;
      trimmed.getContext("2d").drawImage(off, minX, minY, w, h, 0, 0, w, h);
      onDone(trimmed);
    } catch (e) {
      // если вдруг браузер не даёт читать пиксели (редкость для локальных
      // файлов) — просто продолжаем использовать картинку как есть
      console.log("Не удалось обрезать поля картинки:", e);
    }
  });
}

let crowdImgTrimmed = null;
let kerbImgTrimmed = null;
trimTransparentPadding(crowdImg, (c) => (crowdImgTrimmed = c));
trimTransparentPadding(kerbImg, (c) => (kerbImgTrimmed = c));

// img может быть обычной <img> или уже обрезанным <canvas> — эти хелперы
// работают одинаково с обоими.
function spriteReady(img) {
  if (!img) return false;
  if (img instanceof HTMLCanvasElement) return true;
  return img.complete && img.naturalWidth !== 0;
}
function spriteWidth(img) {
  return img instanceof HTMLCanvasElement ? img.width : img.naturalWidth;
}
function spriteHeight(img) {
  return img instanceof HTMLCanvasElement ? img.height : img.naturalHeight;
}

// --- НАСТРОЙКА АУДИО ---
const audioSources = {
  beginning: "beginning.mp3",
  gameon: "gameon.wav",
  clicker: "clicker.mp3",
  crashing: "crashing.mp3",
  buttstart: "buttstart.mp3",
  s321: "321.mp3",
  end: "end.mp3",
  gameover: "gameover.mp3",
  mblose: "mblose.mp3",
  motor: "motor.mp3",
  pitstop_bgm: "pit_stop_instrumental.mp3",
  pitlose: "pitlose.mp3",
  win: "win.mp3",
};

const sounds = {};
for (const [key, url] of Object.entries(audioSources)) {
  sounds[key] = new Audio(url);
  sounds[key].preload = "auto";
}

function playSound(name, loop = false, volume = 1.0) {
  if (sounds[name]) {
    sounds[name].currentTime = 0;
    sounds[name].loop = loop;
    sounds[name].volume = volume;

    const promise = sounds[name].play();
    if (promise !== undefined) {
      return promise.catch((e) => {
        console.log(`Ждем взаимодействия с пользователем для звука: ${name}`);
        throw e;
      });
    }
  }
  return Promise.resolve();
}

// --- РАЗБЛОКИРОВКА АУДИО НА ГАРАНТИРОВАННОМ ЖЕСТЕ ---
let audioUnlocked = false;
function unlockAudio() {
  if (audioUnlocked) return;
  audioUnlocked = true;
  Object.values(sounds).forEach((audio) => {
    const originalVolume = audio.volume;
    audio.muted = true;
    const p = audio.play();
    if (p !== undefined) {
      p.then(() => {
        audio.pause();
        audio.currentTime = 0;
        audio.muted = false;
        audio.volume = originalVolume;
      }).catch(() => {
        audio.muted = false;
        audio.volume = originalVolume;
        audioUnlocked = false;
      });
    } else {
      audio.muted = false;
    }
  });
}
[
  "pointerdown",
  "touchstart",
  "mousedown",
  "keydown",
  "pointerup",
  "touchend",
  "click",
].forEach((evt) => {
  window.addEventListener(evt, unlockAudio, { passive: true });
});

function stopSound(name) {
  if (sounds[name]) {
    sounds[name].pause();
    sounds[name].currentTime = 0;
  }
}

// --- НАСТРОЙКА ГЛАВНОГО МЕНЮ ---
let menuOptions = ["START", "CONTROLS"];
let selectedMenuIndex = 0;
let buttonAlpha = { START: 0, CONTROLS: 0 };

// --- НАСТРОЙКА ЭКРАНА ВЫБОРА БОЛИДОВ ---
const bolides = [
  {
    id: "blue",
    name: "MJ",
    base: "#2571f5",
    light: "#6ba1ff",
    dark: "#0f4bb8",
  },
  {
    id: "pink",
    name: "HN",
    base: "#e60067",
    light: "#ff529c",
    dark: "#9c0046",
  },
  {
    id: "yellow",
    name: "DN",
    base: "#f5b000",
    light: "#ffdf6d",
    dark: "#b37a00",
  },
  {
    id: "green",
    name: "HR",
    base: "#00e575",
    light: "#70ffb5",
    dark: "#009e4f",
  },
  {
    id: "purple",
    name: "HI",
    base: "#7224e3",
    light: "#aa73ff",
    dark: "#4a129c",
  },
];
let selectedBolideIndex = 0;
let isGoReady = false;

// --- НАСТРОЙКА ЭКРАНА ЗАГРУЗКИ ---
let loadingStartTime = 0;
const loadingDuration = 24000;
let colorIndex = 0;
let lastColorSwitch = 0;
const njColors = ["#2571f5", "#e60067", "#f5b000", "#00e575", "#7224e3"];

const heartMatrix = [
  [0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0],
  [0, 1, 2, 2, 2, 1, 0, 1, 2, 2, 2, 1, 0],
  [1, 2, 2, 2, 2, 2, 1, 2, 2, 2, 2, 2, 1],
  [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1],
  [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1],
  [0, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 0],
  [0, 0, 1, 2, 2, 2, 2, 2, 2, 2, 1, 0, 0],
  [0, 0, 0, 1, 2, 2, 2, 2, 2, 1, 0, 0, 0],
  [0, 0, 0, 0, 1, 2, 2, 2, 1, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 1, 2, 1, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
];

function drawPixelHeart(targetX, targetY, pixelSize, color, fillPercent) {
  const matrixWidth = heartMatrix[0].length;
  const matrixHeight = heartMatrix.length;
  const startX = targetX - (matrixWidth * pixelSize) / 2;
  const startY = targetY - (matrixHeight * pixelSize) / 2;

  for (let row = 0; row < matrixHeight; row++) {
    for (let col = 0; col < matrixWidth; col++) {
      const type = heartMatrix[row][col];
      if (type === 0) continue;

      ctx.fillStyle = type === 1 ? "#ffffff" : "rgba(0, 0, 0, 0.6)";

      if (type === 2) {
        const currentProgress = col / matrixWidth;
        if (currentProgress <= fillPercent) {
          ctx.fillStyle = color;
        }
      }

      ctx.fillRect(
        startX + col * pixelSize,
        startY + row * pixelSize,
        pixelSize,
        pixelSize
      );
    }
  }
}

// --- НАСТРОЙКА ВИДЕО ИНТРО ---
const introVideo = document.createElement("video");
introVideo.src = "Frame 1.webm";
introVideo.preload = "auto";
introVideo.muted = true;
introVideo.playsInline = true;

introVideo.addEventListener("ended", () => {
  gameState = "MAIN_MENU";
  setTimeout(() => {
    buttonAlpha.START = 1;
  }, 100);
  setTimeout(() => {
    buttonAlpha.CONTROLS = 1;
  }, 400);
});

let introStarted = false;
let startTapsNeeded = 2;
let startTapsDone = 0;

function tryStartIntroAudio() {
  introVideo.play().catch(() => {});
  playSound("beginning", false, 1.0).catch(() => {
    console.log("beginning.mp3 не смог запуститься даже со 2-го нажатия");
  });
}

function handleStartTap() {
  if (introStarted) return;
  startTapsDone++;
  if (startTapsDone >= startTapsNeeded) {
    introStarted = true;
    gameState = "INTRO";
    tryStartIntroAudio();
  }
}

// --- АДАПТИВНАЯ ВЕРСТКА ГЕЙМПАДА ---
function resizeOverlay() {
  const cw = window.innerWidth * 0.9;
  const ch = window.innerHeight * 0.9;
  const iw = gamepadImg.naturalWidth || cw;
  const ih = gamepadImg.naturalHeight || ch;
  const containerRatio = cw / ch;
  const imgRatio = iw / ih;

  let width, height, left, top;
  if (imgRatio > containerRatio) {
    width = cw;
    height = cw / imgRatio;
  } else {
    height = ch;
    width = ch * imgRatio;
  }

  left = (window.innerWidth - width) / 2;
  top = (window.innerHeight - height) / 2;

  interactiveContainer.style.width = `${width}px`;
  interactiveContainer.style.height = `${height}px`;
  interactiveContainer.style.left = `${left}px`;
  interactiveContainer.style.top = `${top}px`;
}

// --- НАВИГАЦИЯ И УПРАВЛЕНИЕ ---
function handleMenuNavigate(direction) {
  if (gameState === "MAIN_MENU") {
    playSound("clicker");
    if (direction === "up") {
      selectedMenuIndex =
        (selectedMenuIndex - 1 + menuOptions.length) % menuOptions.length;
    } else if (direction === "down") {
      selectedMenuIndex = (selectedMenuIndex + 1) % menuOptions.length;
    }
  } else if (gameState === "SELECT_BOLIDE") {
    playSound("clicker");
    if (direction === "left" || direction === "right") {
      isGoReady = false;
      if (direction === "left") {
        selectedBolideIndex =
          (selectedBolideIndex - 1 + bolides.length) % bolides.length;
      } else {
        selectedBolideIndex = (selectedBolideIndex + 1) % bolides.length;
      }
    } else if (direction === "down") {
      if (isGoReady) {
        isGoReady = false;
      } else {
        stopSound("pitstop_bgm");
        gameState = "MAIN_MENU";
      }
    }
  }
}

function handleMenuSelect() {
  if (gameState === "MAIN_MENU") {
    playSound("clicker");
    if (menuOptions[selectedMenuIndex] === "START") {
      gameState = "SELECT_BOLIDE";
      isGoReady = false;
      playSound("pitstop_bgm", true, 0.3);
    } else if (menuOptions[selectedMenuIndex] === "CONTROLS") {
      gameState = "CONTROLS_SCREEN";
    }
  } else if (gameState === "CONTROLS_SCREEN") {
    playSound("clicker");
    gameState = "MAIN_MENU";
  } else if (gameState === "SELECT_BOLIDE") {
    playSound("clicker");
    if (!isGoReady) {
      isGoReady = true;
    } else {
      stopSound("pitstop_bgm");
      gameState = "LOADING_SCREEN";
      if (screenBox) screenBox.classList.add("loading-bg");

      loadingStartTime = performance.now();
      lastColorSwitch = loadingStartTime;
      playSound("gameon", false, 1.0);
    }
  }
}

// --- ОБРАБОТКА НАЖАТИЙ КНОПОК ---
document.addEventListener("contextmenu", (e) => e.preventDefault());

const buttons = document.querySelectorAll(".btn-trigger");
buttons.forEach((btn) => {
  const btnType = btn.getAttribute("data-btn");

  const startPress = (e) => {
    e.preventDefault();
    if (keys[btnType]) return;

    keys[btnType] = true;
    btn.classList.add("active");

    if (!introStarted) {
      handleStartTap();
      return;
    }

    if (btnType === "up") handleMenuNavigate("up");
    if (btnType === "down") handleMenuNavigate("down");
    if (btnType === "left") handleMenuNavigate("left");
    if (btnType === "right") handleMenuNavigate("right");

    if (gameState === "SELECT_BOLIDE") {
      if (btnType === "A") handleMenuNavigate("left");
      if (btnType === "B") handleMenuNavigate("right");
    }

    if (btnType === "Binky") handleMenuSelect();

    if (btnType === "sun") {
      currentTheme = currentTheme === "purple" ? "black" : "purple";
      gamepadImg.src = themes[currentTheme];
    }
  };

  const endPress = (e) => {
    if (e) e.preventDefault();
    keys[btnType] = false;
    btn.classList.remove("active");
  };

  btn.addEventListener("pointerdown", startPress);
  btn.addEventListener("pointerup", endPress);
  btn.addEventListener("pointercancel", endPress);
  btn.addEventListener("pointerleave", endPress);
});

// Клавиатура для ПК
const keyMap = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  z: "A",
  Z: "A",
  я: "A",
  Я: "A",
  x: "B",
  X: "B",
  ч: "B",
  Ч: "B",
  " ": "Binky",
  Enter: "Binky",
  c: "sun",
  C: "sun",
  с: "sun",
  С: "sun",
};

window.addEventListener("keydown", (e) => {
  if (keyMap[e.key] && !keys[keyMap[e.key]]) {
    const btnType = keyMap[e.key];
    keys[btnType] = true;
    const element = document.querySelector(`[data-btn="${btnType}"]`);
    if (element) element.classList.add("active");

    if (!introStarted) {
      handleStartTap();
      return;
    }

    if (btnType === "up") handleMenuNavigate("up");
    if (btnType === "down") handleMenuNavigate("down");
    if (btnType === "left") handleMenuNavigate("left");
    if (btnType === "right") handleMenuNavigate("right");

    if (gameState === "SELECT_BOLIDE") {
      if (btnType === "A") handleMenuNavigate("left");
      if (btnType === "B") handleMenuNavigate("right");
    }

    if (btnType === "Binky") handleMenuSelect();

    if (btnType === "sun") {
      currentTheme = currentTheme === "purple" ? "black" : "purple";
      gamepadImg.src = themes[currentTheme];
    }
  }
});

window.addEventListener("keyup", (e) => {
  if (keyMap[e.key]) {
    const btnType = keyMap[e.key];
    keys[btnType] = false;
    const element = document.querySelector(`[data-btn="${btnType}"]`);
    if (element) element.classList.remove("active");
  }
});

// --- ФУНКЦИЯ ОТРИСОВКИ БОЛИДА (масштаб теперь параметром — в гонке машина меньше) ---
function draw16BitBolide(x, y, palette, scale = 1.7) {
  ctx.save();
  ctx.translate(x, y);
  // Y отражена, потому что спрайт был нарисован "задом наперёд"
  // относительно направления движения — так нос машины смотрит вперёд.
  ctx.scale(scale, -scale);

  ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
  ctx.fillRect(-22, -32, 44, 76);

  ctx.fillStyle = "#d1d1d6";
  ctx.fillRect(-26, -36, 52, 10);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(-26, -36, 52, 4);
  ctx.fillStyle = "#1e1e24";
  ctx.fillRect(-28, -38, 3, 13);
  ctx.fillRect(25, -38, 3, 13);

  ctx.fillStyle = "#1a1a1c";
  ctx.fillRect(-30, -22, 12, 24);
  ctx.fillStyle = "#3a3a3f";
  ctx.fillRect(-30, -18, 3, 4);
  ctx.fillRect(-30, -6, 3, 4);
  ctx.fillStyle = "#8e8e93";
  ctx.fillRect(-24, -14, 4, 8);

  ctx.fillStyle = "#1a1a1c";
  ctx.fillRect(18, -22, 12, 24);
  ctx.fillStyle = "#3a3a3f";
  ctx.fillRect(27, -18, 3, 4);
  ctx.fillRect(27, -6, 3, 4);
  ctx.fillStyle = "#8e8e93";
  ctx.fillRect(20, -14, 4, 8);

  ctx.fillStyle = "#2c2c35";
  ctx.fillRect(-18, -12, 36, 4);

  ctx.fillStyle = palette.dark;
  ctx.fillRect(-14, -25, 28, 48);
  ctx.fillRect(-9, 23, 18, 25);

  ctx.fillStyle = palette.base;
  ctx.fillRect(-11, -25, 22, 48);
  ctx.fillRect(-7, 23, 14, 23);

  ctx.fillStyle = palette.light;
  ctx.fillRect(-11, -25, 4, 48);
  ctx.fillRect(-7, 23, 3, 20);

  ctx.fillStyle = palette.dark;
  ctx.fillRect(-18, -8, 4, 24);
  ctx.fillRect(14, -8, 4, 24);
  ctx.fillStyle = palette.base;
  ctx.fillRect(-17, -8, 3, 22);
  ctx.fillRect(14, -8, 3, 22);
  ctx.fillStyle = "#09090b";
  ctx.fillRect(-16, -11, 3, 3);
  ctx.fillRect(13, -11, 3, 3);

  ctx.fillStyle = "#1c1c22";
  ctx.fillRect(-5, -6, 10, 18);
  ctx.fillStyle = "#000000";
  ctx.fillRect(-4, -2, 8, 12);
  ctx.fillStyle = "#4ae0f7";
  ctx.fillRect(-2, 1, 3, 3);

  ctx.fillStyle = "#1a1a1c";
  ctx.fillRect(-27, 24, 9, 18);
  ctx.fillStyle = "#8e8e93";
  ctx.fillRect(-23, 29, 3, 8);

  ctx.fillStyle = "#1a1a1c";
  ctx.fillRect(18, 24, 9, 18);
  ctx.fillStyle = "#8e8e93";
  ctx.fillRect(20, 29, 3, 8);

  ctx.fillStyle = "#2c2c35";
  ctx.fillRect(-18, 31, 36, 3);

  ctx.fillStyle = palette.dark;
  ctx.fillRect(-24, 48, 48, 6);
  ctx.fillStyle = palette.base;
  ctx.fillRect(-24, 48, 48, 3);

  ctx.fillStyle = "#111115";
  ctx.fillRect(-26, 44, 3, 11);
  ctx.fillRect(23, 44, 3, 11);

  ctx.restore();
}

window.addEventListener("resize", resizeOverlay);
gamepadImg.addEventListener("load", resizeOverlay);
setTimeout(resizeOverlay, 100);

// ============================================================
// --- ГОНКА (Road Fighter style: почти прямая дорога, редкий мягкий изгиб) ---
// ============================================================

// bg — цвет травы под настроение. filter — CSS-фильтр canvas для тонировки.
// overlay — доп. цветной слой поверх всего (для ночи держит фиолетовый
// оттенок надёжнее, чем один только hue-rotate).
const RACE_PALETTES = {
  day: {
    bg: "#3fae52",
    filter: "none",
    overlay: null,
    label: "DAY",
    curveAmp: 32,
    curveFreq: 0.001,
    roadWidthMult: 1.1, // самая широкая и лёгкая
  },
  night: {
    bg: "#0a0f1a",
    filter: "brightness(0.55) saturate(1.2)",
    overlay: "rgba(60, 20, 110, 0.32)",
    label: "NIGHT",
    curveAmp: 48,
    curveFreq: 0.0013,
    roadWidthMult: 0.95, // чуть уже + хуже видно
  },
  sunset: {
    bg: "#3fae52",
    filter: "brightness(0.95) sepia(0.25) saturate(1.4)",
    overlay: "rgba(255, 140, 60, 0.12)",
    label: "SUNSET",
    curveAmp: 38,
    curveFreq: 0.0011,
    roadWidthMult: 0.8, // самая узкая, городская
  },
};

// Фиксированные ширины полос в px канваса (canvas 800x800) — заданы явными
// числами, а не "остатком от вычитания", чтобы трава и бордюр гарантированно
// оставались видимыми при любых будущих правках пропорций.
const LANE = { road: 320, kerb: 26, crowd: 150, grass: 310 };

// --- Состояние заезда ---
let raceTimeOfDay = "day";
let raceCarOffsetX = 0; // смещение машины от центра дороги (руление)
let raceSpeed = 0; // текущая скорость (px/мс)
let raceScrollY = 0; // сколько всего проехали — по этому же значению уезжает финишная полоса
let raceCurveSeed = 0; // "затравка" изгиба — своя на каждый заезд
let raceLastTimestamp = null;

// racePhase: "lights" (светофор, машина стоит, играет motor.mp3) ->
// "driving" (едем, играет pit_stop_instrumental.mp3 в луп весь заезд)
let racePhase = "lights";
let raceLightsStartTime = null;
const RACE_RED_DURATION = 2400;
const RACE_GO_HOLD = 600;
let raceDrivingStartTime = null;

// --- Жизни (сердечки) ---
let raceHearts = 2;
let raceCollisionCount = 0;

// --- Соперники (те же 5 болидов, стартуют рядом, обгоняем друг друга) ---
let raceOpponents = [];

// --- Препятствия (чёрные/белые машины) и буст-винилы вдоль трассы ---
let raceObstacles = [];
let raceBoosts = [];
let nextObstacleSpawnY = 900;
let nextBoostSpawnY = 1300;
let raceBoostUntil = 0; // timestamp, до которого действует буст

// Дорога в основном ПРЯМАЯ (как в Road Fighter) и лишь иногда мягко уводит
// в сторону. Реализовано через "ключевые точки" через равные интервалы
// дистанции: большинство из них — 0 (прямо), редкие — небольшой уклон
// влево/вправо, плавно проинтерполированный между соседними точками.
const CURVE_SEGMENT_LENGTH = 2600; // мировых юниты на один "ключевой" участок

function keyframeOffset(index, seed) {
  const h = Math.sin(index * 12.9898 + seed * 78.233) * 43758.5453;
  const r = h - Math.floor(h); // псевдослучайное 0..1
  if (r < 0.6) return 0; // большинство участков — прямые
  return r < 0.8 ? 0.6 : -0.6; // редкий мягкий уклон в одну или другую сторону
}

function curveOffsetAt(worldY, timeOfDay, seed) {
  const p = RACE_PALETTES[timeOfDay];
  const idx = Math.floor(worldY / CURVE_SEGMENT_LENGTH);
  const frac = worldY / CURVE_SEGMENT_LENGTH - idx;
  const a = keyframeOffset(idx, seed);
  const b = keyframeOffset(idx + 1, seed);
  const smooth = frac * frac * (3 - 2 * frac); // smoothstep — плавный переход, без рывков
  return (a + (b - a) * smooth) * p.curveAmp;
}

// Стартовая сетка строится под РЕАЛЬНУЮ ширину именно этой трассы (закат
// заметно уже дня) и перемешивается случайно каждый заезд — расстановка не
// повторяется. На узкой дороге — по одной машине вразнобой по дистанции
// (никто не стоит борт о борт), на широкой — максимум по две в ряд.
const ALL_COLOR_IDS = ["blue", "pink", "yellow", "green", "purple"];

function buildStartGrid(roadWidthMult) {
  const actualRoadW = LANE.road * roadWidthMult;
  const rowSize = roadWidthMult >= 1.0 ? 2 : 1;
  const rowSpacing = roadWidthMult >= 1.0 ? 90 : 140;

  const shuffled = [...ALL_COLOR_IDS].sort(() => Math.random() - 0.5);
  const positions = {};

  for (let i = 0; i < shuffled.length; i += rowSize) {
    const row = shuffled.slice(i, i + rowSize);
    const worldY = -(i / rowSize) * rowSpacing;
    const spread = actualRoadW * 0.5;
    row.forEach((colorId, j) => {
      const laneX =
        row.length === 1
          ? 0
          : (j - (row.length - 1) / 2) * (spread / (row.length - 1));
      positions[colorId] = { worldY, laneX };
    });
  }
  return positions;
}

function initRace() {
  const times = ["day", "night", "sunset"];
  raceTimeOfDay = times[Math.floor(Math.random() * times.length)];
  raceSpeed = 0;
  raceScrollY = 0;
  raceCurveSeed = Math.random() * 1000;
  raceLastTimestamp = null;
  racePhase = "lights";
  raceLightsStartTime = null;
  raceDrivingStartTime = null;

  raceHearts = 2;
  raceCollisionCount = 0;
  raceBoostUntil = 0;
  raceHitFlashUntil = 0;
  raceBumpCooldownUntil = 0;

  raceObstacles = [];
  raceBoosts = [];
  nextObstacleSpawnY = 1400;
  nextBoostSpawnY = 2400;

  const grid = buildStartGrid(RACE_PALETTES[raceTimeOfDay].roadWidthMult);
  const playerPos = grid[bolides[selectedBolideIndex].id];
  raceCarOffsetX = playerPos.laneX;
  racePlayerGridWorldY = playerPos.worldY; // нужно, чтобы стартовая полоса встала перед ВСЕЙ сеткой, а не только перед игроком

  // Соперники — остальные 4 болида, стартуют по сетке рядами (не кучей),
  // позиции считаем ОТНОСИТЕЛЬНО ряда игрока, чтобы всё сошлось визуально
  // независимо от того, в каком ряду оказался сам игрок.
  raceOpponents = bolides
    .map((bolide, index) => ({ bolide, index }))
    .filter((entry) => entry.index !== selectedBolideIndex)
    .map((entry) => {
      const pos = grid[entry.bolide.id];
      return {
        bolideIndex: entry.index,
        worldY: pos.worldY - playerPos.worldY,
        baseLaneX: pos.laneX,
        currentLaneX: pos.laneX, // сразу валидное значение, иначе на старте они невидимы (NaN)
        targetLaneX: pos.laneX,
        laneHoldUntil: 0,
        nextDecisionAt: 0,
        speed: 0,
        targetSpeed: 0,
        speedVariance: 0.94 + Math.random() * 0.14, // держатся близко к игроку, не отстают сильно
        personality: 0.8 + Math.random() * 0.35,
        bumpShift: 0,
        blockedUntil: 0,
      };
    });
}

// Рисует один "сегмент" полосы (grass/crowd/kerb/road) высотой segH на
// экранной высоте screenY со сдвигом scrollOffset (бесконечный вертикальный
// скролл) — построчно, поэтому у каждого сегмента может быть свой x
// (так рисуется мягкий изгиб дороги, не ломая тайлинг картинки).
function drawLayerSegment(
  img,
  x,
  width,
  screenY,
  segH,
  scrollOffset,
  fallbackColor,
  flip
) {
  if (width <= 0) return;
  if (!spriteReady(img)) {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(x, screenY, width, segH);
    return;
  }
  const naturalW = spriteWidth(img);
  const naturalH = spriteHeight(img);
  if (!naturalW || !naturalH) {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(x, screenY, width, segH);
    return;
  }
  const scale = width / naturalW;
  const tileH = naturalH * scale;
  if (!isFinite(tileH) || tileH <= 0) return;

  let localY = (screenY - scrollOffset) % tileH;
  if (localY < 0) localY += tileH;

  const srcY = localY / scale;
  const srcH = segH / scale;

  const drawSlice = (sy, sh, dy, dh) => {
    if (dh <= 0 || sh <= 0) return;
    if (flip) {
      ctx.save();
      ctx.translate(x + width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(img, 0, sy, naturalW, sh, 0, dy, width, dh);
      ctx.restore();
    } else {
      ctx.drawImage(img, 0, sy, naturalW, sh, x, dy, width, dh);
    }
  };

  if (srcY + srcH <= naturalH) {
    drawSlice(srcY, srcH, screenY, segH);
  } else {
    const firstSrcH = naturalH - srcY;
    const firstDrawH = firstSrcH * scale;
    drawSlice(srcY, firstSrcH, screenY, firstDrawH);
    drawSlice(0, srcH - firstSrcH, screenY + firstDrawH, segH - firstDrawH);
  }
}

const CURVE_SEGMENT_H = 20;

// Финишная/стартовая полоса — привязана к конкретной точке трассы (не
// тайлится бесконечно, в отличие от дороги): рисуем её один раз в позиции
// raceScrollY === 0, и она честно уезжает вниз/пропадает по мере заезда.
// Мировая позиция стартовой линии — ВПЕРЕДИ всей стартовой сетки (не только
// игрока): передний ряд сетки стоит на абсолютной позиции 0, линия — чуть
// впереди него, так что вообще ни одна машина не может оказаться перед ней.
const STRIP_AHEAD_OF_GRID = 95;
let racePlayerGridWorldY = 0; // задаётся в initRace — свой ряд игрока в сетке

function drawStartStrip(roadW, roadCenterX) {
  const screenY =
    canvas.height * 0.82 -
    STRIP_AHEAD_OF_GRID +
    racePlayerGridWorldY +
    raceScrollY;
  if (screenY < -300 || screenY > canvas.height + 300) return;

  if (spriteReady(stripImg)) {
    const h = roadW * (spriteHeight(stripImg) / spriteWidth(stripImg));
    ctx.drawImage(stripImg, roadCenterX - roadW / 2, screenY - h / 2, roadW, h);
  } else {
    // запасной вариант шахматкой, если strip.png ещё не загрузился
    const cell = 16;
    for (let i = -roadW / 2; i < roadW / 2; i += cell) {
      const dark = Math.round((i + roadW / 2) / cell) % 2 === 0;
      ctx.fillStyle = dark ? "#111115" : "#ffffff";
      ctx.fillRect(roadCenterX + i, screenY - 10, cell, 20);
    }
  }
}

// Светофор перед стартом: держим красный (redlight.png), потом зелёный
// (greenlight.png) + "GO!", и по истечении RACE_GO_HOLD передаём
// управление игроку и переключаем музыку.
function renderStartLights(timestamp) {
  if (raceLightsStartTime === null) raceLightsStartTime = timestamp;
  const elapsed = timestamp - raceLightsStartTime;
  const showGreen = elapsed >= RACE_RED_DURATION;

  const boxW = canvas.width * 0.36;
  const x = canvas.width / 2 - boxW / 2 + 28;
  const y = canvas.height * 0.05 - 18;

  const img = showGreen ? greenLightImg : redLightImg;
  if (img.complete && img.naturalWidth !== 0) {
    const scale = boxW / img.naturalWidth;
    ctx.drawImage(img, x, y, boxW, img.naturalHeight * scale);
  }

  if (showGreen) {
    ctx.font = "28px 'Press Start 2P', monospace";
    ctx.fillStyle = "#00e575";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("GO!", canvas.width / 2, y + boxW * 0.42 + 20);
  }

  if (elapsed >= RACE_RED_DURATION + RACE_GO_HOLD) {
    racePhase = "driving";
    raceDrivingStartTime = timestamp;
    raceLastTimestamp = timestamp;
    sounds.motor.pause(); // дальше им управляет удержание газа
    playSound("pitstop_bgm", true, 0.35);
  }
}

// --- ФИЗИКА ГОНКИ, ИИ И КОНТАКТЫ ---
// Ядро ниже намеренно собрано в небольшие функции: скорость, трафик, ИИ и
// столкновения больше не дерутся друг с другом через разрозненные условия в
// renderRace. Это даёт ровный arcade-feel без симуляторной тяжеловесности.
const RACE_TUNING = {
  baseMaxSpeed: 1.22,
  boostMultiplier: 1.42,
  acceleration: 0.0042,
  braking: 0.003,
  coastDrag: 0.0018,
  steering: 0.46,
  carHalfWidth: 40,
  carHalfHeight: 35,
  laneSafeGap: 92,
  opponentThinkMin: 900,
  opponentThinkMax: 1700,
  opponentLaneEase: 0.032,
  opponentBumpCooldown: 320,
  opponentMinSideGap: 82,
  opponentMinForwardGap: 78,
  trafficBrakeDistance: 260,
  trafficStopGap: 76,
  trafficLookAhead: 2900,
  trafficSpacingMin: 1350,
  trafficSpacingRange: 1250,
};

const BOOST_CLEARANCE = 650; // вокруг буста в обе стороны не должно быть препятствий
const TRAFFIC_LANES = [-0.32, 0, 0.32];

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(current, target, amount) {
  return current + (target - current) * amount;
}

function laneXFromIndex(index, roadW) {
  return TRAFFIC_LANES[index] * roadW;
}

function nearestLaneIndex(laneX, roadW) {
  let best = 0;
  let bestDistance = Infinity;
  TRAFFIC_LANES.forEach((_, index) => {
    const distance = Math.abs(laneX - laneXFromIndex(index, roadW));
    if (distance < bestDistance) {
      best = index;
      bestDistance = distance;
    }
  });
  return best;
}

function laneIsBlocked(laneIndex, worldY, self, playerWorldY, playerLaneX, roadW) {
  const laneX = laneXFromIndex(laneIndex, roadW);
  const blockedByPlayer =
    Math.abs(worldY - playerWorldY) < 170 &&
    Math.abs(laneX - playerLaneX) < RACE_TUNING.laneSafeGap;
  if (blockedByPlayer) return true;

  return raceOpponents.some((other) => {
    if (other === self) return false;
    return (
      Math.abs(other.worldY - worldY) < 170 &&
      Math.abs(other.currentLaneX - laneX) < RACE_TUNING.laneSafeGap
    );
  }) || raceObstacles.some((obstacle) => {
    if (obstacle.removed) return false;
    return (
      obstacle.worldY > worldY - 40 &&
      obstacle.worldY < worldY + 230 &&
      Math.abs(obstacle.laneX - laneX) < RACE_TUNING.laneSafeGap
    );
  });
}

function chooseOpponentLane(opponent, playerWorldY, playerLaneX, roadW) {
  const currentLane = nearestLaneIndex(opponent.targetLaneX, roadW);
  if (!laneIsBlocked(currentLane, opponent.worldY, opponent, playerWorldY, playerLaneX, roadW)) {
    return currentLane;
  }

  const candidates = [currentLane - 1, currentLane + 1, currentLane - 2, currentLane + 2]
    .filter((lane) => lane >= 0 && lane < TRAFFIC_LANES.length)
    .filter((lane) => !laneIsBlocked(lane, opponent.worldY, opponent, playerWorldY, playerLaneX, roadW));

  if (candidates.length === 0) return currentLane;
  return candidates.sort((a, b) => Math.abs(a - currentLane) - Math.abs(b - currentLane))[0];
}

function findBlockingTraffic(opponent) {
  return raceObstacles
    .filter((obstacle) => !obstacle.removed)
    .filter((obstacle) => Math.abs(obstacle.laneX - opponent.targetLaneX) < RACE_TUNING.laneSafeGap)
    .filter((obstacle) => obstacle.worldY >= opponent.worldY - 8)
    .sort((a, b) => a.worldY - b.worldY)[0] || null;
}

function requestLaneChange(opponent, playerWorldY, playerLaneX, roadW, timestamp) {
  const laneIndex = chooseOpponentLane(opponent, playerWorldY, playerLaneX, roadW);
  const nextLaneX = laneXFromIndex(laneIndex, roadW);
  const changed = Math.abs(nextLaneX - opponent.targetLaneX) > 1;
  opponent.targetLaneX = nextLaneX;
  opponent.nextDecisionAt = timestamp + RACE_TUNING.opponentThinkMin + Math.random() * RACE_TUNING.opponentThinkMax;
  opponent.laneHoldUntil = timestamp + 700 + Math.random() * 900;
  return changed;
}

function updateRaceSpeed(dt, timestamp, driving) {
  if (!driving) return;
  const boosted = timestamp < raceBoostUntil;
  const maxSpeed = RACE_TUNING.baseMaxSpeed * (boosted ? RACE_TUNING.boostMultiplier : 1);
  const targetSpeed = keys.Binky ? maxSpeed : 0;
  const rate = keys.Binky ? RACE_TUNING.acceleration : RACE_TUNING.braking;
  raceSpeed = lerp(raceSpeed, targetSpeed, 1 - Math.exp(-rate * dt));
  if (!keys.Binky) raceSpeed = Math.max(0, raceSpeed - RACE_TUNING.coastDrag * dt);
  raceScrollY += raceSpeed * dt;
}

function updatePlayerSteering(dt, roadW) {
  const steerInput = (keys.right || keys.B ? 1 : 0) - (keys.left || keys.A ? 1 : 0);
  raceCarOffsetX += steerInput * RACE_TUNING.steering * dt;
  const halfRoad = roadW / 2 - RACE_TUNING.carHalfWidth;
  raceCarOffsetX = clamp(raceCarOffsetX, -halfRoad, halfRoad);
}

function updateOpponents(dt, timestamp, playerWorldY, playerLaneX, roadW) {
  raceOpponents.forEach((opponent) => {
    if (timestamp >= opponent.nextDecisionAt) {
      requestLaneChange(opponent, playerWorldY, playerLaneX, roadW, timestamp);
    }

    const blockingTraffic = findBlockingTraffic(opponent);
    const trafficGap = blockingTraffic ? blockingTraffic.worldY - opponent.worldY : Infinity;
    if (trafficGap < RACE_TUNING.trafficBrakeDistance) {
      const changedLane = requestLaneChange(opponent, playerWorldY, playerLaneX, roadW, timestamp);
      if (!changedLane) opponent.blockedUntil = timestamp + 260;
    }

    const gap = opponent.worldY - playerWorldY;
    const catchup = clamp(-gap / 650, -0.2, 0.25);
    const racePace = RACE_TUNING.baseMaxSpeed * (opponent.speedVariance + catchup);
    const trafficPace = trafficGap < RACE_TUNING.trafficBrakeDistance
      ? Math.max(0, (blockingTraffic ? blockingTraffic.speed : 0) - 0.03)
      : racePace;
    opponent.targetSpeed = timestamp < opponent.blockedUntil ? Math.min(racePace, trafficPace) : racePace;
    opponent.speed = lerp(opponent.speed, opponent.targetSpeed, 1 - Math.exp(-0.0032 * dt));
    opponent.worldY += opponent.speed * dt;

    opponent.bumpShift *= 0.92;
    const desiredLaneX = clamp(
      opponent.targetLaneX + opponent.bumpShift,
      -roadW / 2 + RACE_TUNING.carHalfWidth,
      roadW / 2 - RACE_TUNING.carHalfWidth
    );
    opponent.currentLaneX = lerp(opponent.currentLaneX, desiredLaneX, RACE_TUNING.opponentLaneEase * opponent.personality);
  });

  resolveOpponentTrafficConflicts(roadW, timestamp);
  resolveOpponentPackConflicts(roadW, timestamp);
}

function resolveOpponentTrafficConflicts(roadW, timestamp) {
  raceOpponents.forEach((opponent) => {
    raceObstacles.forEach((obstacle) => {
      if (obstacle.removed) return;
      const sameLane = Math.abs(opponent.currentLaneX - obstacle.laneX) < RACE_TUNING.opponentMinSideGap;
      const overlapY = Math.abs(opponent.worldY - obstacle.worldY) < RACE_TUNING.trafficStopGap;
      if (!sameLane || !overlapY) return;

      const laneChanged = requestLaneChange(opponent, raceScrollY, raceCarOffsetX, roadW, timestamp);
      opponent.blockedUntil = timestamp + 360;
      opponent.speed = Math.min(opponent.speed, obstacle.speed * 0.7);
      opponent.worldY = Math.min(
        opponent.worldY,
        obstacle.worldY - RACE_TUNING.trafficStopGap
      );
      if (laneChanged) {
        const pushDir = opponent.currentLaneX >= obstacle.laneX ? 1 : -1;
        opponent.bumpShift += pushDir * 18;
      }
    });
  });
}

function resolveOpponentPackConflicts(roadW, timestamp) {
  for (let i = 0; i < raceOpponents.length; i++) {
    for (let j = i + 1; j < raceOpponents.length; j++) {
      const a = raceOpponents[i];
      const b = raceOpponents[j];
      const sideOverlap = Math.abs(a.currentLaneX - b.currentLaneX) < RACE_TUNING.opponentMinSideGap;
      const forwardOverlap = Math.abs(a.worldY - b.worldY) < RACE_TUNING.opponentMinForwardGap;
      if (!sideOverlap || !forwardOverlap) continue;

      const leader = a.worldY >= b.worldY ? a : b;
      const trailer = leader === a ? b : a;
      const laneChanged = requestLaneChange(trailer, raceScrollY, raceCarOffsetX, roadW, timestamp);
      trailer.blockedUntil = timestamp + 320;
      trailer.speed = Math.min(trailer.speed, leader.speed * 0.82);
      trailer.worldY = Math.min(trailer.worldY, leader.worldY - RACE_TUNING.opponentMinForwardGap);

      const pushDir = trailer.currentLaneX >= leader.currentLaneX ? 1 : -1;
      trailer.bumpShift += pushDir * (laneChanged ? 22 : 12);
      leader.bumpShift -= pushDir * 8;
    }
  }
}

function pickClearLaneX(worldY, existing, minGap, roadW) {
  const shuffled = [...TRAFFIC_LANES].sort(() => Math.random() - 0.5);
  for (const lane of shuffled) {
    const candidate = lane * roadW;
    const conflict = existing.some(
      (other) => Math.abs(other.worldY - worldY) < 210 && Math.abs(other.laneX - candidate) < minGap
    );
    if (!conflict) return candidate;
  }
  return shuffled[0] * roadW;
}

function spawnAhead(roadW) {
  while (nextObstacleSpawnY < raceScrollY + RACE_TUNING.trafficLookAhead) {
    const y = nextObstacleSpawnY;
    nextObstacleSpawnY += RACE_TUNING.trafficSpacingMin + Math.random() * RACE_TUNING.trafficSpacingRange;
    if (raceBoosts.some((b) => Math.abs(b.worldY - y) < BOOST_CLEARANCE)) continue;

    raceObstacles.push({
      worldY: y,
      laneX: pickClearLaneX(y, raceObstacles, 90, roadW),
      color: Math.random() < 0.5 ? "white" : "black",
      speed: 0.18 + Math.random() * 0.16,
      removed: false,
    });
  }

  while (nextBoostSpawnY < raceScrollY + RACE_TUNING.trafficLookAhead) {
    const y = nextBoostSpawnY;
    nextBoostSpawnY += 4300 + Math.random() * 2600;
    if (raceObstacles.some((o) => Math.abs(o.worldY - y) < BOOST_CLEARANCE)) continue;

    raceBoosts.push({
      worldY: y,
      laneX: pickClearLaneX(y, raceBoosts, 110, roadW),
      collected: false,
    });
  }

  raceObstacles = raceObstacles.filter((o) => o.worldY > raceScrollY - 500 && !o.removed);
  raceBoosts = raceBoosts.filter((b) => b.worldY > raceScrollY - 500 && !b.collected);
}

function updateTraffic(dt) {
  raceObstacles.forEach((obstacle) => {
    if (!obstacle.removed) obstacle.worldY += obstacle.speed * dt;
  });
}

function roadCenterXAt(worldY, curveAt, W) {
  return W / 2 + curveAt(worldY);
}

function carsOverlap(ax, ay, bx, by, width = 42, height = 35) {
  return Math.abs(ax - bx) < width && Math.abs(ay - by) < height;
}

// --- Пиксельный взрыв (при второй, окончательной аварии) ---
let raceExplosion = null;
function spawnExplosion(x, y) {
  const colors = ["#ff4d4d", "#ffae00", "#fff2a8", "#ffffff"];
  const particles = [];
  for (let i = 0; i < 18; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 1.1 + Math.random() * 2.2;
    particles.push({
      dx: Math.cos(angle) * speed,
      dy: Math.sin(angle) * speed,
      color: colors[i % colors.length],
      size: 4 + Math.random() * 4,
    });
  }
  raceExplosion = { x, y, startTime: performance.now(), particles };
}

function renderExplosion(timestamp) {
  if (!raceExplosion) return;
  const elapsed = timestamp - raceExplosion.startTime;
  const duration = 550;
  if (elapsed > duration) {
    raceExplosion = null;
    return;
  }
  const t = elapsed / duration;
  ctx.globalAlpha = 1 - t;
  raceExplosion.particles.forEach((p) => {
    const px = raceExplosion.x + p.dx * elapsed * 0.25;
    const py = raceExplosion.y + p.dy * elapsed * 0.25;
    ctx.fillStyle = p.color;
    ctx.fillRect(px - p.size / 2, py - p.size / 2, p.size, p.size);
  });
  ctx.globalAlpha = 1;
}

const PLAYER_HIT_FLASH_DURATION = 700;
let raceHitFlashUntil = 0;
let raceBumpCooldownUntil = 0;

function applyTrafficCrash(timestamp, playerScreenX, carY) {
  raceCollisionCount++;
  raceHitFlashUntil = timestamp + PLAYER_HIT_FLASH_DURATION;
  raceSpeed *= 0.35;

  if (raceCollisionCount === 1) {
    raceHearts = 1;
    playSound("mblose");
  } else {
    raceHearts = 0;
    raceSpeed = 0;
    raceScrollY = Math.max(0, raceScrollY - 95);
    spawnExplosion(playerScreenX, carY);
    playSound("crashing");
    stopSound("pitstop_bgm");
    racePhase = "crashed";
  }
}

function handleObstacleCollision(obstacle, timestamp, playerScreenX, carY) {
  obstacle.removed = true;
  applyTrafficCrash(timestamp, playerScreenX, carY);
}

function handleOpponentBump(opponent, timestamp, roadW) {
  if (timestamp < raceBumpCooldownUntil) return;
  raceBumpCooldownUntil = timestamp + RACE_TUNING.opponentBumpCooldown;

  raceSpeed *= 0.82;
  opponent.speed *= 0.82;

  const pushDir = opponent.currentLaneX >= raceCarOffsetX ? 1 : -1;
  opponent.bumpShift += pushDir * 34;
  raceCarOffsetX = clamp(
    raceCarOffsetX - pushDir * 18,
    -roadW / 2 + RACE_TUNING.carHalfWidth,
    roadW / 2 - RACE_TUNING.carHalfWidth
  );
}

function collectBoost(timestamp) {
  playSound("buttstart");
  raceBoostUntil = timestamp + 1200;
  raceSpeed = Math.min(RACE_TUNING.baseMaxSpeed * RACE_TUNING.boostMultiplier, raceSpeed + 0.22);
}

// --- HUD: сердечки жизней (переиспользуем drawPixelHeart с экрана загрузки) ---
function drawRaceHearts(bolide) {
  const pixelSize = 3.4;
  const spacing = 46;
  const x0 = canvas.width - 30 - spacing * 1; // 2 сердечка справа сверху
  const y0 = 34;
  for (let i = 0; i < 2; i++) {
    const filled = i < raceHearts;
    drawPixelHeart(
      x0 + i * spacing,
      y0,
      pixelSize,
      bolide.light,
      filled ? 1 : 0
    );
  }
}

function renderRace(timestamp) {
  if (raceLastTimestamp === null) raceLastTimestamp = timestamp;
  const dt = Math.min(50, timestamp - raceLastTimestamp);
  raceLastTimestamp = timestamp;

  const palette = RACE_PALETTES[raceTimeOfDay];
  const W = canvas.width;
  const H = canvas.height;
  const carY = H * 0.82;
  const driving = racePhase === "driving";
  const crashed = racePhase === "crashed";
  const roadW = LANE.road * palette.roadWidthMult;
  const curveAt = (worldY) => curveOffsetAt(worldY, raceTimeOfDay, raceCurveSeed);

  if (driving) {
    updateRaceSpeed(dt, timestamp, driving);
    updatePlayerSteering(dt, roadW);
    updateOpponents(dt, timestamp, raceScrollY, raceCarOffsetX, roadW);
    updateTraffic(dt);
    spawnAhead(roadW);

    if (keys.Binky) {
      sounds.motor.loop = true;
      sounds.motor.volume = 0.16;
      if (sounds.motor.paused) sounds.motor.play().catch(() => {});
    } else if (!sounds.motor.paused) {
      sounds.motor.pause();
    }
  }

  const kerbW = LANE.kerb;
  const crowdW = LANE.crowd;
  const grassW = LANE.grass;
  const roadLeftRel = -roadW / 2;
  const kerbLeftRel = roadLeftRel - kerbW;
  const crowdLeftRel = kerbLeftRel - crowdW;
  const grassLeftRel = crowdLeftRel - grassW;
  const kerbRightRel = roadW / 2;
  const crowdRightRel = kerbRightRel + kerbW;
  const grassRightRel = crowdRightRel + crowdW;

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.filter = palette.filter;

  for (let y = 0; y < H; y += CURVE_SEGMENT_H) {
    const segH = Math.min(CURVE_SEGMENT_H, H - y);
    const drawH = segH + 1.5;
    const worldY = raceScrollY + y;
    const cx = Math.round(W / 2 + curveAt(worldY));

    drawLayerSegment(grassImg, cx + grassLeftRel, grassW, y, drawH, raceScrollY * 0.4, palette.bg);
    drawLayerSegment(grassImg, cx + grassRightRel, grassW, y, drawH, raceScrollY * 0.4, palette.bg);
    drawLayerSegment(crowdImgTrimmed || crowdImg, cx + crowdLeftRel, crowdW, y, drawH, raceScrollY * 0.7, "#3a3a44", true);
    drawLayerSegment(crowdImgTrimmed || crowdImg, cx + crowdRightRel, crowdW, y, drawH, raceScrollY * 0.7, "#3a3a44");
    drawLayerSegment(kerbImgTrimmed || kerbImg, cx + kerbLeftRel, kerbW, y, drawH, raceScrollY, "#e63946");
    drawLayerSegment(kerbImgTrimmed || kerbImg, cx + kerbRightRel, kerbW, y, drawH, raceScrollY, "#e63946");
    drawLayerSegment(trackImg, cx + roadLeftRel, roadW, y, drawH, raceScrollY, "#4a4a52");
  }

  drawStartStrip(roadW, W / 2 + curveAt(raceScrollY));

  const playerScreenX = roadCenterXAt(raceScrollY + carY, curveAt, W) + raceCarOffsetX;

  raceBoosts.forEach((boost) => {
    const screenY = carY - (boost.worldY - raceScrollY);
    if (screenY < -60 || screenY > H + 60) return;
    const screenX = roadCenterXAt(raceScrollY + screenY, curveAt, W) + boost.laneX;

    if (!boost.collected && driving && carsOverlap(screenX, screenY, playerScreenX, carY, 46, 40)) {
      boost.collected = true;
      collectBoost(timestamp);
    }
    if (boost.collected) return;

    if (spriteReady(vinylBoostImg)) {
      const size = 70;
      ctx.drawImage(vinylBoostImg, screenX - size / 2, screenY - size / 2, size, size);
    } else {
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(screenX, screenY, 30, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  raceOpponents.forEach((opponent) => {
    const screenY = carY - (opponent.worldY - raceScrollY);
    if (screenY < -80 || screenY > H + 80) return;
    const screenX = roadCenterXAt(raceScrollY + screenY, curveAt, W) + opponent.currentLaneX;

    if (driving && carsOverlap(screenX, screenY, playerScreenX, carY, 44, 34)) {
      handleOpponentBump(opponent, timestamp, roadW);
    }

    draw16BitBolide(screenX, screenY, bolides[opponent.bolideIndex], 1.15);
  });

  const invincible = timestamp < raceHitFlashUntil;
  raceObstacles.forEach((obstacle) => {
    if (obstacle.removed) return;
    const screenY = carY - (obstacle.worldY - raceScrollY);
    if (screenY < -80 || screenY > H + 80) return;
    const screenX = roadCenterXAt(raceScrollY + screenY, curveAt, W) + obstacle.laneX;

    if (driving && !invincible && carsOverlap(screenX, screenY, playerScreenX, carY, 42, 34)) {
      handleObstacleCollision(obstacle, timestamp, playerScreenX, carY);
      return;
    }

    draw16BitBolide(screenX, screenY, OBSTACLE_PALETTES[obstacle.color], 1.15);
  });

  ctx.filter = "none";
  if (palette.overlay) {
    ctx.fillStyle = palette.overlay;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();

  const bolide = bolides[selectedBolideIndex];
  const flashing = timestamp < raceHitFlashUntil;
  if (!flashing || Math.floor((raceHitFlashUntil - timestamp) / 80) % 2 === 0) {
    draw16BitBolide(playerScreenX, carY, bolide, 1.15);
  }
  renderExplosion(timestamp);

  if (!driving && !crashed) renderStartLights(timestamp);

  ctx.font = "14px 'Press Start 2P', monospace";
  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(palette.label, 20, 20);
  drawRaceHearts(bolide);

  if (crashed) {
    ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
    ctx.fillRect(0, 0, W, H);
    ctx.font = "22px 'Press Start 2P', monospace";
    ctx.fillStyle = "#ff529c";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CRASHED", W / 2, H / 2);
  }
}

// --- ГЛАВНЫЙ ИГРОВОЙ ЦИКЛ ---
function gameLoop(timestamp) {
  try {
    renderFrame(timestamp);
  } catch (err) {
    console.error("gameLoop render error:", err);
  }
  requestAnimationFrame(gameLoop);
}

function renderFrame(timestamp) {
  if (gameState === "LOADING_SCREEN") {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  } else {
    if (screenBox) screenBox.classList.remove("loading-bg");
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (gameState === "INTRO") {
    if (!introStarted) {
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      if (startTapsDone === 0) {
        ctx.font = "20px 'Press Start 2P', monospace";
        ctx.fillText(
          "PRESS ANY BUTTON TO START",
          canvas.width / 2,
          canvas.height / 2
        );
      } else {
        ctx.font = "20px 'Press Start 2P', monospace";
        ctx.fillText("ONE MORE TIME", canvas.width / 2, canvas.height / 2 - 20);
        ctx.font = "12px 'Press Start 2P', monospace";
        ctx.fillStyle = "#a5a5b5";
        ctx.fillText(
          "TAP AGAIN TO CONTINUE",
          canvas.width / 2,
          canvas.height / 2 + 25
        );
      }
    } else {
      ctx.drawImage(introVideo, 0, 0, canvas.width, canvas.height);
    }
  } else if (gameState === "MAIN_MENU") {
    ctx.drawImage(introVideo, 0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(0, 0, 0, 0.75)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.font = "24px 'Press Start 2P', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (buttonAlpha.START > 0) {
      ctx.fillStyle = selectedMenuIndex === 0 ? "#ffffff" : "#55555c";
      let startText = selectedMenuIndex === 0 ? "> START <" : "START";
      ctx.fillText(startText, canvas.width / 2, canvas.height / 2 - 30);
    }

    if (buttonAlpha.CONTROLS > 0) {
      ctx.fillStyle = selectedMenuIndex === 1 ? "#ffffff" : "#55555c";
      let controlsText = selectedMenuIndex === 1 ? "> CONTROLS <" : "CONTROLS";
      ctx.fillText(controlsText, canvas.width / 2, canvas.height / 2 + 45);
    }
  } else if (gameState === "CONTROLS_SCREEN") {
    ctx.fillStyle = "rgba(0, 0, 0, 0.9)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    ctx.font = "28px 'Press Start 2P', monospace";
    ctx.fillStyle = "#a5a5b5";
    ctx.fillText("HOLD BINKY - GAS", canvas.width / 2, canvas.height / 2 - 50);
    ctx.fillText(
      "D-PAD / A, B - STEER",
      canvas.width / 2,
      canvas.height / 2 + 10
    );

    ctx.font = "24px 'Press Start 2P', monospace";
    ctx.fillStyle = "#ffffff";
    ctx.fillText("> BACK <", canvas.width / 2, canvas.height / 2 + 100);
  } else if (gameState === "SELECT_BOLIDE") {
    if (flagImg.complete && flagImg.naturalWidth !== 0) {
      ctx.drawImage(flagImg, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.fillStyle = "#1e1e24";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    ctx.font = "24px 'Press Start 2P', monospace";
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("SELECT BOLIDE", canvas.width / 2, 45);

    ctx.font = "18px 'Press Start 2P', monospace";
    ctx.fillStyle = "#8e8e93";
    ctx.textAlign = "left";
    ctx.fillText("v BACK", 35, 45);

    const spacing = 140;
    const startX = (canvas.width - (bolides.length - 1) * spacing) / 2;
    const centerY = canvas.height / 2;

    bolides.forEach((bolide, index) => {
      const x = startX + index * spacing;

      if (index === selectedBolideIndex) {
        ctx.fillStyle = bolide.light;
        ctx.fillRect(x - 3, centerY - 110, 6, 10);
        ctx.beginPath();
        ctx.moveTo(x, centerY - 94);
        ctx.lineTo(x - 10, centerY - 104);
        ctx.lineTo(x + 10, centerY - 104);
        ctx.fill();

        draw16BitBolide(x, centerY - 15, bolide);
      } else {
        draw16BitBolide(x, centerY, bolide);
      }
    });

    const currentBolide = bolides[selectedBolideIndex];
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";

    if (!isGoReady) {
      ctx.font = "26px 'Press Start 2P', monospace";
      ctx.fillStyle = currentBolide.light;
      ctx.fillText(
        `[ ${currentBolide.name} ]`,
        canvas.width / 2,
        canvas.height - 60
      );

      ctx.font = "16px 'Press Start 2P', monospace";
      ctx.fillStyle = "#a5a5b5";
      ctx.fillText(
        "PRESS BINKY TO SELECT",
        canvas.width / 2,
        canvas.height - 25
      );
    } else {
      ctx.font = "24px 'Press Start 2P', monospace";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(
        `> GO: ${currentBolide.name} <`,
        canvas.width / 2,
        canvas.height - 55
      );

      ctx.font = "16px 'Press Start 2P', monospace";
      ctx.fillStyle = currentBolide.light;
      ctx.fillText(
        "PRESS BINKY AGAIN TO START!",
        canvas.width / 2,
        canvas.height - 20
      );
    }
  } else if (gameState === "LOADING_SCREEN") {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    let elapsed = timestamp - loadingStartTime;
    if (elapsed > loadingDuration) elapsed = loadingDuration;
    const totalProgress = elapsed / loadingDuration;

    if (elapsed >= loadingDuration) {
      gameState = "RACE";
      if (screenBox) screenBox.classList.remove("loading-bg");
      initRace();
      playSound("s321", false, 1.0);
      playSound("motor", true, 0.5);
    }

    ctx.font = "22px 'Press Start 2P', monospace";
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let dots = ".".repeat(Math.floor(elapsed / 500) % 4);
    ctx.fillText("LOADING" + dots, canvas.width / 2, 140);

    const totalHearts = 5;
    const heartSpacing = 95;
    const heartPixelSize = 4.5;
    const startHeartsX = (canvas.width - (totalHearts - 1) * heartSpacing) / 2;
    const heartsY = canvas.height / 2;

    for (let i = 0; i < totalHearts; i++) {
      const hX = startHeartsX + i * heartSpacing;
      const heartStartProgress = i / totalHearts;
      const heartEndProgress = (i + 1) / totalHearts;

      let heartFill = 0;
      if (totalProgress >= heartEndProgress) {
        heartFill = 1;
      } else if (totalProgress > heartStartProgress) {
        heartFill =
          (totalProgress - heartStartProgress) /
          (heartEndProgress - heartStartProgress);
      }

      drawPixelHeart(hX, heartsY, heartPixelSize, njColors[i], heartFill);
    }

    if (timestamp - lastColorSwitch > 140) {
      colorIndex = (colorIndex + 1) % njColors.length;
      lastColorSwitch = timestamp;
    }

    ctx.font = "22px 'Press Start 2P', monospace";
    ctx.fillStyle = njColors[colorIndex];
    ctx.fillText(
      "breathe, before I speed",
      canvas.width / 2,
      canvas.height - 120
    );
  } else if (gameState === "RACE") {
    renderRace(timestamp);
  }

  document.title = "2026 Retro Racing Game";
}

requestAnimationFrame(gameLoop);
