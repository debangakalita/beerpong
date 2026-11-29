// Beer Pong, 2D side view.
// Gameplay numbers are the original game's: everything runs in a fixed 800x600 world
// at 60 ticks per second, whatever the screen size or refresh rate.
{
const W = 800, H = 600, TICK = 1 / 60;

const RULES = {
    tableY: 450,
    ballStart: { x: 50, y: 400 },
    ballR: 8,
    gravity: 0.5,             // px per tick^2
    bounceDecay: 0.7,
    friction: 0.95,           // horizontal speed kept on each table bounce
    previewSpeed: 15,         // the original preview arc's fixed speed
    maxPower: 20,
    meterSpeed: 0.015,        // per tick
    angleMin: 30, angleMax: 60, angleSpeed: 2,
    maxShotTicks: 10 * 60,    // hidden safety limit; shots normally end when the ball settles
    restSpeed: 0.3,           // a rolling ball slower than this has stopped
    minScoringBounce: 5.7,    // upward speed for the ball centre to rise back over a cup rim (32 px)
    resetTicks: 60,           // 1 second pause before the next shot
    cupW: 30, cupH: 40, rimH: 5,
    cupXs: [600, 650, 700],
    points: 100,
    subSteps: 4               // collision checks per tick, so fast balls can't skip a cup
};
const THROWS_PER_TURN = 2;
const C = { night: '#0f1f26', deep: '#081217', bulb: '#ffc66b', chalk: '#f3efe6', beer: '#e0a030' };
// Cup colours: solo and Player 1 red, Player 2 blue.
const CUP_COLORS = [
    { dark: '#9e1a1f', main: '#d7262b', light: '#e64a46', lip: '#f04d4a' },
    { dark: '#163f8f', main: '#1f5fd6', light: '#4a82e6', lip: '#5a8ff0' }
];

const $ = id => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');
const coarse = window.matchMedia('(pointer: coarse)').matches;

// ---------- Screen fit ----------
let scale = 1;
function fit() {
    const r = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(r.width * dpr);
    canvas.height = Math.round(r.height * dpr);
    scale = canvas.width / W;
    bg = null; // redraw cached background at new size
}
window.addEventListener('resize', fit);

// ---------- Sound (synthesised) ----------
let ac = null;
function audio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
}
function tone(freq, dur, vol) {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    o.start(t); o.stop(t + dur);
}
function plop() {
    if (!ac) return;
    const len = 0.25, buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0.5;
    src.connect(f).connect(g).connect(ac.destination);
    src.start();
    tone(320, 0.12, 0.25);
}

// ---------- State ----------
const S = {
    mode: 'solo', players: [], cur: 0, turnThrows: 0,
    phase: 'menu',            // menu | aim | charge | flight | result | over
    angle: 45, angleDir: 1,
    power: 0, powerDir: 1,
    ball: { x: RULES.ballStart.x, y: RULES.ballStart.y, vx: 0, vy: 0 },
    trail: [], flightTicks: 0, rolling: false, resultTicks: 0, message: '', good: false,
    sinking: null, drops: [], banner: null
};

function makeCups() {
    return RULES.cupXs.map(x => ({ x, y: RULES.tableY - RULES.cupH, active: true }));
}
const player = () => S.players[S.cur];
const cups = () => player().cups;
const cupsLeft = (p = player()) => p.cups.filter(c => c.active).length;

function startGame(mode) {
    S.mode = mode;
    const names = mode === 'solo' ? ['Solo'] : ['Player 1', 'Player 2'];
    S.players = names.map(name => ({ name, cups: makeCups(), score: 0, throws: 0 }));
    S.cur = 0; S.turnThrows = 0;
    S.sinking = null; S.drops = [];
    $('menu').hidden = true; $('over').hidden = true;
    canvas.focus();
    resetBall();
    if (mode === 'duo') showBanner('Player 1', 'You shoot first');
}

function resetBall() {
    const b = S.ball;
    b.x = RULES.ballStart.x; b.y = RULES.ballStart.y; b.vx = 0; b.vy = 0;
    S.trail = [];
    S.power = 0; S.powerDir = 1;
    S.flightTicks = 0;
    S.rolling = false;
    S.message = '';
    S.phase = 'aim';
    snapshot();
}

function press() {
    audio();
    if (S.phase !== 'aim') return;
    S.phase = 'charge';
}

function release() {
    if (S.phase !== 'charge') return;
    const a = -S.angle * Math.PI / 180, p = S.power * RULES.maxPower;
    S.ball.vx = Math.cos(a) * p;
    S.ball.vy = Math.sin(a) * p;
    S.phase = 'flight';
    S.flightTicks = 0;
    player().throws++;
    S.turnThrows++;
}

function endShot(message, good) {
    S.phase = 'result';
    S.resultTicks = RULES.resetTicks;
    S.message = message;
    S.good = good;
}

function nextShot() {
    const p = player();
    if (cupsLeft(p) === 0) return gameOver(p);
    if (S.mode === 'duo' && S.turnThrows >= THROWS_PER_TURN) {
        S.cur = 1 - S.cur;
        S.turnThrows = 0;
        showBanner(player().name, 'Your turn');
    }
    resetBall();
}

function gameOver(winner) {
    S.phase = 'over';
    if (S.mode === 'solo') {
        const best = readBest(), isBest = !best || winner.throws < best;
        if (isBest) writeBest(winner.throws);
        $('overTitle').textContent = 'Game Over!';
        $('overText').textContent = `Final Score: ${winner.score}. You needed ${winner.throws} shots. ` +
            (isBest ? 'That is your new best.' : `Your best is ${best} shots.`);
    } else {
        const other = S.players[1 - S.cur], left = cupsLeft(other);
        $('overTitle').textContent = `${winner.name} wins`;
        $('overText').textContent = `Final Score: ${winner.score} in ${winner.throws} shots. ` +
            `${other.name} had ${left} ${left === 1 ? 'cup' : 'cups'} left.`;
    }
    $('over').hidden = false;
    $('againBtn').focus();
}

function readBest() { try { return Number(localStorage.getItem('beerpong2d.best')) || 0; } catch (e) { return 0; } }
function writeBest(n) { try { localStorage.setItem('beerpong2d.best', String(n)); } catch (e) {} }
function showBest() { const b = readBest(); $('bestLine').textContent = b ? `Your solo best: ${b} shots` : ''; }
function showBanner(title, sub) { S.banner = { title, sub, ticks: 80 }; }

// ---------- Physics (one 60 Hz tick) ----------
function tickFlight() {
    const b = S.ball, R = RULES.ballR, n = RULES.subSteps;
    for (let i = 0; i < n && S.phase === 'flight'; i++) {
        const prevY = b.y;
        b.x += b.vx / n;
        b.y += b.vy / n;

        // Table bounce (the table runs the full width, like the original).
        if (b.y > RULES.tableY - R) {
            b.y = RULES.tableY - R;
            const impact = b.vy;
            b.vy = -b.vy * RULES.bounceDecay;
            b.vx *= RULES.friction;
            if (impact > 1.5) tone(1500, 0.06, Math.min(0.35, impact * 0.03));
            if (Math.abs(b.vy) < 1) { b.vy = 0; S.rolling = true; }
            // Too low to clear a rim again: the shot is over, go to the next ball.
            if (-b.vy < RULES.minScoringBounce) return endShot('Missed!', false);
        }

        for (let c = 0; c < 3; c++) {
            const cup = cups()[c];
            if (!cup.active) continue;
            if (hitCup(cup, c, prevY)) return;
        }

        // Out of bounds: sides and bottom only. A high lob can come back down.
        if (b.x > W + R || b.x < -R || b.y > H + R) return endShot('Out of bounds!', false);
    }
    if (S.rolling) {
        // Rolling along the table: no more bounces, friction slows it down.
        b.vx *= 0.985;
        if (Math.abs(b.vx) < RULES.restSpeed) return endShot('Missed!', false);
    } else {
        b.vy += RULES.gravity;
    }
    S.trail.push({ x: b.x, y: b.y });
    if (S.trail.length > 12) S.trail.shift();
    if (++S.flightTicks >= RULES.maxShotTicks) endShot('Missed!', false);
}

// After a miss the ball keeps bouncing and rolling while the next ball gets ready.
function settleBall() {
    const b = S.ball, R = RULES.ballR;
    if (b.y > H + 40 || b.x < -40 || b.x > W + 40) return;
    b.x += b.vx; b.y += b.vy;
    const onTable = b.x > -R && b.x < W + R;
    if (onTable && b.y > RULES.tableY - R) {
        b.y = RULES.tableY - R;
        b.vy = Math.abs(b.vy) < 1 ? 0 : -b.vy * RULES.bounceDecay;
        b.vx *= b.vy === 0 ? 0.97 : RULES.friction;
    } else {
        b.vy += RULES.gravity;
    }
    S.trail.push({ x: b.x, y: b.y });
    if (S.trail.length > 12) S.trail.shift();
}

function hitCup(cup, index, prevY) {
    const b = S.ball, R = RULES.ballR, top = cup.y, left = cup.x, right = cup.x + RULES.cupW;

    // In: the ball's centre crosses the rim line going down, between the rim edges.
    if (b.vy > 0 && prevY <= top && b.y >= top && b.x > left && b.x < right) {
        score(cup, index);
        return true;
    }
    // Rim edges: small round lips at both top corners, so near misses rattle out.
    for (const ex of [left, right]) {
        const dx = b.x - ex, dy = b.y - top, d = Math.hypot(dx, dy), minD = R + 2;
        if (d < minD && d > 0.001) {
            const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
                b.vx -= 1.5 * vn * nx; b.vy -= 1.5 * vn * ny;
                tone(2300, 0.05, 0.15);
            }
            b.x += nx * (minD - d); b.y += ny * (minD - d);
        }
    }
    // Sides of the cup.
    if (b.y > top && b.y < RULES.tableY) {
        if (b.x > left - R && b.x < left && b.vx > 0) { b.x = left - R; b.vx = -b.vx * 0.5; tone(2000, 0.04, 0.12); }
        else if (b.x < right + R && b.x > right && b.vx < 0) { b.x = right + R; b.vx = -b.vx * 0.5; tone(2000, 0.04, 0.12); }
    }
    return false;
}

function score(cup, index) {
    const p = player();
    cup.active = false;
    p.score += RULES.points;
    S.sinking = { index, x: cup.x, ticks: 0 };
    for (let i = 0; i < 16; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, s = 2 + Math.random() * 3;
        S.drops.push({ x: cup.x + RULES.cupW / 2, y: cup.y + 6, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 40 });
    }
    plop();
    endShot('Scored!', true);
}

// ---------- Smooth drawing ----------
// Physics runs at a fixed 60 Hz. Screens refresh at 60-144 Hz, so each frame draws the ball,
// angle and power part-way between the last two ticks instead of jumping tick to tick.
const P0 = { x: 0, y: 0, angle: 45, power: 0 };
function snapshot() { P0.x = S.ball.x; P0.y = S.ball.y; P0.angle = S.angle; P0.power = S.power; }
function view(alpha) {
    const lerp = (a, b) => a + (b - a) * alpha;
    return { x: lerp(P0.x, S.ball.x), y: lerp(P0.y, S.ball.y), angle: lerp(P0.angle, S.angle), power: lerp(P0.power, S.power) };
}

// ---------- Tick ----------
function tick() {
    snapshot();
    if (S.phase === 'aim') {
        // Same swing as the original: 2 degrees a tick, turning at 30 and 60.
        S.angle += RULES.angleSpeed * S.angleDir;
        if (S.angle > RULES.angleMax || S.angle < RULES.angleMin) S.angleDir *= -1;
    } else if (S.phase === 'charge') {
        S.power += RULES.meterSpeed * S.powerDir;
        if (S.power >= 1 || S.power <= 0) S.powerDir *= -1;
        S.power = Math.min(1, Math.max(0, S.power));
    } else if (S.phase === 'flight') {
        tickFlight();
    } else if (S.phase === 'result') {
        if (!S.good) settleBall();
        if (--S.resultTicks <= 0) nextShot();
    }
    if (S.sinking && ++S.sinking.ticks > 50) S.sinking = null;
    for (let i = S.drops.length - 1; i >= 0; i--) {
        const d = S.drops[i];
        d.x += d.vx; d.y += d.vy; d.vy += 0.3;
        if (--d.life <= 0 || d.y > RULES.tableY) S.drops.splice(i, 1);
    }
    if (S.banner && --S.banner.ticks <= 0) S.banner = null;
}

// ---------- Drawing ----------
let bg = null;
function drawBackground() {
    // Cached: garage wall, string lights, lamp, floor and table.
    bg = document.createElement('canvas');
    bg.width = canvas.width; bg.height = canvas.height;
    const g = bg.getContext('2d');
    g.scale(scale, scale);

    // Garage door, ribbed panels.
    g.fillStyle = C.deep; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 9; i++) {
        const y = 30 + i * 48, grad = g.createLinearGradient(0, y, 0, y + 48);
        grad.addColorStop(0, '#1b3c48'); grad.addColorStop(0.8, '#132e38'); grad.addColorStop(1, '#0a1a20');
        g.fillStyle = grad; g.fillRect(30, y, W - 60, 48);
    }
    // Floor.
    const fl = g.createLinearGradient(0, 470, 0, H);
    fl.addColorStop(0, '#1b2629'); fl.addColorStop(1, '#0b1215');
    g.fillStyle = fl; g.fillRect(0, 470, W, H - 470);

    // Lamp over the cups and its light pool.
    const lx = 665;
    const cone = g.createRadialGradient(lx, 112, 10, lx, 112, 380);
    cone.addColorStop(0, 'rgba(255,214,150,0.30)'); cone.addColorStop(0.7, 'rgba(255,214,150,0.10)'); cone.addColorStop(1, 'rgba(255,214,150,0)');
    g.save(); g.beginPath(); g.rect(30, 0, W - 60, RULES.tableY); g.clip();
    g.fillStyle = cone;
    g.beginPath(); g.moveTo(lx - 22, 110); g.lineTo(lx + 22, 110); g.lineTo(lx + 190, RULES.tableY); g.lineTo(lx - 190, RULES.tableY); g.closePath(); g.fill();
    g.restore();
    g.strokeStyle = '#111'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, 88); g.stroke();
    g.fillStyle = '#2c3a3f';
    g.beginPath(); g.moveTo(lx - 10, 86); g.lineTo(lx + 10, 86); g.lineTo(lx + 26, 112); g.lineTo(lx - 26, 112); g.closePath(); g.fill();
    g.fillStyle = '#ffe2b0'; g.fillRect(lx - 24, 110, 48, 3);

    // String lights: two sagging strands.
    for (const [y0, sag, n] of [[22, 34, 15], [40, 26, 12]]) {
        g.strokeStyle = '#0a0a0a'; g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(t * W, y0 + sag * 4 * t * (1 - t)); }
        g.stroke();
        for (let i = 0; i < n; i++) {
            const t = (i + 0.5) / n, x = t * W, y = y0 + sag * 4 * t * (1 - t) + 6;
            const glow = g.createRadialGradient(x, y, 0, x, y, 22);
            glow.addColorStop(0, 'rgba(255,198,107,0.5)'); glow.addColorStop(1, 'rgba(255,198,107,0)');
            g.fillStyle = glow; g.fillRect(x - 22, y - 22, 44, 44);
            g.fillStyle = '#fff1d0'; g.beginPath(); g.arc(x, y, 3.5, 0, Math.PI * 2); g.fill();
        }
    }

    // Table: black top with a white painted edge, metal legs, shadow underneath.
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(0, 585, W, 10);
    g.fillStyle = '#7c8388';
    for (const x of [110, 690]) { g.fillRect(x - 4, RULES.tableY + 20, 8, 120); g.fillRect(x - 14, 586, 28, 4); }
    g.fillStyle = '#121416'; g.fillRect(0, RULES.tableY, W, 20);
    g.fillStyle = C.chalk; g.fillRect(0, RULES.tableY, W, 3);
    g.fillStyle = '#26292c'; g.fillRect(0, RULES.tableY + 17, W, 3);
    g.fillStyle = 'rgba(243,239,230,0.6)'; g.fillRect(W / 2 - 1, RULES.tableY + 3, 2, 14); // centre line
    const pool = g.createRadialGradient(lx, RULES.tableY, 4, lx, RULES.tableY, 170);
    pool.addColorStop(0, 'rgba(255,214,150,0.35)'); pool.addColorStop(1, 'rgba(255,214,150,0)');
    g.fillStyle = pool; g.fillRect(lx - 170, RULES.tableY - 60, 340, 80);
    // Vignette pulls the eye to the table.
    const vig = g.createRadialGradient(W / 2, H * 0.55, 200, W / 2, H * 0.55, 560);
    vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = vig; g.fillRect(0, 0, W, H);
}

function font(size, family) { return `${family === 'sign' ? 400 : 700} ${size}px ${family === 'sign' ? 'Bungee' : '"Barlow Semi Condensed"'}, sans-serif`; }

function drawCup(x, y, sinkK) {
    const w = RULES.cupW, h = RULES.cupH, col = CUP_COLORS[S.mode === 'duo' ? S.cur : 0];
    ctx.save();
    if (sinkK) { ctx.globalAlpha = 1 - sinkK; ctx.translate(0, sinkK * 12); }
    // Body: tapered like a party cup, with the classic ridge line.
    const body = ctx.createLinearGradient(x, 0, x + w, 0);
    body.addColorStop(0, col.dark); body.addColorStop(0.35, col.main); body.addColorStop(0.7, col.light); body.addColorStop(1, col.dark);
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w - 4, y + h); ctx.lineTo(x + 4, y + h); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 1.5, y + 13); ctx.lineTo(x + w - 1.5, y + 13); ctx.stroke();
    // Opening: white inside, beer, rolled rim.
    ctx.fillStyle = '#f1efe9';
    ctx.beginPath(); ctx.ellipse(x + w / 2, y, w / 2, 4.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = C.beer;
    ctx.beginPath(); ctx.ellipse(x + w / 2, y + 1.2, w / 2 - 3, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col.lip; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(x + w / 2, y, w / 2, 4.5, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
}

function draw(alpha = 1) {
    if (!bg) drawBackground();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (!S.players.length) return;

    const b = view(alpha), aiming = S.phase === 'aim', charging = S.phase === 'charge';

    // Cups (and the one sinking after a score).
    cups().forEach((c, i) => {
        if (c.active) drawCup(c.x, c.y, 0);
        else if (S.sinking && S.sinking.index === i) drawCup(c.x, c.y, Math.min(1, S.sinking.ticks / 50));
    });

    // Dotted preview arc, as in the original: it shows the angle at a fixed speed, not your power.
    if (aiming) {
        const a = -b.angle * Math.PI / 180;
        let x = b.x, y = b.y, vx = Math.cos(a) * RULES.previewSpeed, vy = Math.sin(a) * RULES.previewSpeed;
        ctx.fillStyle = 'rgba(255,198,107,0.75)';
        for (let i = 0; i < 20; i++) {
            ctx.beginPath(); ctx.arc(x, y, i ? 2.2 : 0, 0, Math.PI * 2); ctx.fill();
            x += vx; y += vy; vy += RULES.gravity;
            if (y > RULES.tableY - RULES.ballR) break;
        }
    }

    // Ball shadow, trail and ball.
    const ballVisible = !(S.sinking && S.sinking.ticks > 6 && S.phase === 'result');
    if (ballVisible) {
        const hgt = Math.max(0, RULES.tableY - b.y);
        ctx.fillStyle = `rgba(0,0,0,${Math.max(0.08, 0.4 - hgt / 900)})`;
        ctx.beginPath(); ctx.ellipse(b.x, RULES.tableY + 1, 9 + hgt / 40, 2.5, 0, 0, Math.PI * 2); ctx.fill();
        S.trail.forEach((p, i) => {
            ctx.fillStyle = `rgba(243,239,230,${(i / S.trail.length) * 0.25})`;
            ctx.beginPath(); ctx.arc(p.x, p.y, RULES.ballR * (0.4 + 0.5 * i / S.trail.length), 0, Math.PI * 2); ctx.fill();
        });
        const sinkY = S.sinking && S.phase === 'result' ? cups()[S.sinking.index].y + 4 + S.sinking.ticks + alpha : b.y;
        const bx = S.sinking && S.phase === 'result' ? S.sinking.x + RULES.cupW / 2 : b.x;
        const gb = ctx.createRadialGradient(bx - 3, sinkY - 3, 1, bx, sinkY, RULES.ballR);
        gb.addColorStop(0, '#ffffff'); gb.addColorStop(1, '#d9d2c2');
        ctx.fillStyle = gb;
        ctx.beginPath(); ctx.arc(bx, sinkY, RULES.ballR, 0, Math.PI * 2); ctx.fill();
    }

    // Beer splash.
    ctx.fillStyle = C.beer;
    S.drops.forEach(d => { ctx.beginPath(); ctx.arc(d.x, d.y, 2, 0, Math.PI * 2); ctx.fill(); });

    // Angle readout beside the ball.
    if (aiming) {
        ctx.fillStyle = C.bulb; ctx.font = font(18, 'sign');
        ctx.fillText(`${Math.round(b.angle)}°`, b.x + 18, b.y - 18);
    }

    // HUD: score and timer.
    const p = player();
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(243,239,230,0.75)'; ctx.font = font(16, 'text');
    ctx.fillText(S.mode === 'solo' ? 'Score' : `${p.name} score`, 24, 112);
    ctx.fillStyle = C.chalk; ctx.font = font(34, 'sign');
    ctx.fillText(String(p.score), 24, 146);
    ctx.fillStyle = 'rgba(243,239,230,0.75)'; ctx.font = font(16, 'text');
    ctx.fillText(`${cupsLeft(p)} ${cupsLeft(p) === 1 ? 'cup' : 'cups'} left, ${p.throws} ${p.throws === 1 ? 'shot' : 'shots'}`, 24, 168);

    // 2-player: whose turn, and shots left in the turn.
    if (S.mode === 'duo') {
        ctx.textAlign = 'right';
        ctx.fillStyle = C.bulb; ctx.font = font(20, 'sign');
        ctx.fillText(p.name, W - 24, 112);
        const other = S.players[1 - S.cur];
        ctx.fillStyle = 'rgba(243,239,230,0.75)'; ctx.font = font(16, 'text');
        ctx.fillText(`${other.name}: ${other.score}`, W - 24, 134);
        for (let i = 0; i < THROWS_PER_TURN; i++) {
            const x = W - 32 - i * 20, used = i >= THROWS_PER_TURN - S.turnThrows;
            ctx.beginPath(); ctx.arc(x, 152, 6, 0, Math.PI * 2);
            if (used) { ctx.strokeStyle = 'rgba(243,239,230,0.35)'; ctx.lineWidth = 2; ctx.stroke(); }
            else { ctx.fillStyle = C.chalk; ctx.fill(); }
        }
        ctx.textAlign = 'left';
    }

    // Power meter, top centre like the original.
    if (charging) {
        const mx = 290, my = 96, mw = 220, mh = 18;
        ctx.fillStyle = 'rgba(0,0,0,0.5)'; roundRect(mx, my, mw, mh, 9); ctx.fill();
        const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
        grad.addColorStop(0, C.bulb); grad.addColorStop(1, CUP_COLORS[S.mode === 'duo' ? S.cur : 0].main);
        ctx.save(); roundRect(mx, my, mw, mh, 9); ctx.clip();
        ctx.fillStyle = grad; ctx.fillRect(mx, my, mw * b.power, mh);
        ctx.restore();
        ctx.strokeStyle = 'rgba(243,239,230,0.6)'; ctx.lineWidth = 2; roundRect(mx, my, mw, mh, 9); ctx.stroke();
        ctx.fillStyle = C.chalk; ctx.font = font(17, 'text');
        ctx.fillText(`Power: ${Math.round(b.power * 100)}%`, mx + mw + 12, my + 15);
    }

    // Instructions.
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(243,239,230,0.9)'; ctx.font = font(19, 'text');
    if (aiming) ctx.fillText(coarse ? 'Press and hold to set power' : 'Hold SPACE to set power', W / 2, 140);
    else if (charging) ctx.fillText(coarse ? 'Let go to shoot!' : 'Release SPACE to shoot!', W / 2, 140);

    // Shot result.
    if (S.phase === 'result' && S.message) {
        const k = Math.min(1, (RULES.resetTicks - S.resultTicks) / 8);
        ctx.globalAlpha = k;
        ctx.fillStyle = S.good ? C.bulb : C.chalk; ctx.font = font(40, 'sign');
        ctx.fillText(S.message, W / 2, 250);
        if (S.good) { ctx.font = font(20, 'text'); ctx.fillStyle = C.chalk; ctx.fillText(`+${RULES.points}`, W / 2, 280); }
        ctx.globalAlpha = 1;
    }
    // Turn banner.
    if (S.banner) {
        ctx.globalAlpha = Math.min(1, S.banner.ticks / 15);
        ctx.fillStyle = C.bulb; ctx.font = font(44, 'sign');
        ctx.fillText(S.banner.title, W / 2, 300);
        ctx.fillStyle = C.chalk; ctx.font = font(20, 'text');
        ctx.fillText(S.banner.sub, W / 2, 330);
        ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
}

function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- Input ----------
const inGame = () => S.phase !== 'menu' && S.phase !== 'over';
document.addEventListener('keydown', e => {
    if (e.code !== 'Space' || !inGame()) return;  // menus keep Space for their buttons
    e.preventDefault();
    if (!e.repeat) press();
});
document.addEventListener('keyup', e => {
    if (e.code !== 'Space' || !inGame()) return;
    e.preventDefault();
    release();
});
canvas.addEventListener('pointerdown', e => { e.preventDefault(); press(); });
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('blur', release);

$('soloBtn').onclick = () => startGame('solo');
$('duoBtn').onclick = () => startGame('duo');
$('againBtn').onclick = () => startGame(S.mode);
$('menuBtn').onclick = () => { $('over').hidden = true; $('menu').hidden = false; S.phase = 'menu'; showBest(); };

// ---------- Loop: fixed 60 Hz ticks, drawn every frame ----------
let last = performance.now(), acc = 0;
function frame(now) {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= TICK) { tick(); acc -= TICK; }
    draw(acc / TICK);
    requestAnimationFrame(frame);
}

// Menu backdrop: a full set of cups on the table.
S.players = [{ name: 'Solo', cups: makeCups(), score: 0, throws: 0 }];
fit();
showBest();
if (document.fonts) document.fonts.ready.then(() => { bg = null; });
requestAnimationFrame(frame);
$('soloBtn').focus();

// Test hook for automated playtests.
window.__pong = { S, RULES, startGame, press, release, tick, draw };
}
