const canvas = document.querySelector("#game");
const ctx = canvas.getContext("2d");
const healthEl = document.querySelector("#health");
const enemyHealthEl = document.querySelector("#enemyHealth");
const scoreEl = document.querySelector("#score");
const overlay = document.querySelector("#overlay");
const startButton = document.querySelector("#startButton");

const TILE = 1;
const FOV = Math.PI / 3;
const RAYS = 240;
const MAX_DEPTH = 18;
const MOVE_SPEED = 2.8;
const TURN_SPEED = 2.4;
const PLAYER_RADIUS = 0.22;

const keys = new Set();
const map = [
  "############",
  "#..........#",
  "#..#.......#",
  "#..#..##...#",
  "#..........#",
  "#....##....#",
  "#..........#",
  "#...##..#..#",
  "#.......#..#",
  "#..........#",
  "############",
];

let lastTime = 0;
let flashTimer = 0;
let messageTimer = 0;
let message = "";
let gameRunning = false;
let state = createInitialState();

function createInitialState() {
  return {
    player: {
      x: 2.1,
      y: 2.1,
      angle: 0.38,
      health: 100,
      cooldown: 0,
      hurt: 0,
    },
    enemy: {
      x: 9.1,
      y: 8.2,
      angle: Math.PI,
      health: 100,
      cooldown: 0,
      hurt: 0,
      strafe: 1,
      strafeTimer: 1.2,
    },
    score: 0,
    finished: false,
  };
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * scale);
  canvas.height = Math.round(rect.height * scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
}

function startGame() {
  state = createInitialState();
  gameRunning = true;
  overlay.hidden = true;
  lastTime = performance.now();
  updateHud();
  requestAnimationFrame(loop);
}

function loop(now) {
  const delta = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  if (gameRunning) {
    update(delta);
    render();
    requestAnimationFrame(loop);
  }
}

function update(delta) {
  const { player, enemy } = state;
  player.cooldown = Math.max(0, player.cooldown - delta);
  enemy.cooldown = Math.max(0, enemy.cooldown - delta);
  player.hurt = Math.max(0, player.hurt - delta);
  enemy.hurt = Math.max(0, enemy.hurt - delta);
  flashTimer = Math.max(0, flashTimer - delta);
  messageTimer = Math.max(0, messageTimer - delta);

  handlePlayerInput(delta);
  updateEnemy(delta);
  updateHud();
}

function handlePlayerInput(delta) {
  const player = state.player;
  let move = 0;

  if (keys.has("ArrowLeft")) player.angle -= TURN_SPEED * delta;
  if (keys.has("ArrowRight")) player.angle += TURN_SPEED * delta;
  if (keys.has("ArrowUp")) move += MOVE_SPEED * delta;
  if (keys.has("ArrowDown")) move -= MOVE_SPEED * delta;

  if (move !== 0) {
    moveActor(player, Math.cos(player.angle) * move, Math.sin(player.angle) * move);
  }
}

function updateEnemy(delta) {
  const { player, enemy } = state;
  if (enemy.health <= 0 || state.finished) return;

  enemy.strafeTimer -= delta;
  if (enemy.strafeTimer <= 0) {
    enemy.strafe *= -1;
    enemy.strafeTimer = 0.9 + Math.random() * 1.2;
  }

  const dx = player.x - enemy.x;
  const dy = player.y - enemy.y;
  const distance = Math.hypot(dx, dy);
  enemy.angle = Math.atan2(dy, dx);

  const canSeePlayer = hasLineOfSight(enemy.x, enemy.y, player.x, player.y);
  if (canSeePlayer) {
    const desiredDistance = distance > 4.3 ? 1 : distance < 2.3 ? -1 : 0;
    const forwardX = Math.cos(enemy.angle) * desiredDistance;
    const forwardY = Math.sin(enemy.angle) * desiredDistance;
    const strafeX = Math.cos(enemy.angle + Math.PI / 2) * enemy.strafe * 0.68;
    const strafeY = Math.sin(enemy.angle + Math.PI / 2) * enemy.strafe * 0.68;
    moveActor(enemy, (forwardX + strafeX) * delta * 1.55, (forwardY + strafeY) * delta * 1.55);

    if (distance < 7.5 && enemy.cooldown <= 0) {
      damagePlayer(10 + Math.round(Math.random() * 6));
      enemy.cooldown = 0.95;
    }
  } else {
    const wanderAngle = enemy.angle + enemy.strafe * Math.PI * 0.45;
    moveActor(enemy, Math.cos(wanderAngle) * delta * 0.8, Math.sin(wanderAngle) * delta * 0.8);
  }
}

function shoot() {
  const { player, enemy } = state;
  if (!gameRunning || state.finished || player.cooldown > 0) return;

  player.cooldown = 0.34;
  flashTimer = 0.08;

  if (enemy.health <= 0) return;

  const angleToEnemy = Math.atan2(enemy.y - player.y, enemy.x - player.x);
  const angleDelta = Math.abs(normalizeAngle(angleToEnemy - player.angle));
  const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
  const aimAssist = Math.atan2(0.42, distance);

  if (angleDelta < aimAssist && hasLineOfSight(player.x, player.y, enemy.x, enemy.y)) {
    const damage = distance < 4 ? 28 : 22;
    enemy.health = Math.max(0, enemy.health - damage);
    enemy.hurt = 0.18;
    showMessage(`Hit! -${damage}`);

    if (enemy.health === 0) {
      state.score += 1;
      finishGame("Victory", "You won the arena duel. Hit restart to play again.");
    }
  } else {
    showMessage("Miss");
  }

  updateHud();
}

function damagePlayer(amount) {
  if (state.finished) return;

  state.player.health = Math.max(0, state.player.health - amount);
  state.player.hurt = 0.22;
  showMessage(`Enemy hit you! -${amount}`);

  if (state.player.health === 0) {
    finishGame("Defeat", "The computer opponent won this round. Try again.");
  }
}

function finishGame(title, text) {
  state.finished = true;
  gameRunning = false;
  overlay.hidden = false;
  overlay.querySelector("h2").textContent = title;
  overlay.querySelector("p").textContent = text;
  startButton.textContent = "Restart Game";
  updateHud();
}

function showMessage(text) {
  message = text;
  messageTimer = 0.75;
}

function moveActor(actor, dx, dy) {
  const nextX = actor.x + dx;
  const nextY = actor.y + dy;

  if (!isBlocked(nextX, actor.y)) actor.x = nextX;
  if (!isBlocked(actor.x, nextY)) actor.y = nextY;
}

function isBlocked(x, y) {
  const cells = [
    [x - PLAYER_RADIUS, y - PLAYER_RADIUS],
    [x + PLAYER_RADIUS, y - PLAYER_RADIUS],
    [x - PLAYER_RADIUS, y + PLAYER_RADIUS],
    [x + PLAYER_RADIUS, y + PLAYER_RADIUS],
  ];

  return cells.some(([cellX, cellY]) => wallAt(cellX, cellY));
}

function wallAt(x, y) {
  const gridX = Math.floor(x / TILE);
  const gridY = Math.floor(y / TILE);
  return map[gridY]?.[gridX] === "#";
}

function hasLineOfSight(x1, y1, x2, y2) {
  const distance = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.ceil(distance / 0.08);

  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    if (wallAt(lerp(x1, x2, t), lerp(y1, y2, t))) return false;
  }

  return true;
}

function castRay(angle) {
  const { player } = state;
  let distance = 0;

  while (distance < MAX_DEPTH) {
    const x = player.x + Math.cos(angle) * distance;
    const y = player.y + Math.sin(angle) * distance;

    if (wallAt(x, y)) {
      return { distance, x, y };
    }

    distance += 0.025;
  }

  return {
    distance: MAX_DEPTH,
    x: player.x + Math.cos(angle) * MAX_DEPTH,
    y: player.y + Math.sin(angle) * MAX_DEPTH,
  };
}

function render() {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const skyGradient = ctx.createLinearGradient(0, 0, 0, height * 0.5);
  skyGradient.addColorStop(0, "#101b34");
  skyGradient.addColorStop(1, "#1f2e57");

  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = skyGradient;
  ctx.fillRect(0, 0, width, height / 2);

  const floorGradient = ctx.createLinearGradient(0, height / 2, 0, height);
  floorGradient.addColorStop(0, "#1c2030");
  floorGradient.addColorStop(1, "#080a10");
  ctx.fillStyle = floorGradient;
  ctx.fillRect(0, height / 2, width, height / 2);

  drawFloorGrid(width, height);
  const depthBuffer = drawWalls(width, height);
  drawEnemy(width, height, depthBuffer);
  drawCrosshair(width, height);
  drawWeapon(width, height);
  drawMiniMap(width, height);
  drawFeedback(width, height);
}

function drawWalls(width, height) {
  const depthBuffer = [];
  const stripWidth = width / RAYS + 1;

  for (let i = 0; i < RAYS; i += 1) {
    const rayAngle = state.player.angle - FOV / 2 + (i / (RAYS - 1)) * FOV;
    const hit = castRay(rayAngle);
    const correctedDistance = Math.max(0.0001, hit.distance * Math.cos(rayAngle - state.player.angle));
    const wallHeight = Math.min(height * 1.8, height / correctedDistance);
    const shade = Math.max(35, 210 - correctedDistance * 18);
    const edge = Math.abs((hit.x % 1) - 0.5) < 0.04 || Math.abs((hit.y % 1) - 0.5) < 0.04;

    depthBuffer[i] = correctedDistance;
    ctx.fillStyle = `rgb(${Math.round(shade * 0.45)}, ${Math.round(shade * 0.62)}, ${Math.round(shade)})`;
    ctx.fillRect(i * (width / RAYS), height / 2 - wallHeight / 2, stripWidth, wallHeight);

    if (edge) {
      ctx.fillStyle = "rgba(77, 240, 255, 0.12)";
      ctx.fillRect(i * (width / RAYS), height / 2 - wallHeight / 2, 1, wallHeight);
    }
  }

  return depthBuffer;
}

function drawEnemy(width, height, depthBuffer) {
  const { player, enemy } = state;
  if (enemy.health <= 0) return;

  const dx = enemy.x - player.x;
  const dy = enemy.y - player.y;
  const distance = Math.hypot(dx, dy);
  const angleToEnemy = normalizeAngle(Math.atan2(dy, dx) - player.angle);

  if (Math.abs(angleToEnemy) > FOV / 2 + 0.25 || !hasLineOfSight(player.x, player.y, enemy.x, enemy.y)) {
    return;
  }

  const screenX = (0.5 + angleToEnemy / FOV) * width;
  const spriteHeight = Math.min(height * 0.78, height / distance * 0.82);
  const spriteWidth = spriteHeight * 0.52;
  const bufferIndex = Math.floor((screenX / width) * RAYS);

  if (depthBuffer[bufferIndex] && depthBuffer[bufferIndex] < distance - 0.35) return;

  const x = screenX - spriteWidth / 2;
  const y = height / 2 - spriteHeight * 0.52;
  const hurtBoost = enemy.hurt > 0 ? 1 : 0;

  ctx.save();
  ctx.shadowColor = hurtBoost ? "rgba(255, 79, 121, 0.8)" : "rgba(77, 240, 255, 0.45)";
  ctx.shadowBlur = hurtBoost ? 28 : 18;

  ctx.fillStyle = hurtBoost ? "#ff4f79" : "#f3f6ff";
  ctx.beginPath();
  ctx.ellipse(screenX, y + spriteHeight * 0.18, spriteWidth * 0.32, spriteHeight * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = hurtBoost ? "#ff8aa5" : "#4df0ff";
  ctx.fillRect(x + spriteWidth * 0.18, y + spriteHeight * 0.34, spriteWidth * 0.64, spriteHeight * 0.42);

  ctx.strokeStyle = "#101526";
  ctx.lineWidth = Math.max(2, spriteWidth * 0.08);
  ctx.beginPath();
  ctx.moveTo(x + spriteWidth * 0.2, y + spriteHeight * 0.82);
  ctx.lineTo(x + spriteWidth * 0.02, y + spriteHeight);
  ctx.moveTo(x + spriteWidth * 0.8, y + spriteHeight * 0.82);
  ctx.lineTo(x + spriteWidth * 0.98, y + spriteHeight);
  ctx.stroke();
  ctx.restore();

  drawEnemyHealthBar(x, y - 18, spriteWidth, enemy.health);
}

function drawEnemyHealthBar(x, y, width, health) {
  ctx.fillStyle = "rgba(0, 0, 0, 0.55)";
  ctx.fillRect(x, y, width, 7);
  ctx.fillStyle = "#ff4f79";
  ctx.fillRect(x, y, width * (health / 100), 7);
}

function drawFloorGrid(width, height) {
  ctx.strokeStyle = "rgba(77, 240, 255, 0.08)";
  ctx.lineWidth = 1;

  for (let y = height * 0.58; y < height; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  for (let x = -width; x < width * 2; x += 72) {
    ctx.beginPath();
    ctx.moveTo(width / 2, height / 2);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
}

function drawCrosshair(width, height) {
  const cx = width / 2;
  const cy = height / 2;

  ctx.strokeStyle = "rgba(255, 255, 255, 0.88)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 16, cy);
  ctx.lineTo(cx - 5, cy);
  ctx.moveTo(cx + 5, cy);
  ctx.lineTo(cx + 16, cy);
  ctx.moveTo(cx, cy - 16);
  ctx.lineTo(cx, cy - 5);
  ctx.moveTo(cx, cy + 5);
  ctx.lineTo(cx, cy + 16);
  ctx.stroke();
}

function drawWeapon(width, height) {
  const recoil = state.player.cooldown > 0 ? 12 * state.player.cooldown : 0;
  const baseY = height - recoil;

  ctx.fillStyle = "#151b2f";
  ctx.beginPath();
  ctx.moveTo(width * 0.48, baseY);
  ctx.lineTo(width * 0.57, baseY);
  ctx.lineTo(width * 0.54, height * 0.74);
  ctx.lineTo(width * 0.5, height * 0.74);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#4df0ff";
  ctx.fillRect(width * 0.515, height * 0.76 - recoil, width * 0.025, height * 0.16);

  if (flashTimer > 0) {
    ctx.fillStyle = "rgba(255, 209, 102, 0.82)";
    ctx.beginPath();
    ctx.arc(width / 2, height * 0.68, 30 * (flashTimer / 0.08), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMiniMap(width, height) {
  const size = Math.min(154, width * 0.22);
  const cell = size / map[0].length;
  const x = width - size - 18;
  const y = height - map.length * cell - 18;

  ctx.save();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = "rgba(3, 6, 12, 0.72)";
  ctx.fillRect(x - 8, y - 8, size + 16, map.length * cell + 16);

  map.forEach((row, rowIndex) => {
    [...row].forEach((tile, columnIndex) => {
      ctx.fillStyle = tile === "#" ? "#263658" : "rgba(255, 255, 255, 0.05)";
      ctx.fillRect(x + columnIndex * cell, y + rowIndex * cell, cell - 1, cell - 1);
    });
  });

  drawMapDot(x + state.player.x * cell, y + state.player.y * cell, "#4df0ff");
  drawMapDot(x + state.enemy.x * cell, y + state.enemy.y * cell, "#ff4f79");
  ctx.restore();
}

function drawMapDot(x, y, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, 4, 0, Math.PI * 2);
  ctx.fill();
}

function drawFeedback(width, height) {
  if (state.player.hurt > 0) {
    ctx.fillStyle = `rgba(255, 79, 121, ${state.player.hurt * 1.4})`;
    ctx.fillRect(0, 0, width, height);
  }

  if (messageTimer > 0) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, messageTimer * 2);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 22px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(message, width / 2, height * 0.28);
    ctx.restore();
  }
}

function updateHud() {
  healthEl.textContent = state.player.health;
  enemyHealthEl.textContent = state.enemy.health;
  scoreEl.textContent = state.score;
}

function normalizeAngle(angle) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

window.addEventListener("resize", () => {
  resizeCanvas();
  render();
});

window.addEventListener("keydown", (event) => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) {
    event.preventDefault();
  }

  if (event.code === "Space") {
    shoot();
    return;
  }

  keys.add(event.code);
});

window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
});

startButton.addEventListener("click", startGame);

resizeCanvas();
render();
updateHud();
