const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const bgm = document.getElementById('bgm');
let musicStarted = false;
function tryStartMusic() {
  if (!musicStarted) {
    musicStarted = true;
    bgm.play().catch(() => {});
  }
}

// --- World + physics ---
const WORLD_WIDTH = 4000;
const WORLD_HEIGHT = 540;
const GRAVITY = 0.7;
const MOVE_SPEED = 4.2;
const JUMP_SPEED = -14;

const keys = {};
window.addEventListener('keydown', e => {
  keys[e.code] = true;
  tryStartMusic();
});
window.addEventListener('keyup', e => {
  keys[e.code] = false;
});

// --- Sprig sprite sheet (5 equal frames) ---
const sprigImg = new Image();
sprigImg.src = 'sprig_sprites.png';

const sprigAnim = {
  frameCount: 5,
  frameWidth: 0,
  frameHeight: 0,
  frame: 0,
  timer: 0,
  speed: 0.12
};

const player = {
  x: 200,
  y: 0,
  w: 64,
  h: 64,
  vx: 0,
  vy: 0,
  onGround: false,
  facing: 1,
  talkCooldown: 0,
  nearNpc: null,
  hurtTimer: 0
};

// --- Ground / mountain ---
function groundHeight(x) {
  if (x < 0) x = 0;
  if (x > WORLD_WIDTH) x = WORLD_WIDTH;

  if (x < 600) {
    return 480; // jungle floor
  } else if (x < 3200) {
    const t = (x - 600) / (3200 - 600);
    return 480 - t * 320; // slope up
  } else {
    return 160; // summit
  }
}

// --- NPC raptors (soft & friendly) ---
const npcs = [
  { x: 350,  y: 0, w: 60, h: 60, name: 'Auryn', text: 'The jungle knows your name, Sprig.', colorBody: '#35f0ff', colorCrystal: '#a8fffb' },
  { x: 1700, y: 0, w: 60, h: 60, name: 'Luma', text: 'The mountain listens when you breathe.', colorBody: '#ff8cf5', colorCrystal: '#ffd5ff' },
  { x: 3200, y: 0, w: 60, h: 60, name: 'Kael', text: 'The Chromatic Stone waits at the summit.', colorBody: '#7cff9a', colorCrystal: '#e4ffcf' }
];

// --- Enemies (reduced: 1 of each type) ---
const corrupted = [
  { x: 900, y: 0, w: 50, h: 60, phase: Math.random() }
];

const rogueRaptors = [
  { x: 1300, y: 0, w: 60, h: 60, dir: 1, minX: 1250, maxX: 1450 }
];

const neonBeasts = [
  { x: 700, y: 0, w: 40, h: 35, dir: 1, minX: 650, maxX: 800 }
];

// --- Fauna (ambient + reactive) ---
const ambientFauna = [];
const reactiveFauna = [];

function initFauna() {
  for (let i = 0; i < 25; i++) {
    ambientFauna.push({
      type: Math.random() < 0.5 ? 'firefly' : 'orb',
      x: Math.random() * WORLD_WIDTH,
      y: 60 + Math.random() * 200,
      phase: Math.random() * Math.PI * 2
    });
  }
  for (let i = 0; i < 18; i++) {
    reactiveFauna.push({
      type: Math.random() < 0.5 ? 'lizard' : 'bird',
      x: 200 + Math.random() * (WORLD_WIDTH - 400),
      y: 0,
      scared: false,
      vx: 0
    });
  }
}
initFauna();

// --- Heartbeat glow ---
function getHeartbeat(t) {
  const bpm = 24;
  const beatTime = 60 / bpm;
  const phase = (t % beatTime) / beatTime;
  const intensity = phase < 0.15
    ? 0.4 + (1 - phase / 0.15) * 0.8
    : 0.4 * (1 - (phase - 0.15) / 0.85);
  return Math.max(0, intensity);
}

// --- Camera ---
const camera = { x: 0, y: 0 };

// --- Helpers ---
function rectIntersect(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

// --- Update ---
function update(dt, t) {
  // Movement input
  player.vx = 0;
  if (keys['ArrowLeft'] || keys['KeyA']) {
    player.vx = -MOVE_SPEED;
    player.facing = -1;
  }
  if (keys['ArrowRight'] || keys['KeyD']) {
    player.vx = MOVE_SPEED;
    player.facing = 1;
  }
  if ((keys['Space'] || keys['ArrowUp'] || keys['KeyW']) && player.onGround) {
    player.vy = JUMP_SPEED;
    player.onGround = false;
  }

  // Gravity
  player.vy += GRAVITY;

  // Horizontal
  player.x += player.vx;
  if (player.x < 0) player.x = 0;
  if (player.x + player.w > WORLD_WIDTH) player.x = WORLD_WIDTH - player.w;

  // Vertical
  player.y += player.vy;

  // Hitbox fix: feet on ground, not floating
  const groundY = groundHeight(player.x + player.w / 2);
  const footOffset = player.h * 0.25; // lower collision box a bit

  if (player.y + player.h - footOffset > groundY) {
    player.y = groundY - (player.h - footOffset);
    player.vy = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }

  // Scale Sprig after sprite loads (2.5x)
  if (sprigImg.complete && sprigImg.naturalWidth > 0 && sprigAnim.frameWidth === 0) {
    sprigAnim.frameWidth = sprigImg.width / sprigAnim.frameCount;
    sprigAnim.frameHeight = sprigImg.height;
    player.w = sprigAnim.frameWidth * 2.5;
    player.h = sprigAnim.frameHeight * 2.5;
  }

  // NPCs on ground
  for (const npc of npcs) {
    const gy = groundHeight(npc.x + npc.w / 2);
    npc.y = gy - npc.h;
  }

  // Enemies on ground / patrol
  for (const c of corrupted) {
    const gy = groundHeight(c.x + c.w / 2);
    c.y = gy - c.h;
  }

  for (const r of rogueRaptors) {
    r.x += r.dir * 2.4;
    if (r.x < r.minX) { r.x = r.minX; r.dir = 1; }
    if (r.x + r.w > r.maxX) { r.x = r.maxX - r.w; r.dir = -1; }
    const gy = groundHeight(r.x + r.w / 2);
    r.y = gy - r.h;
  }

  for (const b of neonBeasts) {
    b.x += b.dir * 1.8;
    if (b.x < b.minX) { b.x = b.minX; b.dir = 1; }
    if (b.x + b.w > b.maxX) { b.x = b.maxX - b.w; b.dir = -1; }
    const gy = groundHeight(b.x + b.w / 2);
    b.y = gy - b.h;
  }

  // Enemy collision (simple knockback)
  if (player.hurtTimer > 0) player.hurtTimer -= dt;
  const allEnemies = [...corrupted, ...rogueRaptors, ...neonBeasts];
  for (const e of allEnemies) {
    if (rectIntersect(player, e) && player.hurtTimer <= 0) {
      player.hurtTimer = 1.0;
      player.vx = -player.facing * 6;
      player.vy = -10;
    }
  }

  // Fauna
  for (const f of ambientFauna) {
    f.phase += dt * 0.8;
    if (f.type === 'firefly') {
      f.y += Math.sin(f.phase) * 0.2;
      f.x += Math.cos(f.phase * 0.5) * 0.2;
    } else {
      f.y += Math.sin(f.phase * 0.7) * 0.3;
    }
  }

  for (const f of reactiveFauna) {
    const gy = groundHeight(f.x);
    f.y = f.type === 'lizard' ? gy - 10 : gy - 40;

    const dx = (player.x + player.w / 2) - f.x;
    const dy = (player.y + player.h / 2) - f.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (!f.scared && dist < 120) {
      f.scared = true;
      f.vx = dx > 0 ? -4 : 4;
    }

    if (f.scared) {
      f.x += f.vx;
      if (f.type === 'bird') f.y -= 1.2;
      if (f.x < 0 || f.x > WORLD_WIDTH || f.y < -100) {
        f.scared = false;
        f.vx = 0;
        f.x = 200 + Math.random() * (WORLD_WIDTH - 400);
      }
    }
  }

  // NPC interaction
  player.nearNpc = null;
  for (const npc of npcs) {
    if (Math.abs(player.x - npc.x) < 80 && Math.abs(player.y - npc.y) < 80) {
      player.nearNpc = npc;
      break;
    }
  }

  if (player.talkCooldown > 0) player.talkCooldown -= dt;
  if (player.nearNpc && (keys['KeyE'] || keys['Enter']) && player.talkCooldown <= 0) {
    alert(player.nearNpc.name + ':\n\n' + player.nearNpc.text);
    player.talkCooldown = 0.5;
  }

  // Camera follow
  const targetCamX = player.x + player.w / 2 - canvas.width / 2;
  camera.x += (targetCamX - camera.x) * 0.1;
  if (camera.x < 0) camera.x = 0;
  if (camera.x + canvas.width > WORLD_WIDTH) {
    camera.x = WORLD_WIDTH - canvas.width;
  }
  camera.y = 0;

  // Sprig animation
  if (sprigImg.complete && sprigAnim.frameWidth > 0) {
    if (Math.abs(player.vx) > 0.1 && player.onGround) {
      sprigAnim.timer += dt;
      if (sprigAnim.timer >= sprigAnim.speed) {
        sprigAnim.timer = 0;
        sprigAnim.frame = (sprigAnim.frame + 1) % sprigAnim.frameCount;
      }
    } else {
      sprigAnim.frame = 0;
      sprigAnim.timer = 0;
    }
  }
}

// --- Drawing ---

function drawParallaxJungle(t) {
  const heartbeat = getHeartbeat(t);

  // Sky
  const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
  g.addColorStop(0, `rgba(${20 + heartbeat*80}, ${40 + heartbeat*40}, 120, 1)`);
  g.addColorStop(0.5, '#0b1024');
  g.addColorStop(1, '#120f1f');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Far layer
  ctx.save();
  ctx.translate(-camera.x * 0.15, 0);
  ctx.fillStyle = 'rgba(10, 20, 60, 0.9)';
  for (let i = -1; i < 15; i++) {
    const baseX = i * 400;
    ctx.beginPath();
    ctx.moveTo(baseX, 260);
    ctx.lineTo(baseX + 120, 120);
    ctx.lineTo(baseX + 260, 260);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = `rgba(80, 160, 255, ${0.15 + heartbeat * 0.2})`;
    ctx.beginPath();
    ctx.moveTo(baseX + 80, 200);
    ctx.lineTo(baseX + 100, 120);
    ctx.lineTo(baseX + 120, 200);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Mid layer
  ctx.save();
  ctx.translate(-camera.x * 0.3, 0);
  for (let i = -1; i < 20; i++) {
    const baseX = i * 220;

    ctx.strokeStyle = 'rgba(20, 80, 80, 0.9)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(baseX + 80, 540);
    ctx.lineTo(baseX + 80, 260);
    ctx.stroke();

    ctx.strokeStyle = `rgba(120, 255, 220, ${0.3 + heartbeat * 0.3})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let y = 260; y < 540; y += 30) {
      const x = baseX + 80 + Math.sin((y * 0.08) + i) * 20;
      if (y === 260) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = `rgba(80, 255, 180, ${0.25 + heartbeat * 0.2})`;
    for (let j = 0; j < 4; j++) {
      const lx = baseX + 40 + j * 25;
      const ly = 240 + Math.sin(t * 0.8 + j) * 6;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 24, 10, Math.PI / 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Near vines
  ctx.save();
  ctx.translate(-camera.x * 0.45, 0);
  ctx.strokeStyle = `rgba(120, 255, 200, 0.25)`;
  ctx.lineWidth = 2;
  for (let i = -1; i < 25; i++) {
    const baseX = i * 160;
    ctx.beginPath();
    for (let y = 0; y < 260; y += 20) {
      const x = baseX + 40 + Math.sin((y * 0.12) + t + i) * 18;
      if (y === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Ambient particles
  ctx.save();
  ctx.translate(-camera.x * 0.25, 0);
  for (let i = 0; i < 40; i++) {
    const px = (i * 180 + (t * 20)) % (WORLD_WIDTH + 200) - 100;
    const py = 80 + (i % 8) * 40 + Math.sin(t * 0.7 + i) * 10;
    ctx.fillStyle = `rgba(200, 255, 255, ${0.15 + 0.25 * Math.sin(t * 2 + i)})`;
    ctx.beginPath();
    ctx.arc(px - camera.x * 0.25, py, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawMountain(t) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  const heartbeat = getHeartbeat(t);

  ctx.beginPath();
  ctx.moveTo(0, WORLD_HEIGHT);
  for (let x = 0; x <= WORLD_WIDTH; x += 20) {
    const y = groundHeight(x);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(WORLD_WIDTH, WORLD_HEIGHT);
  ctx.closePath();

  const mg = ctx.createLinearGradient(0, 200, 0, WORLD_HEIGHT);
  mg.addColorStop(0, `rgba(40,60,120,1)`);
  mg.addColorStop(1, `rgba(10,10,30,1)`);
  ctx.fillStyle = mg;
  ctx.fill();

  ctx.lineWidth = 3;
  ctx.strokeStyle = `rgba(120,220,255,${0.2 + heartbeat * 0.4})`;
  for (let i = 0; i < 7; i++) {
    ctx.beginPath();
    let first = true;
    for (let x = 200 + i * 400; x <= 200 + i * 400 + 220; x += 20) {
      const y = groundHeight(x) - 40 - Math.sin((x + i * 50) * 0.02) * 20;
      if (first) {
        ctx.moveTo(x, y);
        first = false;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();
  }

  ctx.restore();
}

function drawFauna(t) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  for (const f of ambientFauna) {
    if (f.type === 'firefly') {
      ctx.fillStyle = 'rgba(255, 255, 200, 0.8)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = 'rgba(180, 240, 255, 0.7)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const f of reactiveFauna) {
    if (f.type === 'lizard') {
      ctx.fillStyle = '#7cff9a';
      ctx.fillRect(f.x - 8, f.y - 4, 16, 8);
      ctx.fillRect(f.x + 4, f.y - 2, 6, 4);
    } else {
      ctx.fillStyle = '#ffe97c';
      ctx.beginPath();
      ctx.ellipse(f.x, f.y, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      ctx.fillRect(f.x - 3, f.y - 2, 2, 2);
    }
  }

  ctx.restore();
}

function drawNPCs(t) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  const heartbeat = getHeartbeat(t);

  for (const npc of npcs) {
    ctx.fillStyle = npc.colorBody;
    ctx.beginPath();
    ctx.ellipse(npc.x + npc.w / 2, npc.y + npc.h / 2, npc.w / 2, npc.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(npc.x + npc.w / 2, npc.y + npc.h / 2 - 20, npc.w / 3, npc.h / 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = `rgba(255,255,255,${0.4 + heartbeat * 0.4})`;
    ctx.beginPath();
    ctx.moveTo(npc.x + npc.w / 2, npc.y + npc.h / 2 - 40);
    ctx.lineTo(npc.x + npc.w / 2 + 10, npc.y + npc.h / 2 - 20);
    ctx.lineTo(npc.x + npc.w / 2 - 10, npc.y + npc.h / 2 - 20);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = npc.colorCrystal;
    ctx.beginPath();
    ctx.moveTo(npc.x + npc.w / 2, npc.y + npc.h / 2 - 4);
    ctx.lineTo(npc.x + npc.w / 2 + 8, npc.y + npc.h / 2 + 8);
    ctx.lineTo(npc.x + npc.w / 2, npc.y + npc.h / 2 + 16);
    ctx.lineTo(npc.x + npc.w / 2 - 8, npc.y + npc.h / 2 + 8);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#000';
    ctx.fillRect(npc.x + npc.w / 2 - 10, npc.y + npc.h / 2 - 24, 4, 4);
    ctx.fillRect(npc.x + npc.w / 2 + 6, npc.y + npc.h / 2 - 24, 4, 4);

    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    const labelWidth = npc.name.length * 6 + 10;
    ctx.fillRect(npc.x + npc.w / 2 - labelWidth / 2, npc.y - 24, labelWidth, 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = '10px system-ui';
    ctx.fillText(npc.name, npc.x + npc.w / 2 - labelWidth / 2 + 5, npc.y - 12);
  }

  ctx.restore();
}

function drawEnemies(t) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  const heartbeat = getHeartbeat(t);

  for (const c of corrupted) {
    const pulse = 0.4 + 0.4 * Math.sin(t * 4 + c.phase * 10);
    ctx.fillStyle = `rgba(180, 240, 255, ${0.5 + pulse * 0.5})`;
    ctx.beginPath();
    ctx.moveTo(c.x + c.w / 2, c.y);
    ctx.lineTo(c.x + c.w, c.y + c.h / 2);
    ctx.lineTo(c.x + c.w / 2, c.y + c.h);
    ctx.lineTo(c.x, c.y + c.h / 2);
    ctx.closePath();
    ctx.fill();
  }

  for (const r of rogueRaptors) {
    ctx.fillStyle = '#ff5577';
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffb3c7';
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2 - 18, r.w / 3, r.h / 3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#000';
    ctx.fillRect(r.x + r.w / 2 - 10, r.y + r.h / 2 - 22, 4, 4);
    ctx.fillRect(r.x + r.w / 2 + 6, r.y + r.h / 2 - 22, 4, 4);
  }

  for (const b of neonBeasts) {
    ctx.fillStyle = '#7cffea';
    ctx.fillRect(b.x, b.y + 10, b.w, b.h - 10);
    ctx.fillRect(b.x + 6, b.y, b.w - 12, 14);
    ctx.fillStyle = '#000';
    ctx.fillRect(b.x + 10, b.y + 4, 4, 4);
  }

  ctx.restore();
}

function drawPlayer(t) {
  ctx.save();
  ctx.translate(-camera.x, -camera.y);

  if (sprigImg.complete && sprigAnim.frameWidth > 0) {
    const sx = sprigAnim.frame * sprigAnim.frameWidth;
    const sy = 0;
    const sw = sprigAnim.frameWidth;
    const sh = sprigAnim.frameHeight;

    ctx.save();
    ctx.translate(player.x + player.w / 2, player.y + player.h / 2);
    ctx.scale(player.facing, 1);
    if (player.hurtTimer > 0) {
      ctx.globalAlpha = 0.4 + 0.6 * Math.sin(t * 20);
    }
    ctx.drawImage(
      sprigImg,
      sx, sy, sw, sh,
      -player.w / 2,
      -player.h / 2,
      player.w,
      player.h
    );
    ctx.restore();
  } else {
    ctx.fillStyle = '#7cff9c';
    ctx.fillRect(player.x, player.y, player.w, player.h);
  }

  if (player.nearNpc) {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(player.x - 10, player.y - 30, 110, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '12px system-ui';
    ctx.fillText('Press E to talk', player.x - 4, player.y - 16);
  }

  ctx.restore();
}

function drawSummitGlow(t) {
  const heartbeat = getHeartbeat(t);
  ctx.fillStyle = `rgba(180, 255, 255, ${0.08 + heartbeat * 0.15})`;
  ctx.fillRect(0, 0, canvas.width, 80);
}

function draw(t) {
  drawParallaxJungle(t);
  drawMountain(t);
  drawFauna(t);
  drawNPCs(t);
  drawEnemies(t);
  drawPlayer(t);
  drawSummitGlow(t);
}

// --- Main loop ---
let lastTime = 0;
function loop(timestamp) {
  const t = timestamp / 1000;
  const dt = Math.min((timestamp - lastTime) / 1000, 0.05);
  lastTime = timestamp;
  update(dt, t);
  draw(t);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
