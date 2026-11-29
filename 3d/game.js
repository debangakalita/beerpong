// Beer Pong 3D: rendering, input, turns and HUD. Physics lives in physics.js.
{
const P = window.PongPhysics, T = P.T;
const $ = id => document.getElementById(id);

// ---------- Renderer, scene, camera ----------
const stage = $('stage');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.appendChild(renderer.domElement);

const NIGHT = 0x0f1f26;
const scene = new THREE.Scene();
scene.background = new THREE.Color(NIGHT);
scene.fog = new THREE.Fog(NIGHT, 4, 10);

const camera = new THREE.PerspectiveCamera(48, 1, 0.01, 40);
const CAM_HOME = new THREE.Vector3(0, 1.5, 0.95);
const LOOK_HOME = new THREE.Vector3(0, 0.86, -2.0);
const camPos = CAM_HOME.clone(), camLook = LOOK_HOME.clone();
camera.position.copy(camPos); camera.lookAt(camLook);

function resize() {
    const w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait phones need a wider lens to keep the whole rack in view.
    camera.fov = camera.aspect < 1 ? 40 + (1 - camera.aspect) * 36 : 40;
    camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0x8fb6c4, 0x1a1410, 0.45));
const rackLamp = new THREE.SpotLight(0xffd59a, 2.6, 6, 0.55, 0.65, 1.4);
rackLamp.position.set(0, 2.7, -1.95);
rackLamp.target.position.set(0, T.tableY, -2.2);
rackLamp.castShadow = true;
rackLamp.shadow.mapSize.set(1024, 1024);
rackLamp.shadow.bias = -0.0004;
scene.add(rackLamp, rackLamp.target);
const tableFill = new THREE.SpotLight(0xffe2b8, 0.7, 4, 0.5, 0.9, 1.6);
tableFill.position.set(0, 2.5, -0.4);
tableFill.target.position.set(0, T.tableY, -0.9);
scene.add(tableFill, tableFill.target);

// String lights: a sagging line of warm bulbs across the room.
const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffc66b });
const bulbGeo = new THREE.SphereGeometry(0.022, 10, 8);
const wireMat = new THREE.LineBasicMaterial({ color: 0x2a2a2a });
function stringLights(z, y, sag) {
    const pts = [];
    for (let i = 0; i <= 14; i++) {
        const t = i / 14, x = -2.2 + 4.4 * t;
        const py = y - sag * 4 * t * (1 - t);
        pts.push(new THREE.Vector3(x, py, z));
        const b = new THREE.Mesh(bulbGeo, bulbMat);
        b.position.set(x, py - 0.04, z);
        scene.add(b);
    }
    scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    const glow = new THREE.PointLight(0xffb85c, 0.35, 4.5, 2);
    glow.position.set(0, y - sag, z);
    scene.add(glow);
}
stringLights(-1.2, 2.25, 0.3);
stringLights(-3.2, 2.35, 0.35);

// ---------- Room ----------
const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20),
    new THREE.MeshStandardMaterial({ color: 0x1d2629, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
}
// Ribbed garage door on the back wall.
const doorTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#1c3a44'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) {
        const y = i * h / 8;
        const grad = g.createLinearGradient(0, y, 0, y + h / 8);
        grad.addColorStop(0, '#24505c'); grad.addColorStop(0.85, '#1a3640'); grad.addColorStop(1, '#0e2128');
        g.fillStyle = grad; g.fillRect(0, y, w, h / 8);
    }
});
const backWall = new THREE.Mesh(new THREE.PlaneGeometry(5, 3), new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.7 }));
backWall.position.set(0, 1.5, -4.3);
scene.add(backWall);
const sideMat = new THREE.MeshStandardMaterial({ color: 0x14272e, roughness: 0.9 });
for (const sx of [-2.6, 2.6]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(10, 3.2), sideMat);
    wall.position.set(sx, 1.6, -1.5);
    wall.rotation.y = sx < 0 ? Math.PI / 2 : -Math.PI / 2;
    scene.add(wall);
}

// ---------- Table ----------
const tableTex = canvasTex(256, 1024, (g, w, h) => {
    g.fillStyle = '#121416'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ece8dc'; g.lineWidth = 7;
    g.strokeRect(8, 8, w - 16, h - 16);
    g.lineWidth = 4;
    g.beginPath(); g.moveTo(w / 2, 8); g.lineTo(w / 2, h - 8); g.stroke();
    g.beginPath(); g.moveTo(8, h / 2); g.lineTo(w - 8, h / 2); g.stroke();
});
// BoxGeometry face order: +x, -x, +y, -y, +z, -z. The painted top goes on +y only.
const tableEdge = new THREE.MeshStandardMaterial({ color: 0x0c0d0e, roughness: 0.6 });
const tableTop = new THREE.Mesh(
    new THREE.BoxGeometry(T.tableHalfW * 2, 0.03, T.tableLen),
    [tableEdge, tableEdge, new THREE.MeshStandardMaterial({ map: tableTex, roughness: 0.55 }), tableEdge, tableEdge, tableEdge]);
tableTop.position.set(0, T.tableY - 0.015, -T.tableLen / 2);
tableTop.receiveShadow = true; tableTop.castShadow = true;
scene.add(tableTop);
const legMat = new THREE.MeshStandardMaterial({ color: 0x6d7378, metalness: 0.7, roughness: 0.4 });
for (const lx of [-0.26, 0.26]) for (const lz of [-0.1, -2.34]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, T.tableY - 0.03, 10), legMat);
    leg.position.set(lx, (T.tableY - 0.03) / 2, lz);
    leg.castShadow = true;
    scene.add(leg);
}

// ---------- Cups ----------
const cupProfile = [
    new THREE.Vector2(0.0001, 0), new THREE.Vector2(T.cupBotR, 0),
    new THREE.Vector2(T.cupBotR + (T.cupTopR - T.cupBotR) * 0.35, T.cupH * 0.35),
    new THREE.Vector2(T.cupBotR + (T.cupTopR - T.cupBotR) * 0.36 + 0.0012, T.cupH * 0.37),
    new THREE.Vector2(T.cupBotR + (T.cupTopR - T.cupBotR) * 0.37, T.cupH * 0.39),
    new THREE.Vector2(T.cupTopR, T.cupH)
];
const cupGeo = new THREE.LatheGeometry(cupProfile, 40);
const cupOuter = new THREE.MeshStandardMaterial({ color: 0xd7262b, roughness: 0.42 });
// Solo and Player 1 cups are red, Player 2 cups are blue.
const CUP_COLORS = [0xd7262b, 0x1f5fd6];
const cupInner = new THREE.MeshStandardMaterial({ color: 0xf1efe9, roughness: 0.5, side: THREE.BackSide });
const rimGeo = new THREE.TorusGeometry(T.cupTopR, T.rimTube, 8, 40);
const rimMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.4 });
const beerY = 0.075;
const beerGeo = new THREE.CircleGeometry(P.cupRadiusAt(T.tableY + beerY) - 0.001, 32);
const beerMat = new THREE.MeshStandardMaterial({ color: 0xd9962a, roughness: 0.25, emissive: 0x3a2205 });

const cupMeshes = P.makeRack().map(() => {
    const g = new THREE.Group();
    const outer = new THREE.Mesh(cupGeo, cupOuter); outer.castShadow = true; outer.receiveShadow = true;
    const inner = new THREE.Mesh(cupGeo, cupInner);
    const rim = new THREE.Mesh(rimGeo, rimMat); rim.rotation.x = Math.PI / 2; rim.position.y = T.cupH;
    const beer = new THREE.Mesh(beerGeo, beerMat); beer.rotation.x = -Math.PI / 2; beer.position.y = beerY;
    g.add(outer, inner, rim, beer);
    scene.add(g);
    return g;
});

// ---------- Ball and aim guide ----------
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(T.ballR, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.35, emissive: 0x222018 }));
ballMesh.castShadow = true;
scene.add(ballMesh);

const guideTex = canvasTex(32, 256, (g, w, h) => {
    const grad = g.createLinearGradient(0, h, 0, 0);
    grad.addColorStop(0, 'rgba(255,198,107,0.85)'); grad.addColorStop(1, 'rgba(255,198,107,0)');
    g.fillStyle = grad;
    for (let y = 0; y < h; y += 24) g.fillRect(0, y, w, 14);
});
const guide = new THREE.Group();
const guideStrip = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.9),
    new THREE.MeshBasicMaterial({ map: guideTex, transparent: true, depthWrite: false }));
guideStrip.rotation.x = -Math.PI / 2;
guideStrip.position.set(0, 0, -0.45);
guide.add(guideStrip);
guide.position.set(T.release.x, T.tableY + 0.002, 0);
scene.add(guide);

// Splash droplets when a ball lands in a cup.
const dropGeo = new THREE.SphereGeometry(0.004, 6, 4);
const drops = [];
function splash(x, y, z) {
    for (let i = 0; i < 16; i++) {
        const m = new THREE.Mesh(dropGeo, beerMat);
        m.position.set(x, y, z);
        const a = Math.random() * Math.PI * 2, s = 0.25 + Math.random() * 0.5;
        m.userData = { v: new THREE.Vector3(Math.cos(a) * s * 0.5, 0.6 + Math.random() * 0.8, Math.sin(a) * s * 0.5), life: 0.7 };
        scene.add(m); drops.push(m);
    }
}

// ---------- Sound (synthesised, no files) ----------
let ac = null;
function audio() {
    if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } }
    if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
    return ac;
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
    const t = ac.currentTime, len = 0.25;
    const buf = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = 0.5;
    src.connect(f).connect(g).connect(ac.destination);
    src.start(t);
    tone(320, 0.12, 0.25);
}

// ---------- Game state ----------
const S = {
    mode: 'solo', players: [], cur: 0, turnThrows: 0,
    phase: 'menu', aim: 0, aimT: 0, power: 0, powerDir: 1,
    ball: null, resultT: 0, sinking: null
};
const THROWS_PER_TURN = 2;
const AIM_RANGE = 7;   // degrees either side
const AIM_SPEED = 1.9; // radians of the swing per second
const POWER_SPEED = 1.25;

function player() { return S.players[S.cur]; }
function rack() { return player().rack; }
function cupsLeft(p = player()) { return p.rack.filter(c => c.active).length; }

function startGame(mode) {
    S.mode = mode;
    const names = mode === 'solo' ? ['Solo'] : ['Player 1', 'Player 2'];
    S.players = names.map(name => ({ name, rack: P.makeRack(), throws: 0, made: 0 }));
    S.cur = 0; S.turnThrows = 0;
    $('menu').hidden = true; $('over').hidden = true;
    layoutRack(true);
    readyThrow();
    if (mode === 'duo') call('Player 1', 'You throw first', false, 1.4);
}

function layoutRack(instant) {
    cupOuter.color.setHex(CUP_COLORS[S.mode === 'duo' ? S.cur : 0]);
    rack().forEach((c, i) => {
        const m = cupMeshes[i];
        m.position.set(c.x, T.tableY, c.z);
        m.scale.setScalar(1);
        m.visible = c.active;
        m.userData.sinkT = null;
    });
}

function readyThrow() {
    S.phase = 'aim';
    S.ball = null;
    S.power = 0; S.powerDir = 1;
    ballMesh.visible = true;
    guide.visible = true;
    updateHud();
}

function press() {
    audio();
    if (S.phase !== 'aim') return;
    S.phase = 'charge';
    S.power = 0; S.powerDir = 1;
    $('meter').classList.add('on');
}

function release() {
    if (S.phase !== 'charge') return;
    $('meter').classList.remove('on');
    S.ball = P.launch(S.aim, S.power);
    S.phase = 'flight';
    guide.visible = false;
    player().throws++;
    S.turnThrows++;
    updateHud();
}

function resolve(done) {
    S.phase = 'result';
    S.resultT = 1.35;
    const p = player();
    if (done.result === 'score') {
        const c = rack()[done.cup];
        c.active = false;
        p.made++;
        S.sinking = { cup: done.cup, t: 0 };
        splash(c.x, T.tableY + beerY, c.z);
        plop();
        const left = cupsLeft();
        call(done.reason === 'Swish' ? 'Swish!' : done.reason + '!', left ? `${left} ${left === 1 ? 'cup' : 'cups'} left` : 'Last cup!', true, 1.2);
    } else {
        call(done.reason, '', false, 1.0);
    }
    updateHud();
}

function nextThrow() {
    const p = player();
    if (cupsLeft(p) === 0) return gameOver(p);
    if (S.mode === 'duo' && S.turnThrows >= THROWS_PER_TURN) {
        S.cur = 1 - S.cur;
        S.turnThrows = 0;
        layoutRack(true);
        call(player().name, 'Your turn', false, 1.3);
    }
    readyThrow();
}

function gameOver(winner) {
    S.phase = 'over';
    ballMesh.visible = false; guide.visible = false;
    const acc = Math.round(100 * winner.made / Math.max(1, winner.throws));
    if (S.mode === 'solo') {
        const best = readBest();
        const isBest = !best || winner.throws < best;
        if (isBest) writeBest(winner.throws);
        $('overTitle').textContent = 'Rack cleared';
        $('overText').textContent = `All 10 cups in ${winner.throws} throws (${acc}% accuracy). ` +
            (isBest ? 'That is your new best.' : `Your best is ${best} throws.`);
    } else {
        const other = S.players[1 - S.cur];
        const left = cupsLeft(other);
        $('overTitle').textContent = `${winner.name} wins`;
        $('overText').textContent = `Cleared the rack in ${winner.throws} throws. ${other.name} had ${left} ${left === 1 ? 'cup' : 'cups'} still standing.`;
    }
    $('over').hidden = false;
    $('againBtn').focus();
}

function readBest() { try { return Number(localStorage.getItem('beerpong3d.best')) || 0; } catch (e) { return 0; } }
function writeBest(n) { try { localStorage.setItem('beerpong3d.best', String(n)); } catch (e) {} }
function showBest() {
    const b = readBest();
    $('bestLine').textContent = b ? `Your solo best: ${b} throws` : '';
}

// ---------- HUD ----------
let callTimer = null;
function call(text, sub, good, secs) {
    const el = $('call');
    el.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; el.appendChild(s); }
    el.classList.toggle('good', !!good);
    el.classList.add('show');
    clearTimeout(callTimer);
    callTimer = setTimeout(() => el.classList.remove('show'), secs * 1000);
}

function updateHud() {
    if (!S.players.length) return;
    const p = player();
    $('cupsLeft').textContent = cupsLeft(p);
    $('scoreSub').textContent = S.mode === 'solo'
        ? `cups left, ${p.throws} ${p.throws === 1 ? 'throw' : 'throws'}`
        : `cups left for ${p.name}`;
    $('who').textContent = S.mode === 'solo' ? 'Solo' : p.name;
    const balls = $('balls');
    balls.innerHTML = '';
    if (S.mode === 'duo') {
        for (let i = 0; i < THROWS_PER_TURN; i++) {
            const d = document.createElement('i');
            if (i < S.turnThrows) d.className = 'used';
            balls.appendChild(d);
        }
    }
}

// ---------- Input ----------
window.addEventListener('keydown', e => {
    if (e.code !== 'Space') return;
    if (S.phase === 'menu' || S.phase === 'over') return; // let Space press focused buttons
    e.preventDefault();
    if (!e.repeat) press();
});
window.addEventListener('keyup', e => {
    if (e.code !== 'Space' || S.phase === 'menu' || S.phase === 'over') return;
    e.preventDefault();
    release();
});
stage.addEventListener('pointerdown', e => { e.preventDefault(); press(); });
window.addEventListener('pointerup', release);
window.addEventListener('pointercancel', release);
window.addEventListener('blur', release);

$('soloBtn').onclick = () => startGame('solo');
$('duoBtn').onclick = () => startGame('duo');
$('againBtn').onclick = () => startGame(S.mode);
$('menuBtn').onclick = () => { $('over').hidden = true; $('menu').hidden = false; S.phase = 'menu'; showBest(); };

// ---------- Loop ----------
const clock = new THREE.Clock();
const tmpLook = new THREE.Vector3(), tmpPos = new THREE.Vector3();

function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;

    if (S.phase === 'aim') {
        S.aimT += dt * AIM_SPEED;
        S.aim = Math.sin(S.aimT) * AIM_RANGE;
    }
    if (S.phase === 'charge') {
        S.power += S.powerDir * POWER_SPEED * dt;
        if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
        if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
    }
    $('fill').style.height = (S.phase === 'charge' ? S.power * 100 : 0) + '%';

    // Ball: held in hand while aiming, simulated while flying.
    if (S.phase === 'aim' || S.phase === 'charge' || (S.phase === 'menu')) {
        const bob = S.phase === 'charge' ? 0 : Math.sin(time * 2.4) * 0.006;
        ballMesh.position.set(T.release.x, T.release.y + bob, T.release.z);
        guide.rotation.y = -S.aim * Math.PI / 180;
    } else if (S.phase === 'flight' && S.ball) {
        const events = P.step(S.ball, rack(), dt);
        for (const ev of events) {
            if (ev.type === 'bounce') tone(1500, 0.06, Math.min(0.35, ev.strength * 0.12));
            else if (ev.type === 'rim' || ev.type === 'wall') tone(2300, 0.05, Math.min(0.25, ev.strength * 0.1 + 0.05));
        }
        ballMesh.position.set(S.ball.p.x, S.ball.p.y, S.ball.p.z);
        if (S.ball.done) resolve(S.ball.done);
    } else if (S.phase === 'result') {
        S.resultT -= dt;
        if (S.resultT <= 0) nextThrow();
    }

    // Scored cup: ball drops to the beer, then the cup sinks into the table.
    if (S.sinking) {
        const sk = S.sinking, c = rack()[sk.cup], m = cupMeshes[sk.cup];
        sk.t += dt;
        if (sk.t < 0.35) ballMesh.position.set(c.x, T.tableY + beerY + T.ballR * 0.6, c.z);
        if (sk.t > 0.55) {
            const k = Math.min(1, (sk.t - 0.55) / 0.45);
            m.position.y = T.tableY - k * T.cupH;
            m.scale.setScalar(1 - k * 0.3);
            ballMesh.visible = sk.t < 0.6;
            if (k >= 1) { m.visible = false; S.sinking = null; }
        }
    }

    for (let i = drops.length - 1; i >= 0; i--) {
        const d = drops[i], u = d.userData;
        u.v.y -= 9.81 * dt; d.position.addScaledVector(u.v, dt); u.life -= dt;
        if (u.life <= 0 || d.position.y < T.tableY) { scene.remove(d); drops.splice(i, 1); }
    }

    // Camera: drifts after the ball in flight, settles back home otherwise.
    if (S.phase === 'flight' && S.ball) {
        tmpLook.set(S.ball.p.x * 0.5, Math.min(S.ball.p.y, 1.1) * 0.4 + LOOK_HOME.y * 0.6, LOOK_HOME.z);
        tmpPos.set(S.ball.p.x * 0.3, CAM_HOME.y, CAM_HOME.z - 0.25);
    } else if (S.phase === 'menu') {
        tmpLook.copy(LOOK_HOME);
        tmpPos.set(Math.sin(time * 0.25) * 0.35, CAM_HOME.y + 0.05, CAM_HOME.z + 0.15);
    } else {
        tmpLook.copy(LOOK_HOME); tmpPos.copy(CAM_HOME);
    }
    const k = 1 - Math.exp(-dt * 3);
    camLook.lerp(tmpLook, k); camPos.lerp(tmpPos, k);
    camera.position.copy(camPos); camera.lookAt(camLook);

    renderer.render(scene, camera);
    requestAnimationFrame(frame);
}

// Menu backdrop shows a full rack.
S.players = [{ name: 'Solo', rack: P.makeRack(), throws: 0, made: 0 }];
layoutRack(true);
showBest();
resize();
requestAnimationFrame(frame);
$('soloBtn').focus();

// Test hook for automated playtests.
window.__pong = { S, startGame, press, release };
}
