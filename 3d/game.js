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
const CAM_HOME = new THREE.Vector3(1.15, 1.6, 1.45);
const LOOK_HOME = new THREE.Vector3(-0.1, 0.98, -0.95);
const camPos = CAM_HOME.clone(), camLook = LOOK_HOME.clone();
camera.position.copy(camPos); camera.lookAt(camLook);

function resize() {
    const w = stage.clientWidth || window.innerWidth, h = stage.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait phones need a wider lens to keep the whole rack in view.
    const portrait = camera.aspect < 1;
    camera.fov = portrait ? 40 + (1 - camera.aspect) * 44 : 40;
    // Portrait screens are narrow: aim the view nearer the thrower so the ball stays in frame.
    LOOK_HOME.z = portrait ? -0.55 : -0.95;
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

// Dotted arc preview (like the original): shows the throw's shape at the current angle, not the landing spot.
const ARC_N = 22;
const arcGeo = new THREE.BufferGeometry();
arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3));
// toneMapped: false keeps the aim a true amber instead of being washed out to cream by the scene lighting.
const guide = new THREE.Points(arcGeo, new THREE.PointsMaterial({ color: 0xffc66b, size: 0.022, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
guide.frustumCulled = false;
scene.add(guide);
function updateArc(elevDeg) {
    const el = elevDeg * Math.PI / 180, sp = P.speedFor(elevDeg, 0.5);
    const vy = Math.sin(el) * sp, vz = -Math.cos(el) * sp, pos = arcGeo.attributes.position;
    for (let i = 0; i < ARC_N; i++) {
        const t = 0.04 + i * 0.03;
        pos.setXYZ(i, T.release.x, T.release.y + vy * t - 0.5 * T.g * t * t, T.release.z + vz * t);
    }
    pos.needsUpdate = true;
}

// Last-shot marker: a faint trace of your previous throw, so you can correct the next one.
const GHOST_MAX = 400;
const ghostGeo = new THREE.BufferGeometry();
ghostGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(GHOST_MAX * 3), 3));
ghostGeo.setDrawRange(0, 0);
// A thin, faint grey-blue line: clearly secondary to the dotted amber aim.
const ghost = new THREE.Line(ghostGeo, new THREE.LineBasicMaterial({ color: 0x9db4c0, transparent: true, opacity: 0.4, depthWrite: false }));
ghost.frustumCulled = false;
ghost.visible = false;
scene.add(ghost);
let recording = null;   // path of the throw in flight, until it first touches down
// The player can switch the last-throw line off; the choice is remembered.
let traceOn = true;
try { traceOn = localStorage.getItem('beerpong3d.trace') !== 'off'; } catch (e) {}
let ghostLast = null;
function setTrace(on) {
    traceOn = on;
    try { localStorage.setItem('beerpong3d.trace', on ? 'on' : 'off'); } catch (e) {}
    const btn = $('traceBtn');
    btn.setAttribute('aria-pressed', String(on));
    btn.textContent = on ? 'Last throw line: on' : 'Last throw line: off';
    showGhost(ghostLast);
}
function showGhost(last) {
    ghostLast = last;
    if (!traceOn) last = null;
    ghost.visible = !!last;
    $('lastMark').style.display = last ? 'block' : 'none';
    if (!last) return;
    const pos = ghostGeo.attributes.position;
    for (let i = 0; i < last.path.length; i++) pos.setXYZ(i, ...last.path[i]);
    pos.needsUpdate = true;
    ghostGeo.setDrawRange(0, last.path.length);
    $('lastMark').style.bottom = (last.power * 100) + '%';
}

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
    // Browsers only allow sound after a tap or key press, so saved music starts on the first one.
    if (ac && window.PongMusic) {
        PongMusic.attach(ac);
        if (musicChoice !== 'off' && PongMusic.playing !== musicChoice) PongMusic.play(musicChoice);
    }
    return ac;
}

// ---------- Music (music.js: original loops, generated live) ----------
// musicChoice is what's playing ('off' or a track id); lastTrack is what the icon turns back on.
let musicChoice = 'off', lastTrack = 'house';
const MUSIC_VOLUME = 0.5;
try {
    musicChoice = localStorage.getItem('beerpong3d.music') || 'off';
    lastTrack = localStorage.getItem('beerpong3d.musicTrack') || (musicChoice !== 'off' ? musicChoice : 'house');
} catch (e) {}
function setMusic(id) {
    musicChoice = id;
    if (id !== 'off') lastTrack = id;
    try { localStorage.setItem('beerpong3d.music', id); localStorage.setItem('beerpong3d.musicTrack', lastTrack); } catch (e) {}
    audio();
    if (id === 'off') PongMusic.stop(); else PongMusic.play(id);
    renderMusicUi();
}
function renderMusicUi() {
    const on = musicChoice !== 'off', btn = $('musicBtn');
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Music on. Click to turn off.' : 'Music off. Click to turn on.');
    $('music').classList.toggle('on', on);
    for (const b of document.querySelectorAll('#trackList [data-track]')) b.setAttribute('aria-checked', String(b.dataset.track === musicChoice));
}
function buildMusicUi() {
    const box = $('music'), list = $('trackList');
    for (const t of PongMusic.tracks) {
        const b = document.createElement('button');
        b.type = 'button'; b.dataset.track = t.id; b.setAttribute('role', 'radio');
        b.textContent = t.name;
        b.onclick = () => { setMusic(t.id); b.blur(); };
        list.appendChild(b);
    }
    PongMusic.setVolume(MUSIC_VOLUME);
    // Touch screens have no hover: after turning music on by touch, show the tracks until the next tap elsewhere.
    let lastPointer = 'mouse';
    $('musicBtn').addEventListener('pointerdown', e => { lastPointer = e.pointerType; });
    $('musicBtn').onclick = e => {
        setMusic(musicChoice === 'off' ? lastTrack : 'off');
        box.classList.toggle('show', musicChoice !== 'off' && lastPointer === 'touch');
        e.currentTarget.blur();
    };
    // Taps on the music control never start a throw; a tap outside the open track list only closes it.
    box.addEventListener('pointerdown', e => e.stopPropagation());
    document.addEventListener('pointerdown', e => {
        if (!box.classList.contains('show') || box.contains(e.target)) return;
        box.classList.remove('show');
        e.stopPropagation(); e.preventDefault();
    }, true);
    renderMusicUi();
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
    phase: 'menu', elev: 45, elevDir: -1, power: 0, powerDir: 1,
    ball: null, resultT: 0, sinking: null
};
const THROWS_PER_TURN = 2;
// Original game values: the angle swings 30-60 degrees at 2 deg per frame (120/s), power fills at 0.9/s.
const ELEV_MIN = 30, ELEV_MAX = 60, ELEV_SPEED = 120;
const POWER_SPEED = 0.83; // power now spans the table, so the meter is a touch slower: same time window per cup
const SCORE_PER_CUP = 100;

function player() { return S.players[S.cur]; }
function rack() { return player().rack; }
function cupsLeft(p = player()) { return p.rack.filter(c => c.active).length; }

function startGame(mode) {
    S.mode = mode;
    const names = mode === 'solo' ? ['Solo'] : ['Player 1', 'Player 2'];
    S.players = names.map(name => ({ name, rack: P.makeRack(), throws: 0, made: 0, score: 0, last: null }));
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
    PongMusic.duck(false);
    PongMusic.setIntensity(S.players.length > 0 && cupsLeft() === 1);   // music lifts on the last cup
    S.ball = null;
    S.power = 0; S.powerDir = 1;
    ballMesh.visible = true;
    guide.visible = true;
    showGhost(S.players.length ? player().last : null);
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
    // Last cup: near misses on the inside of the rim rattle in.
    S.ball = P.launch(S.elev, S.power, 0, { rattleIn: cupsLeft() === 1 });
    S.phase = 'flight';
    PongMusic.duck(true);   // quieter while the ball is in the air
    guide.visible = false;
    showGhost(null);
    recording = { power: S.power, path: [[T.release.x, T.release.y, T.release.z]] };
    player().throws++;
    S.turnThrows++;
    updateHud();
}

function resolve(done) {
    S.phase = 'result';
    // After a miss the ball keeps bouncing and rolling during the pause (it can't score any more).
    S.drift = null;
    if (done.result === 'miss' && S.ball.p.y > 0.05) {
        S.drift = JSON.parse(JSON.stringify(S.ball));
        Object.assign(S.drift, { done: null, endEarly: false, rattleIn: false });
    }
    if (recording) { player().last = recording; recording = null; }
    S.resultT = 1.35;
    const p = player();
    if (done.result === 'score') {
        const c = rack()[done.cup];
        c.active = false;
        p.made++; p.score += SCORE_PER_CUP;
        S.sinking = { cup: done.cup, t: 0 };
        splash(c.x, T.tableY + beerY, c.z);
        plop();
        PongMusic.accent();
        const left = cupsLeft();
        if (done.reason === 'Rattled in') call('Rattled in!', `+${SCORE_PER_CUP}`, true, 1.3);
        else call('Scored!', `+${SCORE_PER_CUP}, ${done.reason.toLowerCase()}`, true, 1.2);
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
    PongMusic.duck(false);
    PongMusic.setIntensity(false);
    ballMesh.visible = false; guide.visible = false; showGhost(null);
    $('overTitle').textContent = 'Game over!';
    if (S.mode === 'solo') {
        const best = readBest();
        const isBest = !best || winner.throws < best;
        if (isBest) writeBest(winner.throws);
        $('overText').textContent = `Final score: ${winner.score}. You needed ${winner.throws} throws. ` +
            (isBest ? 'That is your new best.' : `Your best is ${best} throws.`);
    } else {
        const other = S.players[1 - S.cur];
        const left = cupsLeft(other);
        $('overTitle').textContent = `${winner.name} wins`;
        $('overText').textContent = `Final score: ${winner.score} in ${winner.throws} throws. ${other.name} had ${left} ${left === 1 ? 'cup' : 'cups'} left.`;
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
    $('cupsLeft').textContent = p.score;
    const left = cupsLeft(p);
    $('scoreSub').textContent = `${left} ${left === 1 ? 'cup' : 'cups'} left, ${p.throws} ${p.throws === 1 ? 'throw' : 'throws'}`;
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

$('traceBtn').addEventListener('pointerdown', e => e.stopPropagation());
$('traceBtn').onclick = e => { setTrace(!traceOn); e.currentTarget.blur(); };
setTrace(traceOn);
buildMusicUi();
$('soloBtn').onclick = () => { audio(); startGame('solo'); };
$('duoBtn').onclick = () => { audio(); startGame('duo'); };
$('againBtn').onclick = () => { audio(); startGame(S.mode); };
$('menuBtn').onclick = () => { $('over').hidden = true; $('menu').hidden = false; S.phase = 'menu'; showBest(); };

// ---------- Loop ----------
const clock = new THREE.Clock();
const tmpLook = new THREE.Vector3(), tmpPos = new THREE.Vector3();

function frame() {
    const dt = Math.min(clock.getDelta(), 0.05);
    const time = clock.elapsedTime;

    if (S.phase === 'aim') {
        S.elev += S.elevDir * ELEV_SPEED * dt;
        if (S.elev >= ELEV_MAX) { S.elev = ELEV_MAX; S.elevDir = -1; }
        if (S.elev <= ELEV_MIN) { S.elev = ELEV_MIN; S.elevDir = 1; }
    }
    if (S.phase === 'charge') {
        S.power += S.powerDir * POWER_SPEED * dt;
        if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
        if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
    }
    $('fill').style.height = (S.phase === 'charge' ? S.power * 100 : 0) + '%';
    $('pct').textContent = S.phase === 'charge' ? `Power ${Math.round(S.power * 100)}%` : '';
    const showAngle = S.phase === 'aim' || S.phase === 'charge';
    const ang = $('angle');
    ang.style.opacity = showAngle ? 1 : 0;
    if (showAngle) {
        tmpPos.copy(ballMesh.position).project(camera);
        ang.style.left = ((tmpPos.x * 0.5 + 0.5) * stage.clientWidth + 26) + 'px';
        ang.style.top = ((-tmpPos.y * 0.5 + 0.5) * stage.clientHeight - 30) + 'px';
        ang.textContent = Math.round(S.elev) + '\u00b0';
    }

    // Ball: held in hand while aiming, simulated while flying.
    if (S.phase === 'aim' || S.phase === 'charge' || (S.phase === 'menu')) {
        const bob = S.phase === 'charge' ? 0 : Math.sin(time * 2.4) * 0.006;
        ballMesh.position.set(T.release.x, T.release.y + bob, T.release.z);
        updateArc(S.elev);
    } else if (S.phase === 'flight' && S.ball) {
        const events = P.step(S.ball, rack(), dt);
        for (const ev of events) {
            if (ev.type === 'bounce') tone(1500, 0.06, Math.min(0.35, ev.strength * 0.12));
            else if (ev.type === 'rim' || ev.type === 'wall') tone(2300, 0.05, Math.min(0.25, ev.strength * 0.1 + 0.05));
        }
        ballMesh.position.set(S.ball.p.x, S.ball.p.y, S.ball.p.z);
        if (recording && !S.ball.bounces && recording.path.length < GHOST_MAX) recording.path.push([S.ball.p.x, S.ball.p.y, S.ball.p.z]);
        if (S.ball.done) resolve(S.ball.done);
    } else if (S.phase === 'result') {
        if (S.drift && !S.drift.done) {
            P.step(S.drift, rack(), dt);
            ballMesh.position.set(S.drift.p.x, S.drift.p.y, S.drift.p.z);
        }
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
        tmpLook.set(LOOK_HOME.x, Math.min(S.ball.p.y, 1.3) * 0.4 + LOOK_HOME.y * 0.6, LOOK_HOME.z + Math.min(0, S.ball.p.z + 1.2) * 0.45);
        tmpPos.set(CAM_HOME.x - 0.1, CAM_HOME.y, CAM_HOME.z - 0.35);
    } else if (S.phase === 'menu') {
        tmpLook.copy(LOOK_HOME);
        tmpPos.set(CAM_HOME.x + Math.sin(time * 0.25) * 0.25, CAM_HOME.y + 0.05, CAM_HOME.z + 0.15);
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
S.players = [{ name: 'Solo', rack: P.makeRack(), throws: 0, made: 0, score: 0, last: null }];
layoutRack(true);
showBest();
resize();
requestAnimationFrame(frame);
$('soloBtn').focus();

// Test hook for automated playtests.
window.__pong = { S, startGame, press, release, ELEV_MIN, ELEV_MAX };
}
