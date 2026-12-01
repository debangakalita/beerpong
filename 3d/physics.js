// Beer Pong physics — plain JS, no rendering. Units: metres, seconds.
// Works in the browser (window.PongPhysics) and in Node (module.exports) for tests.
(function (root) {
    const T = {
        g: 9.81,
        tableY: 0.76,          // table top height
        tableHalfW: 0.305,     // 2 ft wide
        tableLen: 2.44,        // 8 ft long, from z = 0 (player edge) to z = -2.44
        ballR: 0.02,           // 40 mm ping pong ball
        cupTopR: 0.0475,       // 95 mm rim
        cupBotR: 0.031,
        cupH: 0.12,
        rimTube: 0.003,
        cupSpacing: 0.098,
        release: { x: 0, y: 1.15, z: 0.3 },
        // Power is distance: the meter sets where the ball comes down to cup-rim height,
        // measured from the player's edge of the table. Same at every angle.
        minReach: 0.8,         // power 0: about a third of the way down the table
        maxReach: 2.56,        // power 1: past the end (2.44 m); only the top ~10% of the meter goes out
        rattleDepth: 0.008,    // last cup: a falling ball clipping the inner 8 mm of the rim rattles in
        maxFlight: 10,         // hidden safety limit; shots normally end as soon as they can't score
        minScoringBounce: 1.45, // m/s up after a table bounce needed to rise back over a cup rim
        dt: 1 / 600
    };

    // Three cups in a row down the middle of the table, far end, like the original game.
    function makeRack() {
        return [-1.97, -2.14, -2.31].map(z => ({ x: 0, z, active: true }));
    }

    function cupRadiusAt(y) {
        const t = Math.min(1, Math.max(0, (y - T.tableY) / T.cupH));
        return T.cupBotR + (T.cupTopR - T.cupBotR) * t;
    }

    function reachFor(power) { return T.minReach + (T.maxReach - T.minReach) * power; }

    // Launch speed that brings the ball down to rim height at the given reach, for this angle.
    function speedFor(elevationDeg, power) {
        const el = elevationDeg * Math.PI / 180;
        const X = reachFor(power) + T.release.z;               // horizontal distance from the hand
        const h = T.release.y - (T.tableY + T.cupH);            // drop from hand to rim height
        const c = Math.cos(el);
        return Math.sqrt(T.g * X * X / (2 * c * c * (X * Math.tan(el) + h)));
    }

    // elevationDeg: launch angle above horizontal (the original game's swinging angle).
    // opts.rattleIn: let near-miss rim clips fall in (used for the last cup).
    function launch(elevationDeg, power, yawDeg = 0, opts = {}) {
        const speed = speedFor(elevationDeg, power);
        const el = elevationDeg * Math.PI / 180;
        const yaw = yawDeg * Math.PI / 180;
        const horiz = Math.cos(el) * speed;
        return {
            p: { ...T.release },
            v: { x: Math.sin(yaw) * horiz, y: Math.sin(el) * speed, z: -Math.cos(yaw) * horiz },
            t: 0,
            bounces: 0,
            rimHits: 0,
            wallHits: 0,
            rolling: false,
            done: null,
            rattleIn: !!opts.rattleIn,
            endEarly: opts.endEarly !== false,   // end the shot once it can no longer score          // null | { result: 'score' | 'miss', cup, reason }
            insideCup: -1
        };
    }

    // Advance the ball by `frameDt` seconds using fixed sub-steps, so a fast
    // ball can never skip through a rim or the table. Returns events.
    function step(ball, cups, frameDt) {
        const events = [];
        if (ball.done) return events;
        let remaining = Math.min(frameDt, 0.05);
        while (remaining > 1e-9 && !ball.done) {
            const dt = Math.min(T.dt, remaining);
            remaining -= dt;
            subStep(ball, cups, dt, events);
        }
        return events;
    }

    function subStep(ball, cups, dt, events) {
        const p = ball.p, v = ball.v, R = T.ballR;
        const prevY = p.y;
        ball.t += dt;

        if (!ball.rolling) v.y -= T.g * dt;
        p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;

        const rimY = T.tableY + T.cupH;
        for (let i = 0; i < cups.length; i++) {
            const c = cups[i];
            if (!c.active) continue;
            const dx = p.x - c.x, dz = p.z - c.z;
            const rh = Math.hypot(dx, dz);
            if (rh > T.cupTopR + R + 0.01) continue;
            if (p.y > rimY + R + T.rimTube + 0.01) continue;

            // Ball centre passed down through the rim opening -> it's in.
            if (prevY >= rimY && p.y < rimY && rh < T.cupTopR - R * 0.35) {
                return finish(ball, events, { result: 'score', cup: i, reason: ball.bounces ? 'Bounce shot' : (ball.rimHits ? 'Rolled in' : 'Swish') });
            }
            // Already below the rim and inside the wall (fell in after a rattle).
            if (p.y < rimY && rh < cupRadiusAt(p.y) - R * 0.2) {
                return finish(ball, events, { result: 'score', cup: i, reason: 'Rolled in' });
            }

            // Rim: torus of radius cupTopR at rimY.
            const ux = rh > 1e-6 ? dx / rh : 1, uz = rh > 1e-6 ? dz / rh : 0;
            const dr = rh - T.cupTopR, dy = p.y - rimY;
            const dist = Math.hypot(dr, dy);
            const minD = R + T.rimTube;
            if (dist < minD && dist > 1e-6) {
                const nr = dr / dist, ny = dy / dist;
                const nx = ux * nr, nz = uz * nr;
                const vn = v.x * nx + v.y * ny + v.z * nz;
                // Last cup: a falling ball that clips the inner part of the rim rattles in.
                if (ball.rattleIn && dr < -T.rattleDepth && v.y < 0) {
                    return finish(ball, events, { result: 'score', cup: i, reason: 'Rattled in' });
                }
                if (vn < 0) {
                    const e = 0.55;
                    v.x -= (1 + e) * vn * nx; v.y -= (1 + e) * vn * ny; v.z -= (1 + e) * vn * nz;
                    v.x *= 0.85; v.z *= 0.85;
                    ball.rimHits++;
                    events.push({ type: 'rim', strength: -vn });
                }
                const push = minD - dist;
                p.x += nx * push; p.y += ny * push; p.z += nz * push;
                continue;
            }

            // Outer wall (below the rim, outside the cup).
            if (p.y < rimY && p.y > T.tableY) {
                const wallR = cupRadiusAt(p.y);
                if (rh < wallR + R && rh >= wallR - R * 0.2) {
                    const vr = v.x * ux + v.z * uz;
                    if (vr < 0) {
                        v.x -= 1.45 * vr * ux; v.z -= 1.45 * vr * uz;
                        ball.wallHits++;
                        events.push({ type: 'wall', strength: -vr });
                    }
                    const push = wallR + R - rh;
                    p.x += ux * push; p.z += uz * push;
                }
            }
        }

        // Table surface.
        const onTable = Math.abs(p.x) <= T.tableHalfW && p.z <= 0 && p.z >= -T.tableLen;
        if (onTable && p.y - R < T.tableY && prevY - R >= T.tableY - 0.005) {
            p.y = T.tableY + R;
            if (!ball.rolling) {
                const impact = -v.y;
                v.y = impact * 0.72;
                v.x *= 0.92; v.z *= 0.92;
                ball.bounces++;
                events.push({ type: 'bounce', strength: impact });
                if (v.y < 0.25) { v.y = 0; ball.rolling = true; }
                // Too low to rise back over a rim: the shot is decided, go to the next ball.
                if (ball.endEarly && v.y < T.minScoringBounce) return finish(ball, events, { result: 'miss', reason: missReason(ball) });
            }
        }
        if (ball.rolling) {
            if (!onTable) { ball.rolling = false; }
            else {
                p.y = T.tableY + R;
                const f = Math.max(0, 1 - 0.9 * dt);
                v.x *= f; v.z *= f;
                if (Math.hypot(v.x, v.z) < 0.05) return finish(ball, events, { result: 'miss', reason: missReason(ball) });
            }
        }

        if (p.y < 0.05) return finish(ball, events, { result: 'miss', reason: missReason(ball) });
        if (ball.t > T.maxFlight) return finish(ball, events, { result: 'miss', reason: missReason(ball) });
    }

    function missReason(ball) {
        if (ball.rimHits) return 'Rimmed out';
        if (ball.wallHits) return 'Off the cup';
        if (ball.p.z < -T.tableLen) return ball.bounces ? 'Bounced off the end' : 'Long';
        if (ball.p.z < -T.tableLen + 0.1) return 'Long';   // came down behind the back cup
        if (Math.abs(ball.p.x) > T.tableHalfW) return 'Wide';
        return 'Short';
    }

    function finish(ball, events, done) {
        ball.done = done;
        events.push({ type: done.result, ...done });
    }

    const api = { T, makeRack, launch, step, cupRadiusAt, speedFor, reachFor };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PongPhysics = api;
})(typeof window !== 'undefined' ? window : globalThis);
