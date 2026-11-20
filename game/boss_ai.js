/**
 * Thenerean Selvabankumar - Boss AI, Phases & Perfect Block
 *
 * Mixed into Game.prototype (loaded after game.js, before the window 'load' event).
 *
 * - Every boss has its own attack list. Every attack is telegraphed with a
 *   "!" bubble and a danger zone that shows where it will hit and how to dodge.
 * - Below 50% HP each boss enters PHASE 2: new attacks, shorter pauses, faster movement.
 * - Level 6 duo: the two bosses never telegraph at the same time, and the survivor
 *   enrages when its partner goes down.
 * - Perfect block: pressing R just before a hit reflects the projectile (double damage)
 *   and stuns the boss. A stunned boss takes extra damage from the mega shout (Q).
 *
 * All timings are in frames (the rest of the engine is frame-based, ~60 fps).
 */

const BOSS_TUNING = {
    phase2Threshold: 0.5,
    blockDuration: 34,          // must match playerBlock()
    perfectBlockWindow: 10,     // frames after pressing R that count as "perfect"
    reflectDamageMult: 2.0,
    reflectStunFrames: 55,
    perfectBlockEnergy: 15,
    comboDamageMult: 1.6,       // mega shout vs. stunned boss
    chargeStunFrames: 95,       // TukTuk overheats after a charge
    chargeBlockStunFrames: 120, // TukTuk stopped by a perfect block
    playerStunFrames: 26        // whistle hit (short stun window)
};

// Telegraph length, warning text and voice line per attack
const BOSS_ATTACKS = {
    card:       { telegraph: 18 },
    arc:        { telegraph: 30, warn: "ROTE KARTEN!" },
    wave:       { telegraph: 36, warn: "ABSENZEN-WELLE! ⬆ SPRING!", clip: 'monika_puenktlichkeit', altClips: ['monika_zspaet', 'monika_passwort_buech'] },
    shout:      { telegraph: 40, warn: "\"GANG UF D'PLATZ!\" 🛡️ BLOCKEN!", clip: 'monika_gang_uf_platz', altClips: ['monika_keine_kopfhoerer', 'monika_altstadt_lehre'] },
    frisbee:    { telegraph: 18 },
    lane:       { telegraph: 34, clip: 'adam_20_frisbees', altClips: ['adam_setup_genehmigt'] },
    basketball: { telegraph: 30, warn: "BASKETBÄLLE! 🏀" },
    whistle:    { telegraph: 38, warn: "PFIFF! ⬇ DUCKEN!", clip: 'adam_strafe_verpasst', altClips: ['adam_silvankumar', 'adam_abwesend_sketch'] },
    cable:      { telegraph: 18 },
    dual_cable: { telegraph: 24, warn: "DOPPEL-KABEL! ⚡", clip: 'tuktuk_taeschfresser_gpu', altClips: ['thenerean_grafikkarte'] },
    charge:     { telegraph: 48, warn: "TUKTUK RAST AN! ⬆ SPRING!", clip: 'thenerean_tuktuk' },
    overclock_charge: { telegraph: 46, warn: "DOUBLE-TURBO! 2× SPRINGEN!", clip: 'tuktuk_gpu_melone', altClips: ['thenerean_verdammt_maschine'] },
    fire:       { telegraph: 34, warn: "GPU ÜBERHITZT! 🔥 AUSWEICHEN!", clip: 'thenerean_gpu', altClips: ['tuktuk_taeschfresser_gpu'] },
    energy_can: { telegraph: 16 },
    laptop_arc: { telegraph: 28, warn: "LAPTOPS FLIEGEN! 💻" },
    bag_high:   { telegraph: 34, warn: "FORTNITE ENERGY OBEN! ⬇ DUCKEN!", clip: 'student_tiktok_fortnite' },
    desk_slide: { telegraph: 34, warn: "CRINGE-WELLE! ⬆ SPRINGEN!", clip: 'student_cringe_king' },
    sahur_bat:       { telegraph: 30, warn: "HOLZSCHLÄGER-SCHWUNG! 🛡️ BLOCK!", clip: 'sahur_baseball_swing' },
    sahur_dash:      { telegraph: 38, warn: "SAHUR RAST AN! ⬆ SPRING!", clip: 'sahur_bat_smash' },
    sahur_shockwave: { telegraph: 34, warn: "TUNG-TUNG SCHOCKWELLE! ⬆ SPRING!", clip: 'sahur_bat_smash' },
    drone_pizza:     { telegraph: 24, warn: "FEUER-PIZZA SALVE! 🔥", clip: 'tuktuk_taeschfresser_gpu', altClips: ['tuktuk_melone_sinn'] },
    drone_laser:     { telegraph: 32, warn: "ORBIT-LASER! ↕ AUSWEICHEN!", clip: 'tuktuk_melone_sinn', altClips: ['thenerean_cataclysmic_blast'] },
    drone_swoop:     { telegraph: 38, warn: "DRONE-ANFLUG! 🛡️ BLOCK ODER AUSWEICHEN!", clip: 'tuktuk_taeschfresser_gpu' },

    // Mario (Ground Leaf Blower & Flying Dual-Leaf-Blower)
    leaf_vortex:     { telegraph: 22, warn: "LAUB-WIRBEL! 🍂", clip: 'mario_blaset_straight_away', altClips: ['mario_schau_mal_da'] },
    blower_gust:     { telegraph: 38, warn: "MEGA-BLÄSER WINDSTOSS! 🛡️ BLOCKEN!", clip: 'mario_absolut_mega_blaeser', altClips: ['mario_lets_go_full_power'] },
    pumpkin_volley:  { telegraph: 30, warn: "KÜRBIS-SALVE! 🎃", clip: 'mario_schwiizer_super_technik', altClips: ['mario_schau_mal_da'] },
    leaf_cyclone:    { telegraph: 34, warn: "LAUB-ZYKLON! ⬆ SPRINGEN!", clip: 'mario_vollgas_buehni', altClips: ['mario_blaset_straight_away'] },
    dual_vortex:     { telegraph: 24, warn: "DOPPEL-BLÄSER WIRBEL! 🌪️", clip: 'mario_flueg_id_luft', altClips: ['mario_lets_go_full_power'] },
    dual_dive_gust:  { telegraph: 34, warn: "TURBO-BLÄSER STRAHL! ↕ AUSWEICHEN!", clip: 'mario_ultimate_power', altClips: ['mario_absolut_mega_blaeser'] },
    fly_swoop:       { telegraph: 38, warn: "DUAL-BLÄSER STURZFLUG! 🛡️ BLOCK ODER DASH!", clip: 'mario_vollgas_buehni', altClips: ['mario_flueg_id_luft'] },
    leaf_rain:       { telegraph: 40, warn: "HERBST-STURM VON OBEN! 💨 DASH!", clip: 'mario_schwiizer_super_technik', altClips: ['mario_lets_go_full_power'] }
};

// Attack lists per boss type. Duplicates act as weights.
const BOSS_PATTERNS = {
    monika_miniboss: { p1: ['card', 'card', 'arc'],          p2: ['card', 'arc', 'wave'],               cooldown: [82, 115] },
    monika:          { p1: ['card', 'arc', 'wave'],          p2: ['card', 'arc', 'wave', 'shout'],      cooldown: [76, 110] },
    duo:             { p1: ['card', 'arc', 'wave'],          p2: ['arc', 'wave', 'shout'],              cooldown: [98, 136] },
    adam_miniboss:   { p1: ['frisbee', 'frisbee', 'lane'],   p2: ['frisbee', 'lane', 'basketball'],     cooldown: [82, 115] },
    adam:            { p1: ['frisbee', 'lane', 'lane'],      p2: ['lane', 'basketball', 'whistle', 'frisbee'], cooldown: [84, 118] },
    duo_partner:     { p1: ['frisbee', 'lane'],              p2: ['lane', 'basketball', 'whistle'],     cooldown: [105, 144] },
    tuktuk_gpu:      { p1: ['cable', 'cable', 'charge'],     p2: ['cable', 'charge', 'fire'],           cooldown: [86, 120] },
    tuktuk_dual_gpu: { p1: ['dual_cable', 'overclock_charge', 'fire'], p2: ['dual_cable', 'overclock_charge', 'fire', 'cable'], cooldown: [78, 110] },
    gibb_student:    { p1: ['energy_can', 'bag_high', 'laptop_arc'], p2: ['energy_can', 'bag_high', 'laptop_arc', 'desk_slide'], cooldown: [78, 110] },
    tung_sahur:      { p1: ['sahur_bat', 'sahur_shockwave', 'sahur_dash'], p2: ['sahur_bat', 'sahur_shockwave', 'sahur_dash', 'laptop_arc'], cooldown: [76, 108] },
    drone_tuktuk:    { p1: ['drone_pizza', 'drone_laser', 'drone_swoop'], p2: ['drone_pizza', 'drone_laser', 'drone_swoop', 'dual_cable'], cooldown: [74, 106] },
    mario:           { p1: ['leaf_vortex', 'pumpkin_volley', 'blower_gust'], p2: ['leaf_vortex', 'blower_gust', 'leaf_cyclone', 'pumpkin_volley'], cooldown: [74, 106] },
    mario_fly:       { p1: ['dual_vortex', 'leaf_rain', 'dual_dive_gust'], p2: ['dual_vortex', 'dual_dive_gust', 'fly_swoop', 'leaf_rain'], cooldown: [72, 102] }
};

const BOSS_PHASE2_LINES = {
    monika: { text: "Ganz ruhig bleiben?! JETZT NÖD MEH!", clip: 'monika_ganz_ruhig', enrageClip: 'boss_evil_laugh' },
    adam:   { text: "Du hesch de Schuss verpasst — JETZT GITS E STRAFE!", clip: 'adam_strafe_verpasst', enrageClip: 'adam_hilf_mir' },
    tuktuk: { text: "TÄSCHFRESSER! ZWEI GRAFIKKARTE AM LIMIT!", clip: 'tuktuk_taeschfresser_gpu', enrageClip: 'thenerean_verdammt_maschine' },
    gibb_student: { text: "Ich bin der Cringe King von TikTok! ⚡", clip: 'student_cringe_king', enrageClip: 'student_tiktok_fortnite' },
    tung_sahur: { text: "TUNG TUNG SAHUR!! JETZT GIBT'S SCHLÄGER-SMASH!", clip: 'sahur_bat_smash', enrageClip: 'sahur_baseball_swing' },
    drone_tuktuk: { text: "DRONE MK-III OVERCLOCK!! MACHET D'MELONE JETZT SINN?!", clip: 'tuktuk_taeschfresser_gpu', enrageClip: 'tuktuk_melone_sinn' },
    mario: { text: "JETZT VOLLGAS!! HÜT ZEIGE DIR D'ABSOLUTI CHRAFT VO MIM MEGA-BLÄSER!", clip: 'mario_absolut_mega_blaeser', enrageClip: 'mario_lets_go_full_power' },
    mario_fly: { text: "MIT ZWEI BLÄSERN VOLLGAS!! D'WELT ISCH ÖISI BÜHNI!", clip: 'mario_vollgas_buehni', enrageClip: 'mario_flueg_id_luft' }
};

const BossAI = {
    // ---------------------------------------------------------------------
    // SETUP & HELPERS
    // ---------------------------------------------------------------------
    ensureBossAI(b) {
        if (!b.ai) {
            const diff = this.getActiveDifficulty ? this.getActiveDifficulty() : { aggroMult: 1, shieldCdMult: 1 };
            b.ai = {
                phase: 1,
                cooldown: Math.max(16, Math.round(55 / (diff.aggroMult || 1))),
                telegraph: null,
                pending: [],
                stun: 0,
                charge: null,
                last: null,
                enraged: false,
                shieldTimer: 0,
                shieldCooldown: Math.max(180, Math.round(460 * (diff.shieldCdMult || 1)))
            };
        }
        return b.ai;
    },

    getBossFamily(b) {
        if (b.type === 'mario_fly') return 'mario_fly';
        if (b.type === 'mario') return 'mario';
        if (b.type === 'tung_sahur') return 'tung_sahur';
        if (b.type === 'drone_tuktuk') return 'drone_tuktuk';
        if (b.type === 'gibb_student') return 'gibb_student';
        if (b.type === 'tuktuk_gpu' || b.type === 'tuktuk_dual_gpu') return 'tuktuk';
        if (b.type === 'adam' || b.type === 'adam_miniboss') return 'adam';
        if (b.isDuoPartner) return 'adam';
        return 'monika';
    },

    getBossPattern(b) {
        if (b.isDuoPartner && b.type === 'adam') return BOSS_PATTERNS.duo_partner;
        return BOSS_PATTERNS[b.type] || BOSS_PATTERNS.monika;
    },

    bossCanMove(b) {
        const ai = b.ai;
        if (!ai) return true;
        return ai.stun <= 0 && !ai.charge && !ai.telegraph;
    },

    bossSpeedMult(b) {
        const diff = this.getActiveDifficulty ? this.getActiveDifficulty() : { speedMult: 1 };
        const base = !b.ai ? 1 : (b.ai.enraged ? 1.55 : (b.ai.phase === 2 ? 1.3 : 1));
        return base * (diff.speedMult || 1);
    },

    isBossStunned(b) {
        return !!(b && b.ai && b.ai.stun > 0);
    },

    resetCombatExtras() {
        this.hazards = [];
        this.player.stunTimer = 0;
        this.player.pushVx = 0;
    },

    dirToPlayer(b) {
        return (this.player.x + this.player.w / 2) < (b.x + b.w / 2) ? -1 : 1;
    },

    // ---------------------------------------------------------------------
    // MAIN AI TICK
    // ---------------------------------------------------------------------
    updateBossAI(b, other) {
        const ai = this.ensureBossAI(b);
        const diff = this.getActiveDifficulty ? this.getActiveDifficulty() : { aggroMult: 1, shieldCdMult: 1 };
        const p2Threshold = (this.level && this.level.phase2Threshold) || BOSS_TUNING.phase2Threshold;

        if (ai.phase === 1 && b.hp <= b.maxHp * p2Threshold) {
            this.enterBossPhase2(b, false);
        }

        const shieldAllowed = !b.isMiniBoss && !b.isStageVanguard && b.type !== 'gibb_student' && (!b.isDuoPartner || (this.level && this.level.duoShieldEnabled));
        if (ai.shieldTimer > 0) {
            ai.shieldTimer--;
        } else if (
            this.level && this.level.bossShieldEnabled &&
            shieldAllowed &&
            b.hp <= b.maxHp * 0.65 && ai.stun <= 0
        ) {
            ai.shieldCooldown--;
            if (ai.shieldCooldown <= 0) {
                ai.shieldTimer = 260;
                ai.shieldCooldown = Math.max(420, Math.round(980 * (diff.shieldCdMult || 1)));
                this.addFloatingText("🛡 PRÜFUNGS-SCHILD! [R] ODER SCHALTER!", b.x + b.w * 0.5, b.y - 44, '#00d2d3', 19);
                this.shockwaves.push({ x: b.x + b.w * 0.5, y: b.y + b.h * 0.5, radius: 20, maxRadius: 150, color: '#00d2d3', alpha: 0.85 });
            }
        }

        // Queued follow-up shots (volleys, double waves)
        for (let i = ai.pending.length - 1; i >= 0; i--) {
            const job = ai.pending[i];
            job.delay--;
            if (job.delay <= 0) {
                ai.pending.splice(i, 1);
                job.fire();
            }
        }

        if (ai.stun > 0) {
            ai.stun--;
            if (ai.stun % 14 === 0) {
                this.spawnBurst(b.x + b.w * 0.5, b.y + 6, 3, '#ffd32a', 2.5, 18);
            }
            return;
        }

        if (ai.charge) {
            this.updateTukTukCharge(b);
            return;
        }

        if (ai.telegraph) {
            const tg = ai.telegraph;
            tg.timer--;
            b.facing = tg.dir;
            if (tg.timer <= 0) {
                ai.telegraph = null;
                this.executeBossAttack(b, tg);
                const [minCd, maxCd] = this.getBossPattern(b).cooldown;
                let cd = minCd + Math.random() * (maxCd - minCd);
                if (this.level && this.level.bossAggression) cd *= this.level.bossAggression;
                if (ai.phase === 2) cd *= 0.85;
                if (ai.enraged) cd *= 0.82;
                const aggro = diff.aggroMult || 1;
                cd /= aggro;
                const minClamp = aggro >= 1.55 ? 18 : (aggro >= 1.25 ? 26 : (aggro < 1 ? 52 : 42));
                ai.cooldown = Math.max(minClamp, Math.round(cd));
            }
            return;
        }

        // In the duo fight, wait while the other boss is winding up or charging
        const otherBusy = other && other.hp > 0 && other.ai && (other.ai.telegraph || other.ai.charge);
        if (otherBusy) return;

        ai.cooldown--;
        if (ai.cooldown <= 0) {
            this.startBossTelegraph(b);
        }
    },

    enterBossPhase2(b, enraged) {
        const ai = this.ensureBossAI(b);
        ai.phase = 2;
        ai.telegraph = null;
        ai.pending = [];
        ai.cooldown = 50;
        if (enraged) ai.enraged = true;

        const family = this.getBossFamily(b);
        const line = BOSS_PHASE2_LINES[family];
        const cx = b.x + b.w * 0.5;

        this.screenShake = 16;
        this.radialFlashTimer = 14;
        this.spawnBurst(cx, b.y + b.h * 0.5, 30, '#ff3838', 9, 26);
        this.shockwaves.push({ x: cx, y: b.y + b.h * 0.5, radius: 18, maxRadius: 220, color: '#ff3838', alpha: 0.9 });
        this.addFloatingText(enraged ? "ALLEI NO WÜETENDER! 💢" : "PHASE 2: WÜTEND! 💢", cx, b.y - 60, '#ff3838', 28);
        this.addFloatingText(`"${line.text}"`, cx, b.y - 26, '#ffd32a', 17);
        const chosenClip = (enraged && line && line.enrageClip) ? line.enrageClip : (line && line.clip);
        if (chosenClip) window.soundManager.playClip(chosenClip);
    },

    checkDuoEnrage() {
        const pairs = [[this.boss, this.duoPartner], [this.duoPartner, this.boss]];
        for (const [survivor, fallen] of pairs) {
            if (survivor && fallen && survivor.hp > 0 && fallen.hp <= 0) {
                const ai = this.ensureBossAI(survivor);
                if (!ai.enraged) this.enterBossPhase2(survivor, true);
            }
        }
    },

    // ---------------------------------------------------------------------
    // TELEGRAPH
    // ---------------------------------------------------------------------
    startBossTelegraph(b) {
        const ai = b.ai;
        const pattern = this.getBossPattern(b);
        const list = ai.phase === 2 ? pattern.p2 : pattern.p1;

        let attack = list[Math.floor(Math.random() * list.length)];
        // Avoid the same special attack twice in a row
        if (attack === ai.last && BOSS_ATTACKS[attack].warn !== undefined) {
            attack = list[Math.floor(Math.random() * list.length)];
        }
        ai.last = attack;

        const info = BOSS_ATTACKS[attack];
        const diff = this.getActiveDifficulty ? this.getActiveDifficulty() : { telegraphBonus: 0 };
        const tgFrames = Math.max(12, info.telegraph + (diff.telegraphBonus || 0));
        const tg = {
            attack: attack,
            timer: tgFrames,
            max: tgFrames,
            dir: this.dirToPlayer(b),
            lane: null,
            spots: null
        };

        let warn = info.warn;
        if (attack === 'lane') {
            tg.lane = Math.random() < 0.5 ? 'high' : 'low';
            warn = tg.lane === 'high' ? "FRISBEES OBEN! ⬇ DUCKEN!" : "FRISBEES UNTEN! ⬆ SPRING!";
        }
        if (attack === 'fire') {
            const minX = 60;
            const maxX = Math.max(minX + 200, canvas.width * 0.56);
            tg.spots = [];
            const count = ai.enraged ? 4 : 3;
            for (let i = 0; i < count; i++) {
                const slice = (maxX - minX) / count;
                tg.spots.push(minX + slice * i + Math.random() * Math.max(10, slice - 90));
            }
            // Always put one patch under the player so standing still is not safe
            tg.spots[Math.floor(Math.random() * count)] = Math.max(minX, this.player.x - 10);
        }

        ai.telegraph = tg;

        if (warn) {
            this.addFloatingText(warn, b.x + b.w * 0.5, b.y - 58, '#ff6b81', 19);
        }
        const chaos = window.soundManager ? window.soundManager.getSoundChaosLevel() : 2;
        const playChance = chaos >= 3 ? 1.0 : (chaos === 1 ? 0.45 : 0.65);
        if ((info.clip || info.altClips) && Math.random() < playChance) {
            const pool = [info.clip, ...(info.altClips || [])].filter(Boolean);
            if (pool.length > 0) {
                window.soundManager.playClip(
                    pool[Math.floor(Math.random() * pool.length)],
                    null,
                    1.0,
                    chaos === 1 ? { lowPriority: true } : {}
                );
                if (chaos >= 3 && Math.random() < 0.55 && pool.length > 1) {
                    const second = pool[Math.floor(Math.random() * pool.length)];
                    window.soundManager.playClip(second);
                }
            }
        }
    },

    // ---------------------------------------------------------------------
    // ATTACK EXECUTION
    // ---------------------------------------------------------------------
    executeBossAttack(b, tg) {
        const dir = tg.dir;
        const gy = this.player.groundY;
        const ph = this.player.h;
        const originX = dir < 0 ? b.x : b.x + b.w;
        const p2 = b.ai.phase === 2;
        const diff = this.getActiveDifficulty ? this.getActiveDifficulty() : { projSpeedMult: 1, dmgMult: 1, speedMult: 1 };
        const pSpd = diff.projSpeedMult || 1;
        const sDmg = (base) => Math.max(3, Math.round(base * (diff.dmgMult || 1)));
        b.attackAnimTimer = 22;

        switch (tg.attack) {
            case 'card':
                this.bossFireAttack(b, 'red_card');
                break;
            case 'frisbee':
                this.bossFireAttack(b, 'frisbee');
                break;
            case 'cable':
                this.bossFireAttack(b, 'broken_cable');
                break;

            case 'dual_cable': {
                const spd = (p2 ? 11.2 : 10.0) * pSpd;
                this.projectiles.push({
                    x: originX, y: b.y + b.h * 0.34,
                    vx: spd * dir, vy: (this.player.y - b.y) * 0.015,
                    w: 44, h: 42,
                    isPlayer: false, type: 'broken_cable', damage: sDmg(10),
                    rotation: 0, trailColor: '#00d2d3'
                });
                window.soundManager.playThrow();
                b.ai.pending.push({
                    delay: 15,
                    fire: () => {
                        if (b.hp <= 0) return;
                        b.attackAnimTimer = 14;
                        this.projectiles.push({
                            x: originX, y: b.y + b.h * 0.56,
                            vx: (spd + 0.8 * pSpd) * dir, vy: 0,
                            w: 44, h: 42,
                            isPlayer: false, type: 'broken_cable', damage: sDmg(10),
                            rotation: 0, trailColor: '#ff6348'
                        });
                        window.soundManager.playThrow();
                    }
                });
                break;
            }

            case 'arc': {
                // 3 red cards lobbed in arcs around the player
                const targetX = this.player.x + this.player.w / 2;
                const flight = 52;
                const spreads = p2 ? [0.7, 0.9, 1.1, 1.3] : [0.75, 1.0, 1.25];
                for (const s of spreads) {
                    const vx = ((targetX - originX) / flight) * s;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.2,
                        vx: vx, vy: -10.5, g: 0.42,
                        w: 40, h: 40,
                        isPlayer: false, type: 'red_card', damage: sDmg(10),
                        rotation: 0, trailColor: '#ff3838'
                    });
                }
                window.soundManager.playThrow();
                break;
            }

            case 'wave': {
                // Ground wave of absence slips: jump over it
                const fireWave = () => {
                    if (b.hp <= 0) return;
                    this.projectiles.push({
                        x: originX, y: gy - 46,
                        vx: 8.0 * pSpd * dir, vy: 0,
                        w: 78, h: 46,
                        isPlayer: false, type: 'absenz_wave', damage: sDmg(11),
                        rotation: 0, noSpin: true, trailColor: '#ff4757'
                    });
                    this.spawnBurst(originX, gy - 20, 10, '#ff4757', 5, 16);
                };
                fireWave();
                if (p2) b.ai.pending.push({ delay: 36, fire: fireWave });
                break;
            }

            case 'shout': {
                // Full-height blast that pushes the player back: block it
                this.projectiles.push({
                    x: originX, y: gy - 175,
                    vx: 10.0 * pSpd * dir, vy: 0,
                    w: 70, h: 175,
                    isPlayer: false, type: 'shout_blast', damage: sDmg(7),
                    rotation: 0, noSpin: true, trailColor: '#ffd32a',
                    effect: 'push'
                });
                this.shockwaves.push({ x: originX, y: b.y + b.h * 0.35, radius: 14, maxRadius: 160, color: '#ffd32a', alpha: 0.85 });
                this.screenShake = 9;
                break;
            }

            case 'lane': {
                // Frisbee volley at one height: high = duck, low = jump
                const y = tg.lane === 'high' ? gy - ph * 0.85 : gy - 40;
                const count = p2 ? 5 : 4;
                for (let i = 0; i < count; i++) {
                    b.ai.pending.push({
                        delay: i * 10 + 1,
                        fire: () => {
                            if (b.hp <= 0) return;
                            b.attackAnimTimer = 12;
                            this.projectiles.push({
                                x: originX, y: y,
                                vx: 9.6 * pSpd * dir, vy: 0,
                                w: 46, h: 28,
                                isPlayer: false, type: 'frisbee', damage: sDmg(8),
                                rotation: 0, trailColor: '#ff4757'
                            });
                            window.soundManager.playThrow();
                        }
                    });
                }
                break;
            }

            case 'basketball': {
                const speeds = p2 ? [4.6, 6.4, 8.2] : [5.2, 7.4];
                for (const s of speeds) {
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.3,
                        vx: s * pSpd * dir, vy: -7 - Math.random() * 3, g: 0.5, bounce: 0.8, bounces: 0,
                        w: 42, h: 42,
                        isPlayer: false, type: 'basketball', damage: sDmg(10),
                        rotation: 0, trailColor: '#ffa502'
                    });
                }
                window.soundManager.playThrow();
                break;
            }

            case 'whistle': {
                // Head-height sound wave: duck under it or get stunned
                this.projectiles.push({
                    x: originX, y: gy - ph * 0.98,
                    vx: 9.4 * pSpd * dir, vy: 0,
                    w: 60, h: ph * 0.36,
                    isPlayer: false, type: 'whistle_wave', damage: sDmg(5),
                    rotation: 0, noSpin: true, trailColor: '#00d2d3',
                    effect: 'stun'
                });
                window.soundManager.playThrow();
                break;
            }

            case 'charge': {
                b.ai.charge = {
                    dir: dir,
                    speed: (p2 ? 15.4 : 12.8) * (diff.speedMult || 1),
                    hitDone: false,
                    reboundsLeft: 0
                };
                b.facing = dir;
                this.screenShake = 10;
                break;
            }

            case 'overclock_charge': {
                b.ai.charge = {
                    dir: dir,
                    speed: (p2 ? 17.5 : 15.2) * (diff.speedMult || 1),
                    hitDone: false,
                    reboundsLeft: p2 ? 1 : 0,
                    isOverclock: true
                };
                b.facing = dir;
                this.screenShake = 13;
                break;
            }

            case 'fire': {
                for (const x of tg.spots || []) {
                    this.hazards.push({ x: x, w: 92, armIn: 32, life: 190 });
                }
                this.screenShake = 8;
                break;
            }

            case 'energy_can': {
                this.projectiles.push({
                    x: originX, y: b.y + b.h * 0.36,
                    vx: 9.2 * pSpd * dir, vy: (this.player.y - b.y) * 0.015,
                    w: 38, h: 42,
                    isPlayer: false, type: 'energy_can', damage: sDmg(9),
                    rotation: 0, trailColor: '#38bdf8'
                });
                window.soundManager.playThrow();
                break;
            }

            case 'laptop_arc': {
                const targetX = this.player.x + this.player.w / 2;
                const flight = 50;
                const spreads = p2 ? [0.72, 0.95, 1.18] : [0.80, 1.12];
                for (const s of spreads) {
                    const vx = ((targetX - originX) / flight) * s;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.22,
                        vx: vx, vy: -10.8, g: 0.43,
                        w: 46, h: 40,
                        isPlayer: false, type: 'laptop', damage: sDmg(10),
                        rotation: 0, trailColor: '#00d2d3'
                    });
                }
                window.soundManager.playThrow();
                break;
            }

            case 'bag_high': {
                this.projectiles.push({
                    x: originX, y: gy - ph * 0.96,
                    vx: 9.0 * pSpd * dir, vy: 0,
                    w: 54, h: ph * 0.34,
                    isPlayer: false, type: 'energy_can', damage: sDmg(9),
                    rotation: 0, trailColor: '#38bdf8'
                });
                window.soundManager.playThrow();
                break;
            }

            case 'desk_slide': {
                this.projectiles.push({
                    x: originX, y: gy - 44,
                    vx: 8.4 * pSpd * dir, vy: 0,
                    w: 66, h: 44,
                    isPlayer: false, type: 'broken_cable', damage: sDmg(10),
                    rotation: 0, noSpin: true, trailColor: '#ff9f1a'
                });
                this.spawnBurst(originX, gy - 18, 8, '#38bdf8', 5, 14);
                window.soundManager.playThrow();
                break;
            }

            case 'sahur_bat': {
                const fireBatSwing = () => {
                    if (b.hp <= 0) return;
                    b.attackAnimTimer = 18;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.28,
                        vx: 10.6 * pSpd * dir, vy: (this.player.y - b.y) * 0.015,
                        w: 58, h: 48,
                        isPlayer: false, type: 'sahur_shockwave', damage: sDmg(11),
                        rotation: 0, noSpin: true, trailColor: '#ff9f1a'
                    });
                    window.soundManager.playBatSmash();
                    this.screenShake = 8;
                    this.spawnBurst(originX, b.y + b.h * 0.35, 10, '#ffa502', 5.5, 16);
                };
                fireBatSwing();
                if (p2) b.ai.pending.push({ delay: 22, fire: fireBatSwing });
                break;
            }

            case 'sahur_dash': {
                b.ai.charge = {
                    dir: dir,
                    speed: (p2 ? 15.6 : 13.0) * (diff.speedMult || 1),
                    hitDone: false,
                    reboundsLeft: 0,
                    isSahurDash: true
                };
                b.facing = dir;
                window.soundManager.playBatSmash();
                this.screenShake = 11;
                break;
            }

            case 'sahur_shockwave': {
                const fireSahurWave = () => {
                    if (b.hp <= 0) return;
                    b.attackAnimTimer = 18;
                    this.projectiles.push({
                        x: originX, y: gy - 50,
                        vx: 8.6 * pSpd * dir, vy: 0,
                        w: 80, h: 50,
                        isPlayer: false, type: 'sahur_shockwave', damage: sDmg(11),
                        rotation: 0, noSpin: true, trailColor: '#ffa502'
                    });
                    this.spawnBurst(originX, gy - 22, 12, '#ffa502', 5.5, 16);
                    window.soundManager.playBatSmash();
                };
                fireSahurWave();
                if (p2) b.ai.pending.push({ delay: 32, fire: fireSahurWave });
                break;
            }

            case 'drone_pizza': {
                const spd = (p2 ? 9.6 : 8.2) * pSpd;
                const aimX = (this.player.x + this.player.w * 0.5) - originX;
                const aimY = (this.player.y + this.player.h * 0.5) - (b.y + b.h * 0.45);
                const baseAng = Math.atan2(aimY, aimX);
                const offsets = p2 ? [-0.26, 0, 0.26] : [-0.18, 0.18];
                for (const off of offsets) {
                    const ang = baseAng + off;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.42,
                        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
                        w: 44, h: 44,
                        isPlayer: false, type: 'fire_pizza', damage: sDmg(10),
                        rotation: 0, trailColor: '#ff6348'
                    });
                }
                window.soundManager.playThrow();
                this.spawnBurst(originX, b.y + b.h * 0.45, 10, '#ff6348', 5, 16);
                break;
            }

            case 'drone_laser': {
                const fireDroneLaser = () => {
                    if (b.hp <= 0) return;
                    b.attackAnimTimer = 16;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.42,
                        vx: 12.2 * pSpd * dir, vy: 0,
                        w: 96, h: 24,
                        isPlayer: false, type: 'drone_laser', damage: sDmg(11),
                        rotation: 0, noSpin: true, trailColor: '#00d2d3'
                    });
                    window.soundManager.playRocketLaser();
                    this.spawnBurst(originX, b.y + b.h * 0.45, 10, '#00d2d3', 5, 14);
                };
                fireDroneLaser();
                if (p2) b.ai.pending.push({ delay: 24, fire: fireDroneLaser });
                break;
            }

            case 'drone_swoop': {
                b.ai.charge = {
                    dir: dir,
                    speed: (p2 ? 15.2 : 12.6) * (diff.speedMult || 1),
                    hitDone: false,
                    reboundsLeft: 0,
                    isAerial: true
                };
                b.facing = dir;
                window.soundManager.playRocketLaser();
                this.screenShake = 11;
                break;
            }

            // ---- MARIO (GROUND LEAF BLOWER & FLYING DUAL-LEAF-BLOWER) ----
            case 'leaf_vortex': {
                const fireVortex = (yOff = 0.42, spdBoost = 0) => {
                    if (b.hp <= 0) return;
                    b.attackAnimTimer = 18;
                    const aimY = ((this.player.y + this.player.h * 0.45) - (b.y + b.h * yOff)) * 0.014;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * yOff,
                        vx: (9.8 + spdBoost) * pSpd * dir, vy: Math.max(-3.5, Math.min(3.5, aimY)),
                        w: 48, h: 48,
                        isPlayer: false, type: 'leaf_vortex', damage: sDmg(10),
                        rotation: 0, trailColor: '#f39c12'
                    });
                    if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.0);
                    else window.soundManager.playThrow();
                    this.spawnBurst(originX, b.y + b.h * yOff, 10, '#f39c12', 5.5, 16);
                };
                fireVortex(0.42, 0);
                if (p2) b.ai.pending.push({ delay: 18, fire: () => fireVortex(0.52, 0.8) });
                break;
            }

            case 'blower_gust': {
                // Full-height golden leaf-blower wind blast that pushes Thenerean back: block [R] or dash!
                this.projectiles.push({
                    x: originX, y: gy - 178,
                    vx: (p2 ? 11.2 : 9.8) * pSpd * dir, vy: 0,
                    w: 84, h: 178,
                    isPlayer: false, type: 'blower_gust', damage: sDmg(9),
                    rotation: 0, noSpin: true, trailColor: '#f39c12',
                    effect: 'push'
                });
                if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.35);
                this.shockwaves.push({ x: originX, y: b.y + b.h * 0.45, radius: 16, maxRadius: 180, color: '#f39c12', alpha: 0.88 });
                this.spawnBurst(originX, b.y + b.h * 0.45, 18, '#e67e22', 6.5, 20);
                this.screenShake = 10;
                break;
            }

            case 'pumpkin_volley': {
                const targetX = this.player.x + this.player.w / 2;
                const flight = 52;
                const spreads = p2 ? [0.68, 0.90, 1.12, 1.32] : [0.76, 1.0, 1.24];
                for (const s of spreads) {
                    const vx = ((targetX - originX) / flight) * s;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.25,
                        vx: vx, vy: -10.4, g: 0.44, bounce: 0.65, bounces: 0,
                        w: 44, h: 44,
                        isPlayer: false, type: 'autumn_pumpkin', damage: sDmg(10),
                        rotation: 0, trailColor: '#e67e22'
                    });
                }
                if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(0.95);
                else window.soundManager.playThrow();
                this.spawnBurst(originX, b.y + b.h * 0.3, 12, '#e67e22', 5, 16);
                break;
            }

            case 'leaf_cyclone': {
                const fireCyclone = () => {
                    if (b.hp <= 0) return;
                    b.attackAnimTimer = 20;
                    this.projectiles.push({
                        x: originX, y: gy - 54,
                        vx: (p2 ? 9.4 : 8.4) * pSpd * dir, vy: 0,
                        w: 84, h: 54,
                        isPlayer: false, type: 'leaf_cyclone', damage: sDmg(11),
                        rotation: 0, noSpin: true, trailColor: '#e67e22'
                    });
                    if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.15);
                    this.spawnBurst(originX, gy - 24, 14, '#f39c12', 6, 18);
                };
                fireCyclone();
                if (p2) b.ai.pending.push({ delay: 30, fire: fireCyclone });
                break;
            }

            case 'dual_vortex': {
                const spd = (p2 ? 9.8 : 8.4) * pSpd;
                const aimX = (this.player.x + this.player.w * 0.5) - originX;
                const aimY = (this.player.y + this.player.h * 0.5) - (b.y + b.h * 0.48);
                const baseAng = Math.atan2(aimY, aimX);
                const offsets = p2 ? [-0.26, 0, 0.26] : [-0.18, 0.18];
                for (const off of offsets) {
                    const ang = baseAng + off;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.45,
                        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
                        w: 48, h: 48,
                        isPlayer: false, type: 'leaf_vortex', damage: sDmg(10),
                        rotation: 0, trailColor: '#f39c12'
                    });
                }
                if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.2);
                this.spawnBurst(originX, b.y + b.h * 0.45, 14, '#f39c12', 5.5, 16);
                break;
            }

            case 'dual_dive_gust': {
                const fireBeam = () => {
                    if (b.hp <= 0) return;
                    b.attackAnimTimer = 18;
                    const aimX = (this.player.x + this.player.w * 0.5) - originX;
                    const aimY = (this.player.y + this.player.h * 0.5) - (b.y + b.h * 0.48);
                    const ang = Math.atan2(aimY, aimX);
                    const spd = 11.4 * pSpd;
                    this.projectiles.push({
                        x: originX, y: b.y + b.h * 0.42,
                        vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
                        w: 96, h: 36,
                        isPlayer: false, type: 'blower_gust', damage: sDmg(11),
                        rotation: 0, noSpin: true, trailColor: '#f39c12',
                        effect: 'push'
                    });
                    if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.3);
                    this.spawnBurst(originX, b.y + b.h * 0.45, 14, '#ffd32a', 5.5, 16);
                };
                fireBeam();
                if (p2) b.ai.pending.push({ delay: 24, fire: fireBeam });
                break;
            }

            case 'fly_swoop': {
                b.ai.charge = {
                    dir: dir,
                    speed: (p2 ? 15.0 : 12.6) * (diff.speedMult || 1),
                    hitDone: false,
                    reboundsLeft: 0,
                    isAerial: true,
                    isMarioFly: true
                };
                b.facing = dir;
                if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.4);
                this.screenShake = 11;
                break;
            }

            case 'leaf_rain': {
                const startX = b.x + b.w * 0.5 + dir * 80;
                const cols = Math.min(8, Math.max(4, Math.floor(Math.abs((dir < 0 ? startX - 35 : canvas.width - 35 - startX)) / 115)));
                for (let i = 0; i < cols; i++) {
                    b.ai.pending.push({
                        delay: 1 + i * 9,
                        fire: () => {
                            if (b.hp <= 0) return;
                            const x = startX + dir * i * 110 - 22;
                            const projType = i % 2 === 0 ? 'leaf_vortex' : 'autumn_pumpkin';
                            this.projectiles.push({
                                x, y: -48, vx: dir * 1.4, vy: 9.8 * pSpd, w: 44, h: 44,
                                isPlayer: false, type: projType, damage: sDmg(10),
                                rotation: 0, trailColor: '#e67e22'
                            });
                            this.spawnBurst(x + 22, 60, 5, '#f39c12', 3.5, 14);
                        }
                    });
                }
                if (window.soundManager.playLeafBlower) window.soundManager.playLeafBlower(1.25);
                break;
            }
        }
    },

    updateTukTukCharge(b) {
        const c = b.ai.charge;
        b.x += c.dir * c.speed;
        b.facing = c.dir;

        if (c.isAerial) {
            const minY = 72;
            const maxY = (this.level && this.level.mode === 'rocket_flight')
                ? (canvas.height - b.h - 54)
                : Math.max(120, this.player.groundY - b.h - 18);
            b.y = Math.max(minY, Math.min(maxY, b.y + (this.player.y - b.y) * 0.06));
            if (Math.random() > 0.35) {
                this.particles.push({
                    x: b.x + (c.dir < 0 ? b.w : 0), y: b.y + b.h * 0.5,
                    vx: -c.dir * (2.5 + Math.random() * 2), vy: (Math.random() - 0.5) * 2,
                    life: 20, maxLife: 20, color: c.isMarioFly ? (Math.random() > 0.5 ? '#f39c12' : '#e67e22') : '#00d2d3', size: 6 + Math.random() * 4
                });
            }
        } else {
            if (Math.random() > 0.3) this.spawnRunDust(b.x + (c.dir < 0 ? b.w : 0), this.player.groundY);
            if (Math.random() > 0.5) {
                this.particles.push({
                    x: b.x + b.w * 0.5, y: b.y + 20,
                    vx: -c.dir * (2 + Math.random() * 2), vy: -2 - Math.random() * 2,
                    life: 22, maxLife: 22, color: c.isSahurDash ? '#ffa502' : '#ff6348', size: 6 + Math.random() * 5
                });
            }
        }

        // Only the lower part of the ground charge hurts so it can be jumped over; aerial swoops use full hull
        const hitY = c.isAerial ? (b.y + 8) : (b.y + b.h * 0.50);
        const hitH = c.isAerial ? Math.max(24, b.h - 16) : (b.h * 0.50);
        const p = this.player;
        if (!c.hitDone && this.checkCollision(b.x + 12, hitY, b.w - 24, hitH, p.x + 10, p.y + 10, p.w - 20, p.h - 14)) {
            c.hitDone = true;
            if (p.isBlocking && this.isPerfectBlockTiming()) {
                // "Niemert chunt an mir verbi!" - the charge is stopped dead
                b.ai.charge = null;
                b.x -= c.dir * 30;
                this.stunBoss(b, BOSS_TUNING.chargeBlockStunFrames);
                const stopMsg = c.isAerial
                    ? "PERFEKT! DRONE GSTOPPT! ⚡"
                    : (c.isSahurDash ? "PERFEKT! SAHUR GSTOPPT! ⚡" : "PERFEKT! TUKTUK GSTOPPT! ⚡");
                this.onPerfectBlockReward(p.x + p.w * 0.5, p.y + p.h * 0.45, stopMsg);
                return;
            }
            if (p.isBlocking) {
                this.onBlockSuccess(p.x + p.w * 0.5, p.y + p.h * 0.45);
            } else {
                const diffC = this.getActiveDifficulty ? this.getActiveDifficulty() : { dmgMult: 1 };
                const chargeDmg = Math.max(8, Math.round((c.isOverclock ? 18 : 15) * (diffC.dmgMult || 1)));
                const hitReason = c.isAerial ? 'drone_laser' : (c.isSahurDash ? 'sahur_bat' : 'tuktuk_charge');
                if (this.onPlayerHit(chargeDmg, hitReason)) {
                    p.pushVx = c.dir * 14;
                }
            }
        }

        const minX = 20;
        const maxX = canvas.width - b.w - 20;
        if (b.x <= minX || b.x >= maxX) {
            b.x = Math.max(minX, Math.min(maxX, b.x));
            if (c.reboundsLeft > 0) {
                c.reboundsLeft--;
                c.dir = -c.dir;
                c.hitDone = false;
                b.facing = c.dir;
                this.screenShake = 12;
                this.spawnBurst(b.x + (c.dir > 0 ? 0 : b.w), b.y + b.h * 0.6, 16, '#00d2d3', 7, 18);
                this.addFloatingText("⚡ REBOUND-TURBO! NOCHMAL SPRINGEN!", b.x + b.w * 0.5, b.y - 54, '#00d2d3', 20);
                return;
            }
            b.ai.charge = null;
            b.moveDir = -c.dir;
            this.screenShake = 14;
            this.spawnBurst(b.x + (c.dir < 0 ? 0 : b.w), b.y + b.h * 0.6, 22, '#ffa502', 8, 22);
            this.addFloatingText("ÜBERHITZT! [Q] KOMBO!", b.x + b.w * 0.5, b.y - 58, '#ffd32a', 21);
            this.stunBoss(b, BOSS_TUNING.chargeStunFrames);
        }
    },

    // ---------------------------------------------------------------------
    // GROUND HAZARDS (TukTuk fire)
    // ---------------------------------------------------------------------
    updateBossHazards() {
        if (!this.hazards) return;
        const p = this.player;
        for (let i = this.hazards.length - 1; i >= 0; i--) {
            const h = this.hazards[i];
            if (h.armIn > 0) {
                h.armIn--;
                continue;
            }
            h.life--;
            const isElectric = h.theme === 'electric';
            if (Math.random() > 0.5) {
                this.particles.push({
                    x: h.x + Math.random() * h.w, y: p.groundY - 4,
                    vx: (Math.random() - 0.5) * 1.4, vy: -2 - Math.random() * 2.5,
                    life: 18, maxLife: 18,
                    color: isElectric ? (Math.random() > 0.5 ? '#00d2d3' : '#ffd32a') : (Math.random() > 0.5 ? '#ff6348' : '#ffa502'),
                    size: 5 + Math.random() * 5
                });
            }
            const feetOnGround = p.isGrounded && !p.standingPlatform && (p.y + p.h) >= (p.groundY - 14);
            const feetOnFire = feetOnGround && p.x + p.w - 16 > h.x && p.x + 16 < h.x + h.w;
            if (feetOnFire) {
                const diffH = this.getActiveDifficulty ? this.getActiveDifficulty() : { dmgMult: 1 };
                this.onPlayerHit(Math.max(4, Math.round((h.dmg || 6) * (diffH.dmgMult || 1))), isElectric ? 'floor_zone' : 'fire');
            }
            if (h.life <= 0) this.hazards.splice(i, 1);
        }
    },

    drawHazards() {
        if (!this.hazards || this.hazards.length === 0) return;
        const gy = this.player.groundY;
        ctx.save();
        for (const h of this.hazards) {
            const isElectric = h.theme === 'electric';
            if (h.armIn > 0) {
                const blink = Math.floor(this.animClock * 14) % 2 === 0;
                ctx.globalAlpha = blink ? 0.9 : 0.38;
                ctx.strokeStyle = isElectric ? '#ffd32a' : '#ff6348';
                ctx.lineWidth = 3;
                ctx.setLineDash([8, 6]);
                ctx.beginPath();
                ctx.ellipse(h.x + h.w / 2, gy, h.w / 2, 12, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                if (isElectric) {
                    ctx.font = '900 12px "Segoe UI", sans-serif';
                    ctx.textAlign = 'center';
                    ctx.fillStyle = '#ffd32a';
                    ctx.fillText('⬆ AUF PLATTFORM!', h.x + h.w * 0.5, gy - 18);
                }
                continue;
            }
            const fade = Math.min(1, h.life / 30);
            const flick = 0.85 + Math.sin(this.animClock * 22 + h.x) * 0.15;
            const grad = ctx.createLinearGradient(0, gy - 46, 0, gy + 6);
            if (isElectric) {
                grad.addColorStop(0, 'rgba(0, 210, 211, 0)');
                grad.addColorStop(0.45, 'rgba(0, 210, 211, 0.78)');
                grad.addColorStop(1, 'rgba(255, 211, 42, 0.92)');
            } else {
                grad.addColorStop(0, 'rgba(255, 211, 42, 0)');
                grad.addColorStop(0.45, 'rgba(255, 165, 2, 0.75)');
                grad.addColorStop(1, 'rgba(255, 56, 56, 0.95)');
            }
            ctx.globalAlpha = fade;
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.moveTo(h.x, gy + 4);
            const peaks = isElectric ? 7 : 5;
            for (let k = 0; k <= peaks; k++) {
                const px = h.x + (h.w / peaks) * k;
                const tall = (k % 2 === 0 ? 40 : 24) * flick;
                ctx.lineTo(px, gy - tall);
            }
            ctx.lineTo(h.x + h.w, gy + 4);
            ctx.closePath();
            ctx.fill();
        }
        ctx.restore();
    },

    // ---------------------------------------------------------------------
    // PLAYER STATUS (stun from whistle, push from shout / charge)
    // ---------------------------------------------------------------------
    applyPlayerStatus() {
        const p = this.player;
        if (p.stunTimer > 0) {
            p.stunTimer--;
            p.vx = 0;
            p.isBlocking = false;
        }
        if (p.pushVx) {
            p.x += p.pushVx;
            p.pushVx *= 0.85;
            if (Math.abs(p.pushVx) < 0.3) p.pushVx = 0;
        }
    },

    isPlayerStunned() {
        return this.player.stunTimer > 0;
    },

    applyHitEffect(proj) {
        if (proj.effect === 'push') {
            this.player.pushVx = Math.sign(proj.vx) * 16;
        } else if (proj.effect === 'stun') {
            this.player.stunTimer = BOSS_TUNING.playerStunFrames;
            this.addFloatingText("BETÄUBT! 💫", this.player.x + this.player.w * 0.5, this.player.y - 34, '#00d2d3', 21);
        }
    },

    drawPlayerStatus() {
        const p = this.player;
        if (p.stunTimer <= 0) return;
        this.drawStunStars(p.x + p.w / 2, p.y - 30, 3, 22);
    },

    // ---------------------------------------------------------------------
    // PERFECT BLOCK & SHOUT COMBO
    // ---------------------------------------------------------------------
    isPerfectBlockTiming() {
        const p = this.player;
        if (!p.isBlocking) return false;
        return (BOSS_TUNING.blockDuration - p.blockTimer) <= BOSS_TUNING.perfectBlockWindow;
    },

    // Turns an enemy projectile around toward the nearest living boss.
    reflectProjectile(proj) {
        const targets = [this.boss, this.duoPartner].filter(t => t && t.hp > 0);
        const px = this.player.x + this.player.w / 2;
        let target = null;
        let best = Infinity;
        for (const t of targets) {
            const d = Math.abs(t.x + t.w / 2 - px);
            if (d < best) { best = d; target = t; }
        }

        const dir = target ? Math.sign(target.x + target.w / 2 - px) || 1 : -Math.sign(proj.vx) || 1;
        const speed = Math.max(12, Math.abs(proj.vx) * 1.35);
        proj.isPlayer = true;
        proj.reflected = true;
        proj.vx = speed * dir;
        proj.g = 0;
        proj.bounce = 0;
        proj.effect = null;
        proj.x = dir > 0 ? this.player.x + this.player.w : this.player.x - proj.w;
        if (target) {
            const frames = Math.max(8, best / speed);
            const ty = target.y + target.h * 0.4;
            proj.vy = (ty - (proj.y + proj.h / 2)) / frames;
        } else {
            proj.vy = 0;
        }
        proj.damage = Math.round(Math.max(proj.damage, 15) * BOSS_TUNING.reflectDamageMult);
        proj.trailColor = '#00d2d3';

        this.onPerfectBlockReward(proj.x + proj.w / 2, proj.y + proj.h / 2, "PERFEKT! ⚡ ZRUGG!");
    },

    onPerfectBlockReward(x, y, label) {
        const p = this.player;
        p.blockCooldown = 0;
        p.megaEnergy = Math.min(p.maxMegaEnergy, p.megaEnergy + BOSS_TUNING.perfectBlockEnergy);
        this.updateBars();
        if (this.registerCombo) this.registerCombo(2);

        window.soundManager.playBlockSfx();
        window.soundManager.playClip('thenerean_niemert_verbi');
        this.showMemePopup("Niemert chunt an mir verbi! ⚡");
        this.screenShake = 11;
        this.radialFlashTimer = 8;
        this.spawnBurst(x, y, 22, '#ffd32a', 7, 22);
        this.spawnBurst(x, y, 14, '#00d2d3', 5, 18);
        this.shockwaves.push({ x: x, y: y, radius: 10, maxRadius: 130, color: '#ffd32a', alpha: 0.95 });
        this.addFloatingText(label, p.x + p.w * 0.5, p.y - 30, '#ffd32a', 26);
    },

    stunBoss(b, frames) {
        const ai = this.ensureBossAI(b);
        ai.stun = Math.max(ai.stun, frames);
        ai.telegraph = null;
        ai.pending = [];
        ai.charge = null;
    },

    // Damage of a player projectile against a boss, incl. shield mitigation, reflect stun and shout combo.
    resolvePlayerHit(target, proj) {
        let dmg = proj.damage;
        if (target && target.ai && target.ai.shieldTimer > 0) {
            if (proj.reflected) {
                target.ai.shieldTimer = 0;
                this.stunBoss(target, BOSS_TUNING.reflectStunFrames);
                this.spawnBurst(target.x + target.w * 0.5, target.y + target.h * 0.5, 24, '#00d2d3', 8, 22);
                this.addFloatingText("💥 SCHILD ZERSTÖRT! [Q] KOMBO!", target.x + target.w * 0.5, target.y - 58, '#00d2d3', 24);
                return dmg;
            }
            if (proj.type === 'law_book') {
                dmg = Math.max(6, Math.round(dmg * 0.35));
                this.addFloatingText("🛡 SCHILD!", target.x + target.w * 0.5, target.y - 44, '#00d2d3', 16);
            }
        }
        if (proj.type === 'mega_beam' && this.isBossStunned(target)) {
            dmg = Math.round(dmg * BOSS_TUNING.comboDamageMult);
            this.addFloatingText("KOMBO! ×" + BOSS_TUNING.comboDamageMult, target.x + target.w * 0.5, target.y - 52, '#00d2d3', 30);
            this.screenShake = 18;
            this.radialFlashTimer = 12;
        }
        if (proj.reflected) {
            this.stunBoss(target, BOSS_TUNING.reflectStunFrames);
            this.addFloatingText("BENOMMEN! [Q] KOMBO!", target.x + target.w * 0.5, target.y - 58, '#ffd32a', 20);
        }
        return dmg;
    },

    // ---------------------------------------------------------------------
    // PROJECTILE PHYSICS & DRAWING FOR NEW ATTACK TYPES
    // ---------------------------------------------------------------------
    // Returns true if the projectile should be removed.
    applyProjectileGravity(proj) {
        if (this.level && this.level.mode === 'rocket_flight') {
            if (!proj.g) return false;
            proj.vy += proj.g;
            return proj.y > canvas.height + 60;
        }
        if (!proj.g) return false;
        proj.vy += proj.g;
        const gy = this.player.groundY;
        if (proj.y + proj.h < gy) return false;

        if (proj.bounce) {
            proj.y = gy - proj.h;
            proj.vy = -Math.abs(proj.vy) * proj.bounce;
            proj.bounces = (proj.bounces || 0) + 1;
            return proj.bounces > 4;
        }
        this.spawnBurst(proj.x + proj.w / 2, gy - 4, 6, proj.trailColor || '#ff3838', 4, 14);
        return true;
    },

    // Returns true if it drew the projectile itself.
    drawSpecialProjectile(proj) {
        const cx = proj.x + proj.w / 2;
        const cy = proj.y + proj.h / 2;
        const color = proj.reflected ? '#00d2d3' : null;

        if (proj.type === 'absenz_wave') {
            ctx.save();
            const grad = ctx.createLinearGradient(proj.x, 0, proj.x + proj.w, 0);
            grad.addColorStop(0, 'rgba(255, 71, 87, 0.15)');
            grad.addColorStop(0.5, color || 'rgba(255, 71, 87, 0.9)');
            grad.addColorStop(1, 'rgba(255, 71, 87, 0.15)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(proj.x, proj.y, proj.w, proj.h, 10);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.font = '900 13px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('ABSENZ', cx, cy);
            ctx.restore();
            return true;
        }

        if (proj.type === 'sahur_shockwave') {
            ctx.save();
            const grad = ctx.createLinearGradient(proj.x, 0, proj.x + proj.w, 0);
            grad.addColorStop(0, 'rgba(255, 165, 2, 0.18)');
            grad.addColorStop(0.5, color || 'rgba(255, 165, 2, 0.92)');
            grad.addColorStop(1, 'rgba(255, 99, 72, 0.25)');
            ctx.fillStyle = grad;
            ctx.strokeStyle = color || '#ffd32a';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.roundRect(proj.x, proj.y, proj.w, proj.h, 12);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#080b12';
            ctx.font = '900 13px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('BONK!', cx, cy);
            ctx.restore();
            return true;
        }

        if (proj.type === 'drone_laser') {
            ctx.save();
            const beamCol = color || '#00d2d3';
            ctx.shadowColor = beamCol;
            ctx.shadowBlur = 16;
            ctx.fillStyle = beamCol;
            ctx.beginPath();
            ctx.roundRect(proj.x, proj.y, proj.w, proj.h, 12);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.roundRect(proj.x + 6, proj.y + proj.h * 0.28, proj.w - 12, proj.h * 0.44, 6);
            ctx.fill();
            ctx.restore();
            return true;
        }

        if (proj.type === 'melon_laser') {
            ctx.save();
            ctx.shadowColor = '#2ed573';
            ctx.shadowBlur = 14;
            const grad = ctx.createLinearGradient(proj.x, 0, proj.x + proj.w, 0);
            grad.addColorStop(0, '#2ed573');
            grad.addColorStop(1, '#ff4757');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(proj.x, proj.y, proj.w, proj.h, 8);
            ctx.fill();
            ctx.fillStyle = '#ffffff';
            ctx.beginPath();
            ctx.roundRect(proj.x + 8, proj.y + proj.h * 0.3, proj.w - 14, proj.h * 0.4, 4);
            ctx.fill();
            ctx.restore();
            return true;
        }

        if (proj.type === 'blower_gust') {
            ctx.save();
            const base = color || '#f39c12';
            const facing = Math.sign(proj.vx) || -1;
            const grad = ctx.createLinearGradient(proj.x, proj.y, proj.x + proj.w, proj.y);
            grad.addColorStop(0, 'rgba(243, 156, 18, 0.12)');
            grad.addColorStop(0.5, color ? 'rgba(0, 210, 211, 0.72)' : 'rgba(255, 195, 42, 0.72)');
            grad.addColorStop(1, 'rgba(230, 126, 34, 0.18)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(proj.x, proj.y, proj.w, proj.h, 18);
            ctx.fill();
            ctx.strokeStyle = base;
            ctx.shadowColor = base;
            ctx.shadowBlur = 14;
            for (let k = 0; k < 3; k++) {
                ctx.globalAlpha = 0.92 - k * 0.24;
                ctx.lineWidth = 5.5 - k * 1.2;
                ctx.beginPath();
                const r = Math.min(proj.h * 0.55, 86) + k * 9;
                const ox = cx - facing * (r * 0.55 + k * 10);
                const a0 = facing > 0 ? -0.85 : Math.PI - 0.85;
                ctx.arc(ox, cy, r, a0, a0 + 1.7);
                ctx.stroke();
            }
            ctx.fillStyle = '#fff8dc';
            ctx.font = '900 13px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('💨 BLÄSER!', cx, cy);
            ctx.restore();
            return true;
        }

        if (proj.type === 'leaf_cyclone') {
            ctx.save();
            const grad = ctx.createLinearGradient(proj.x, 0, proj.x + proj.w, 0);
            grad.addColorStop(0, 'rgba(230, 126, 34, 0.20)');
            grad.addColorStop(0.5, color || 'rgba(243, 156, 18, 0.92)');
            grad.addColorStop(1, 'rgba(211, 84, 0, 0.24)');
            ctx.fillStyle = grad;
            ctx.strokeStyle = color || '#ffd32a';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.roundRect(proj.x, proj.y, proj.w, proj.h, 14);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = '#1b0d02';
            ctx.font = '900 13px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🍂 LAUB-WIRBEL!', cx, cy);
            ctx.restore();
            return true;
        }

        if (proj.type === 'shout_blast' || proj.type === 'whistle_wave') {
            ctx.save();
            const base = color || (proj.type === 'shout_blast' ? '#ffd32a' : '#00d2d3');
            const facing = Math.sign(proj.vx) || -1;
            ctx.strokeStyle = base;
            ctx.shadowColor = base;
            ctx.shadowBlur = 14;
            for (let k = 0; k < 3; k++) {
                ctx.globalAlpha = 0.9 - k * 0.25;
                ctx.lineWidth = 6 - k * 1.5;
                ctx.beginPath();
                const r = proj.h * 0.55 + k * 10;
                const ox = cx - facing * (r * 0.6 + k * 12);
                const a0 = facing > 0 ? -0.9 : Math.PI - 0.9;
                ctx.arc(ox, cy, r, a0, a0 + 1.8);
                ctx.stroke();
            }
            ctx.restore();
            return true;
        }

        return false;
    },

    getProjectileImage(proj) {
        switch (proj.type) {
            case 'mega_beam': return images.projectile_mega;
            case 'frisbee': return images.frisbee;
            case 'broken_cable': return images.broken_cable;
            case 'basketball': return images.basketball;
            case 'red_card': return images.red_card;
            case 'law_book': return images.item_gesetz;
            case 'energy_can': return images.energy_can;
            case 'laptop': return images.projectile_laptop;
            case 'fire_pizza': return images.fire_pizza;
            case 'melon_laser': return images.item_melon;
            case 'leaf_vortex': return images.leaf_vortex;
            case 'autumn_pumpkin': return images.autumn_pumpkin;
            default: return proj.isPlayer ? images.item_gesetz : images.red_card;
        }
    },

    // ---------------------------------------------------------------------
    // BOSS OVERLAYS: telegraph, danger zones, stun, rage aura
    // ---------------------------------------------------------------------
    drawBossRageAura(b, footX, footY) {
        if (b.ai && b.ai.shieldTimer > 0) {
            ctx.save();
            const pulse = 1.0 + Math.sin(this.animClock * 12) * 0.04;
            const cy = footY - b.h * 0.5;
            const r = b.h * 0.62 * pulse;
            const sGrad = ctx.createRadialGradient(footX, cy, r * 0.4, footX, cy, r);
            sGrad.addColorStop(0, 'rgba(0, 210, 211, 0.08)');
            sGrad.addColorStop(0.8, 'rgba(0, 210, 211, 0.35)');
            sGrad.addColorStop(1, 'rgba(255, 211, 42, 0.55)');
            ctx.fillStyle = sGrad;
            ctx.beginPath();
            ctx.arc(footX, cy, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#00d2d3';
            ctx.lineWidth = 3;
            ctx.stroke();
            ctx.restore();
        }
        if (!b.ai || b.ai.phase !== 2) return;
        ctx.save();
        const pulse = 0.55 + Math.sin(this.animClock * 9) * 0.2;
        const cy = footY - b.h * 0.5;
        const grad = ctx.createRadialGradient(footX, cy, b.h * 0.1, footX, cy, b.h * 0.75);
        grad.addColorStop(0, `rgba(255, 56, 56, ${0.4 * pulse})`);
        grad.addColorStop(1, 'rgba(255, 56, 56, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(footX, cy, b.h * 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    },

    drawBossStatus(b, footX, barY) {
        const ai = b.ai;
        if (!ai) return;

        if (ai.shieldTimer > 0) {
            this.drawNamePill("🛡 SCHILD: [R] ODER SCHALTER!", footX, barY - 46, '#00d2d3');
        }
        if (ai.stun > 0) {
            this.drawStunStars(footX, barY - 34, 4, 30);
            this.drawNamePill("BENOMMEN — [Q] KOMBO!", footX, barY - 62, '#ffd32a');
        }

        if (ai.telegraph) {
            this.drawTelegraph(b, ai.telegraph, footX, barY);
        }
    },

    drawTelegraph(b, tg, footX, barY) {
        const progress = 1 - tg.timer / tg.max;
        const gy = this.player.groundY;
        const ph = this.player.h;
        const blink = 0.45 + 0.4 * Math.abs(Math.sin(this.animClock * (8 + progress * 14)));

        ctx.save();

        // Danger zone toward the player
        let zone = null;
        switch (tg.attack) {
            case 'wave':    zone = { y: gy - 46, h: 46, label: '⬆ SPRING' }; break;
            case 'shout':   zone = { y: gy - 175, h: 175, label: '🛡 BLOCK' }; break;
            case 'whistle': zone = { y: gy - ph * 0.98, h: ph * 0.36, label: '⬇ DUCK' }; break;
            case 'charge':           zone = { y: gy - b.h * 0.45, h: b.h * 0.45, label: '⬆ SPRING' }; break;
            case 'overclock_charge': zone = { y: gy - b.h * 0.45, h: b.h * 0.45, label: '⚡ DOUBLE-SPRING!' }; break;
            case 'bag_high':        zone = { y: gy - ph * 0.96, h: ph * 0.34, label: '⬇ DUCK' }; break;
            case 'desk_slide':      zone = { y: gy - 44, h: 44, label: '⬆ SPRING' }; break;
            case 'sahur_shockwave': zone = { y: gy - 50, h: 50, label: '⬆ SPRING' }; break;
            case 'sahur_dash':      zone = { y: gy - b.h * 0.50, h: b.h * 0.50, label: '⬆ SPRING / 🛡' }; break;
            case 'sahur_bat':       zone = { y: b.y + b.h * 0.22, h: 52, label: '🛡 BLOCK' }; break;
            case 'drone_laser':     zone = { y: b.y + b.h * 0.36, h: 34, label: '↕ LASER!' }; break;
            case 'drone_swoop':     zone = { y: b.y + 8, h: Math.max(32, b.h - 16), label: '⚡ ANFLUG!' }; break;
            case 'lane':
                zone = tg.lane === 'high'
                    ? { y: gy - ph * 0.85, h: 28, label: '⬇ DUCK' }
                    : { y: gy - 40, h: 28, label: '⬆ SPRING' };
                break;
        }

        if (zone) {
            const startX = tg.dir < 0 ? 0 : b.x + b.w;
            const endX = tg.dir < 0 ? b.x : canvas.width;
            const reach = (endX - startX) * Math.min(1, 0.35 + progress);
            const x = tg.dir < 0 ? endX - reach : startX;
            ctx.globalAlpha = 0.18 + 0.22 * blink;
            ctx.fillStyle = '#ff3838';
            ctx.fillRect(x, zone.y, reach, zone.h);
            ctx.globalAlpha = 0.9;
            ctx.strokeStyle = '#ff6b81';
            ctx.lineWidth = 2;
            ctx.setLineDash([10, 7]);
            ctx.strokeRect(x, zone.y, reach, zone.h);
            ctx.setLineDash([]);

            ctx.globalAlpha = blink + 0.15;
            ctx.font = '900 18px Outfit, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineWidth = 4;
            ctx.strokeStyle = '#080b12';
            const lx = tg.dir < 0 ? Math.max(70, x + reach * 0.35) : Math.min(canvas.width - 70, x + reach * 0.65);
            const ly = zone.y + Math.min(zone.h / 2, 30);
            ctx.strokeText(zone.label, lx, ly);
            ctx.fillStyle = '#ffffff';
            ctx.fillText(zone.label, lx, ly);
        }

        if (tg.attack === 'fire' && tg.spots) {
            ctx.globalAlpha = 0.3 + 0.4 * blink;
            ctx.fillStyle = '#ff6348';
            for (const sx of tg.spots) {
                ctx.beginPath();
                ctx.ellipse(sx + 46, gy, 46, 10, 0, 0, Math.PI * 2);
                ctx.fill();
            }
        }

        // "!" bubble above the boss, growing as the attack gets closer
        ctx.globalAlpha = 1;
        const r = 15 + progress * 7;
        const by = barY - 40;
        ctx.fillStyle = progress > 0.7 ? '#ff3838' : '#ffa502';
        ctx.shadowColor = ctx.fillStyle;
        ctx.shadowBlur = 16 * blink;
        ctx.beginPath();
        ctx.arc(footX, by, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${Math.round(r * 1.5)}px Outfit, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', footX, by + 1);

        ctx.restore();
    },

    drawStunStars(cx, cy, count, radius) {
        ctx.save();
        ctx.fillStyle = '#ffd32a';
        ctx.strokeStyle = '#080b12';
        ctx.lineWidth = 2;
        ctx.font = '900 20px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < count; i++) {
            const a = this.animClock * 5 + (Math.PI * 2 * i) / count;
            const x = cx + Math.cos(a) * radius;
            const y = cy + Math.sin(a) * radius * 0.35;
            ctx.strokeText('★', x, y);
            ctx.fillText('★', x, y);
        }
        ctx.restore();
    }
};

Object.assign(Game.prototype, BossAI);
