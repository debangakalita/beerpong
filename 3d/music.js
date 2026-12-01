// Party music for Beer Pong: three original loops, synthesised live with Web Audio.
// No audio files and nothing to license. Exposes window.PongMusic.
(function (root) {
    const midi = n => 440 * Math.pow(2, (n - 69) / 12);

    // ---------- Tracks ----------
    // Each track: tempo, swing (delay on off-16ths, as a fraction of a 16th), and play(step, bar, t, v)
    // where v is the voice kit. 16 steps per bar.
    const TRACKS = {
        house: {
            name: 'Garage House', bpm: 124, swing: 0.16,
            chords: [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 67]], // Am7 Fmaj7 Cmaj7 G
            roots: [45, 41, 48, 43],
            play(s, bar, t, v, intense) {
                const c = bar % 4, root = this.roots[c];
                if (s % 4 === 0) v.kick(t, 1);
                if (s === 4 || s === 12) v.clap(t, 0.55);
                if (s % 4 === 2) v.hat(t, 0.42, true);
                else if (s % 2 === 1) v.hat(t, intense ? 0.3 : 0.14, false);
                if (s === 2 || s === 6 || s === 10) v.bass(t, root, 0.14, 420);
                if (s === 11) v.bass(t, root + 12, 0.1, 520);
                if (s === 14) v.bass(t, root + 7, 0.12, 460);
                if (s === 3 || s === 10) v.stab(t, this.chords[c], 0.2, 0.22);
            }
        },
        techno: {
            name: 'Warehouse Techno', bpm: 130, swing: 0,
            riff: [65, 0, 68, 0, 72, 0, 70, 68, 0, 65, 0, 63, 0, 65, 68, 0], // F minor
            play(s, bar, t, v, intense) {
                if (s % 4 === 0) v.kick(t, 1.05);
                if (s === 4 || s === 12) v.clap(t, 0.32);
                if (s % 4 === 2) v.hat(t, 0.32, true);
                v.hat(t, (s % 2 ? 0.1 : 0.05) + (intense ? 0.12 : 0), false);
                if (s % 4 !== 0) {
                    // Rolling bass; filter opens and closes over 8 bars.
                    const open = 0.5 - 0.5 * Math.cos(((bar % 8) + s / 16) / 8 * Math.PI * 2);
                    v.bass(t, s % 4 === 3 ? 41 : 29, 0.09, 260 + open * 900);
                }
                const n = this.riff[s];
                if (n && bar % 8 >= 2) v.pluck(t, n, 0.16, 900 + (bar % 8) * 260);
                if (bar % 8 === 7 && s >= 12) v.clap(t, 0.18 + (s - 12) * 0.06); // little build into the loop
            }
        },
        sunset: {
            name: 'Sunset Electro', bpm: 118, swing: 0.08,
            chords: [[62, 65, 69], [58, 62, 65], [60, 65, 69], [60, 64, 67]], // Dm Bb F C
            roots: [38, 34, 41, 36],
            play(s, bar, t, v, intense) {
                const c = bar % 4, ch = this.chords[c];
                if (s % 4 === 0) v.kick(t, 0.85);
                if (s === 4 || s === 12) v.clap(t, 0.45);
                v.shaker(t, (s % 2 ? 0.16 : 0.07) + (intense ? 0.08 : 0));
                if (s % 4 === 2) v.bass(t, this.roots[c], 0.18, 380);
                if (s === 15) v.bass(t, this.roots[c] + 12, 0.08, 500);
                if (s === 0) v.pad(t, ch, 60 / this.bpm * 4, 0.1);
                if (s % 2 === 0) v.pluck(t, ch[(s / 2) % 3] + 12, 0.11, 2400);
            }
        }
    };

    // ---------- Voices ----------
    function makeKit(ctx, bus) {
        const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const nd = noise.getChannelData(0);
        for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

        const env = (g, t, peak, attack, decay) => {
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(peak, t + attack);
            g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
        };
        const noiseSrc = (t, dur) => {
            const s = ctx.createBufferSource();
            s.buffer = noise;
            s.start(t, Math.random() * 0.5, dur + 0.05);
            return s;
        };
        return {
            kick(t, vol) {
                const o = ctx.createOscillator(), g = ctx.createGain();
                o.frequency.setValueAtTime(150, t);
                o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
                env(g, t, 0.9 * vol, 0.003, 0.36);
                o.connect(g).connect(bus.drums);
                o.start(t); o.stop(t + 0.45);
                // Sidechain pump: tonal parts dip on every kick.
                bus.pump.gain.setValueAtTime(0.32, t);
                bus.pump.gain.linearRampToValueAtTime(1, t + 0.2);
            },
            clap(t, vol) {
                const f = ctx.createBiquadFilter(), g = ctx.createGain();
                f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.9;
                g.gain.setValueAtTime(0.0001, t);
                for (const d of [0, 0.011, 0.022]) { g.gain.setValueAtTime(0.55 * vol, t + d); g.gain.exponentialRampToValueAtTime(0.08 * vol, t + d + 0.009); }
                g.gain.setValueAtTime(0.45 * vol, t + 0.033);
                g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
                noiseSrc(t, 0.22).connect(f).connect(g).connect(bus.drums);
                const send = ctx.createGain(); send.gain.value = 0.25; g.connect(send).connect(bus.verb);
            },
            hat(t, vol, open) {
                const f = ctx.createBiquadFilter(), g = ctx.createGain();
                f.type = 'highpass'; f.frequency.value = open ? 7000 : 8500;
                env(g, t, 0.35 * vol, 0.002, open ? 0.22 : 0.035);
                noiseSrc(t, open ? 0.25 : 0.05).connect(f).connect(g).connect(bus.drums);
            },
            shaker(t, vol) {
                const f = ctx.createBiquadFilter(), g = ctx.createGain();
                f.type = 'bandpass'; f.frequency.value = 6000; f.Q.value = 1.4;
                env(g, t, 0.4 * vol, 0.012, 0.05);
                noiseSrc(t, 0.08).connect(f).connect(g).connect(bus.drums);
            },
            bass(t, note, dur, cutoff) {
                const o = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
                o.type = 'sawtooth'; o.frequency.value = midi(note);
                o2.type = 'square'; o2.frequency.value = midi(note - 12);
                f.type = 'lowpass'; f.Q.value = 7;
                f.frequency.setValueAtTime(cutoff * 3.2, t);
                f.frequency.exponentialRampToValueAtTime(cutoff, t + 0.09);
                env(g, t, 0.34, 0.004, dur);
                const sub = ctx.createGain(); sub.gain.value = 0.55;
                o.connect(f); o2.connect(sub).connect(f);
                f.connect(g).connect(bus.pump);
                o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
            },
            stab(t, notes, dur, vol) {
                const f = ctx.createBiquadFilter(), g = ctx.createGain();
                f.type = 'lowpass'; f.Q.value = 2;
                f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(900, t + dur);
                env(g, t, vol, 0.005, dur);
                for (const n of notes) for (const d of [-7, 7]) {
                    const o = ctx.createOscillator();
                    o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = d;
                    o.connect(f); o.start(t); o.stop(t + dur + 0.05);
                }
                f.connect(g).connect(bus.pump);
                const send = ctx.createGain(); send.gain.value = 0.35; g.connect(send).connect(bus.verb);
            },
            pluck(t, note, vol, bright) {
                const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
                o.type = 'square'; o.frequency.value = midi(note);
                f.type = 'lowpass'; f.Q.value = 4;
                f.frequency.setValueAtTime(bright, t); f.frequency.exponentialRampToValueAtTime(350, t + 0.16);
                env(g, t, vol, 0.003, 0.18);
                o.connect(f).connect(g).connect(bus.pump);
                const send = ctx.createGain(); send.gain.value = 0.5; g.connect(send).connect(bus.delay);
                o.start(t); o.stop(t + 0.25);
            },
            pad(t, notes, dur, vol) {
                const f = ctx.createBiquadFilter(), g = ctx.createGain();
                f.type = 'lowpass'; f.frequency.value = 1400;
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.35);
                g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.05);
                for (const n of notes) for (const d of [-9, 9]) {
                    const o = ctx.createOscillator();
                    o.type = 'triangle'; o.frequency.value = midi(n); o.detune.value = d;
                    o.connect(f); o.start(t); o.stop(t + dur * 1.1);
                }
                f.connect(g).connect(bus.pump);
                const send = ctx.createGain(); send.gain.value = 0.4; g.connect(send).connect(bus.verb);
            },
            whoosh(t) {
                const f = ctx.createBiquadFilter(), g = ctx.createGain();
                f.type = 'bandpass'; f.Q.value = 3;
                f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(7000, t + 0.6);
                g.gain.setValueAtTime(0.0001, t);
                g.gain.exponentialRampToValueAtTime(0.22, t + 0.5);
                g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
                noiseSrc(t, 0.8).connect(f).connect(g).connect(bus.drums);
            }
        };
    }

    // Mixer: drums + (tonal -> sidechain pump) -> duck -> compressor -> master.
    function makeBus(ctx, dest) {
        const master = ctx.createGain(), comp = ctx.createDynamicsCompressor(), duck = ctx.createGain();
        const drums = ctx.createGain(), pump = ctx.createGain();
        comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.15;
        drums.connect(duck); pump.connect(duck);
        duck.connect(comp).connect(master).connect(dest);
        // Tempo delay for plucks, short room for claps and chords.
        const delay = ctx.createDelay(1), fb = ctx.createGain(), dl = ctx.createBiquadFilter();
        delay.delayTime.value = 0.36; fb.gain.value = 0.32; dl.type = 'lowpass'; dl.frequency.value = 2500;
        delay.connect(dl).connect(fb).connect(delay); dl.connect(pump);
        const verb = ctx.createConvolver(), len = ctx.sampleRate * 1.2, ir = ctx.createBuffer(2, len, ctx.sampleRate);
        for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
        verb.buffer = ir;
        const verbOut = ctx.createGain(); verbOut.gain.value = 0.18;
        verb.connect(verbOut).connect(duck);
        return { master, duck, drums, pump, delay, verb };
    }

    function stepTime(track, step, t0) {
        const sixteenth = 60 / track.bpm / 4;
        return t0 + step * sixteenth + (step % 2 ? track.swing * sixteenth : 0);
    }

    // ---------- Live player ----------
    const M = { ctx: null, bus: null, kit: null, track: null, step: 0, t0: 0, timer: null, volume: 0.5, intense: false, ducked: false };

    function attach(ctx) {
        if (M.ctx) return;
        M.ctx = ctx;
        M.bus = makeBus(ctx, ctx.destination);
        M.bus.master.gain.value = 0;
        M.kit = makeKit(ctx, M.bus);
    }
    function tick() {
        const ctx = M.ctx, tr = M.track;
        if (!tr) return;
        const horizon = ctx.currentTime + 0.15;
        while (true) {
            const t = stepTime(tr, M.step, M.t0);
            if (t > horizon) break;
            if (t >= ctx.currentTime - 0.01) tr.play(M.step % 16, Math.floor(M.step / 16), t, M.kit, M.intense);
            M.step++;
        }
    }
    function play(id) {
        if (!M.ctx) return;
        const tr = TRACKS[id];
        if (!tr) return stop();
        if (M.track === tr) return;
        M.track = tr;
        M.step = 0;
        M.t0 = M.ctx.currentTime + 0.08;
        const g = M.bus.master.gain, now = M.ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(0.0001, now);
        g.linearRampToValueAtTime(M.volume, now + 0.4);
        clearInterval(M.timer);
        M.timer = setInterval(tick, 25);
        tick();
    }
    function stop() {
        M.track = null;
        clearInterval(M.timer); M.timer = null;
        if (!M.ctx) return;
        const g = M.bus.master.gain, now = M.ctx.currentTime;
        g.cancelScheduledValues(now);
        g.setValueAtTime(g.value, now);
        g.linearRampToValueAtTime(0, now + 0.25);
    }
    function setVolume(v) {
        M.volume = v;
        if (M.ctx && M.track) M.bus.master.gain.setTargetAtTime(v, M.ctx.currentTime, 0.05);
    }
    // Quieter while the ball is in the air, so bounces and rims stay clear.
    function duck(on) {
        if (!M.ctx || M.ducked === on) return;
        M.ducked = on;
        M.bus.duck.gain.setTargetAtTime(on ? 0.55 : 1, M.ctx.currentTime, 0.12);
    }
    function setIntensity(on) { M.intense = !!on; }
    function accent() { if (M.ctx && M.track) M.kit.whoosh(M.ctx.currentTime + 0.02); }

    // Render a few bars offline (used by tests and previews).
    function renderTo(ctx, id, bars) {
        const bus = makeBus(ctx, ctx.destination), kit = makeKit(ctx, bus), tr = TRACKS[id];
        bus.master.gain.value = 0.5;
        for (let s = 0; s < bars * 16; s++) tr.play(s % 16, Math.floor(s / 16), stepTime(tr, s, 0.05), kit, false);
    }

    root.PongMusic = {
        tracks: Object.entries(TRACKS).map(([id, t]) => ({ id, name: t.name, bpm: t.bpm })),
        attach, play, stop, setVolume, duck, setIntensity, accent, renderTo,
        get playing() { return M.track ? Object.keys(TRACKS).find(k => TRACKS[k] === M.track) : null; }
    };
})(window);
