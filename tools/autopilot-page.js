// Test autopilot, evaluated inside the game page by tools/autofly.mjs. It flies the way a careful
// player would: it follows lines (the axis through a gate, a runway's centreline, a glide path),
// sets up again from far out when it misses, and keeps clear of the ground ahead.
// Not part of the game. `PICK` is replaced by autofly with the decision option to choose.
(async () => {
  const T = await import('/src/terrain.js');
  const W = await import('/src/world-map.js');
  const g = window.__ash, fm = g.fm;
  const DEG = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const wrap = (a) => ((a % 360) + 540) % 360 - 180;
  const bearing = (dx, dz) => Math.atan2(dx, -dz) / DEG;
  const ground = (x, z) => Math.max(T.heightAt(x, z), 0);
  const pick = PICK;
  const ap = { stageIndex: -1, mode: 'line', note: '' };
  window.__ap = ap;

  /** A line through (x, z) along heading h: how far along it and how far to its right we are. */
  const onLine = (x, z, h) => {
    const rx = fm.pos.x - x, rz = fm.pos.z - z, a = h * DEG;
    return { along: rx * Math.sin(a) - rz * Math.cos(a), cross: rx * Math.cos(a) + rz * Math.sin(a) };
  };
  /** Heading that intercepts and then tracks a line. */
  const track = (h, cross, gain = 0.22, maxCut = 55) => h - clamp(cross * gain, -maxCut, maxCut);
  const pointOn = (x, z, h, along) => ({ x: x + Math.sin(h * DEG) * along, z: z - Math.cos(h * DEG) * along });

  /** Highest ground in a fan ahead of the aircraft over the next `range` metres. */
  const terrainAhead = (hdg, range = 1500) => {
    let top = 0;
    for (const off of [-20, 0, 20]) {
      const a = (hdg + off) * DEG;
      for (let d = 0; d <= range; d += 150) top = Math.max(top, ground(fm.pos.x + Math.sin(a) * d, fm.pos.z - Math.cos(a) * d));
    }
    return top;
  };

  /**
   * Heading to arrive at (x, z) on heading h: fly a tangent onto a turning circle of radius R that
   * ends at the point, then fly the circle (Dubins guidance). Picks the shorter of the left and right
   * circles. Returns null when both circles are behind us (too close): the caller sets up again.
   */
  function arrive(x, z, h, R = 420) {
    let best = null;
    for (const s of [1, -1]) {
      const n = (h + 90 * s) * DEG;
      const cx = x + Math.sin(n) * R, cz = z - Math.cos(n) * R;
      const dx = cx - fm.pos.x, dz = cz - fm.pos.z, D = Math.hypot(dx, dz);
      const ringRadial = h - 90 * s;
      let hdg, length;
      if (D < R + 70) {
        // On (or inside) the circle: follow it, easing back out to the radius.
        const radial = bearing(fm.pos.x - cx, fm.pos.z - cz);
        hdg = radial + 90 * s + s * clamp((D - R) * 0.15, -35, 35);
        const arc = ((((ringRadial - radial) * s) % 360) + 360) % 360;
        if (arc > 300 && D < R * 0.8) continue;
        length = R * arc * DEG;
        const v = fm.vel.length();
        if (!best || length < best.length) best = { hdg, length, s, ff: s * Math.atan(v * v / (9.81 * R)) / DEG };
        continue;
      } else {
        const alpha = Math.asin(R / D) / DEG;
        hdg = bearing(dx, dz) - s * alpha;
        const entryRadial = hdg - 90 * s;
        const arc = ((((ringRadial - entryRadial) * s) % 360) + 360) % 360;
        length = Math.sqrt(D * D - R * R) + R * arc * DEG + Math.abs(wrap(hdg - fm.telemetry().heading)) * DEG * R;
      }
      if (!best || length < best.length) best = { hdg, length, s };
    }
    return best;
  }

  /** A course, a height and a speed for each kind of stage. */
  function plan(st, t) {
    const tgt = g.runner.target();
    const out = { hdg: t.heading, alt: 220, throttle: 0.72, flaps: 0, safeAlt: true, maxBank: 35 };
    if (!st) return out;
    const directTo = (x, z, r = 300) => {
      const dx = x - fm.pos.x, dz = z - fm.pos.z, dist = Math.hypot(dx, dz), brg = bearing(dx, dz);
      // Too close to turn onto it: run out straight, then come back.
      if (ap.mode === 'away') { if (dist > 1500) ap.mode = 'line'; return { hdg: ap.awayHdg, dist }; }
      if (dist < r + 450 && Math.abs(wrap(brg - t.heading)) > 70) { ap.mode = 'away'; ap.awayHdg = t.heading; }
      return { hdg: brg, dist };
    };

    if (st.type === 'rings' && tgt) {
      const ring = st.course.current();
      const L = onLine(ring.x, ring.z, ring.heading);
      const lined = L.along < 0 && L.along > -350 && Math.abs(L.cross) < 40 && Math.abs(wrap(ring.heading - t.heading)) < 30;
      if (ap.mode === 'away') {
        out.hdg = ap.awayHdg;
        if (Math.hypot(ring.x - fm.pos.x, ring.z - fm.pos.z) > 1400) ap.mode = 'line';
      } else if (lined) {
        out.hdg = track(ring.heading, L.cross, 0.6, 20);
      } else {
        const d = arrive(ring.x, ring.z, ring.heading);
        if (!d) {
          ap.mode = 'away'; ap.awayHdg = t.heading + 30; ap.note = `set up again for gate ${st.course.next + 1}`;
          out.hdg = ap.awayHdg;
        } else { out.hdg = d.hdg; out.bankFF = d.ff ?? 0; }
      }
      out.alt = ring.y;
      ap.dbg = { cmd: Math.round(((out.hdg % 360) + 360) % 360), along: Math.round(L.along), cross: Math.round(L.cross), dy: Math.round(fm.pos.y - ring.y), hdgErr: Math.round(wrap(ring.heading - t.heading)) };
      out.safeAlt = L.along < -900 || L.along > 0 || ap.mode !== 'line';
      out.throttle = 0.75;
      // Approach gates: slow down and set flaps like a pilot on final.
      if (g.runner.stages[g.runner.stageIndex + 1]?.type === 'land' && ring.y < 170) { out.flaps = 1; out.throttle = clamp(0.4 + (70 - t.ias) * 0.04, 0.1, 0.9); }
      out.maxBank = lined ? 20 : 45;
      return out;
    }

    if (st.type === 'land') {
      const target = g.runner.landTargetOverride ?? st.target;
      const id = target.runway ?? (target.any ? target.any[0].replace(/^\w+:/, '') : null);
      // Given a choice of strip or harbour, take the water: no lining up needed.
      const rw = target.runway ? W.runwayById(id) : null;
      if (rw) return planRunway(rw, t, out);
      const lg = W.lagoonById(target.lagoon ?? target.any.find((a) => a.startsWith('lagoon:')).slice(7));
      return planWater(lg, t, out);
    }

    if (st.type === 'drop') {
      const m = g.runner.ctx.effects.markers.find((z) => !z.hit) ?? (tgt && { x: tgt.x, z: tgt.z, r: tgt.r });
      if (!m) return out;
      // Arrive over the marker already heading for the next one, so the drops come in a line.
      const markers = g.runner.ctx.effects.markers.filter((z) => !z.hit);
      const next = markers[1];
      const h = next ? bearing(next.x - m.x, next.z - m.z) : bearing(m.x - fm.pos.x, m.z - fm.pos.z);
      const d = arrive(m.x, m.z, h, 380);
      out.hdg = d?.hdg ?? t.heading + 30;
      out.bankFF = d?.ff ?? 0;
      out.maxBank = 45;
      out.alt = ground(m.x, m.z) + 60;
      out.clear = 40;
      out.throttle = 0.6;
      const p = g.runner.predictDrop?.();
      // One crate per pass: wait for it to land before the next.
      if (p && Math.hypot(p.x - m.x, p.z - m.z) < m.r * 0.6 && g.runner.time - (ap.dropAt ?? -99) > 6) { if (g.runner.dropCrate()) { ap.note = 'crate away'; ap.dropAt = g.runner.time; } }
      return out;
    }

    if (st.type === 'escape') {
      // Turn away from the crater, best-glide speed.
      out.hdg = bearing(fm.pos.x, fm.pos.z);
      out.alt = fm.pos.y - 200;
      return out;
    }

    if (tgt) { const d = directTo(tgt.x, tgt.z, tgt.r ?? 200); out.hdg = d.hdg; }
    if (st.type === 'reach' && st.minAltFt) out.alt = st.minAltFt / 3.28 + 60;
    return out;
  }

  // ----- Runway: line up 3.5 km out on the centreline, 3.5° glide to 150 m past the threshold.
  function planRunway(rw, t, out) {
    const td = W.runwayPoint(rw, -rw.length / 2 + 150);
    const L = onLine(td.x, td.z, rw.heading);
    const dead = g.systems.engineOut;
    const slope = Math.tan((dead ? 5.8 : 3.5) * DEG);   // dead stick: a little steeper than the 5.3° best glide, so we stay high
    const glideAlt = rw.elev + 2.47 + Math.max(0, -L.along) * slope;
    if (ap.mode !== 'final') {
      const far = dead ? 2800 : 3500;
      const sp = pointOn(td.x, td.z, rw.heading, -far);
      const dist = Math.hypot(sp.x - fm.pos.x, sp.z - fm.pos.z);
      const d = arrive(sp.x, sp.z, rw.heading);
      out.hdg = d?.hdg ?? t.heading + 30;
      out.bankFF = d?.ff ?? 0;
      out.maxBank = 40;
      out.alt = Math.max(rw.elev + 2.47 + far * slope, rw.elev + 120);
      if (dead) deadStick(d, rw.elev + 2.47 + far * slope, out, t);
      if (L.along > -far - 50 && L.along < -100 && Math.abs(L.cross) < 150 && Math.abs(wrap(rw.heading - t.heading)) < 30) ap.mode = 'final';
      out.throttle = 0.65;
      return out;
    }
    out.hdg = track(rw.heading, L.cross, 0.35, 30);
    out.alt = glideAlt;
    out.safeAlt = false;
    // Dead stick: keep the flaps up (10:1 glide) until the strip is made.
    const made = fm.pos.y - glideAlt > 25 || L.along > -350;
    out.flaps = dead && !made ? 0 : 2;
    out.maxBank = 15;
    out.landing = true;
    out.vref = 60;
    if (L.along > 450 && fm.pos.y - rw.elev - 2.47 > 12 && !fm.onSurface) { ap.mode = 'line'; ap.note = 'go around'; }
    return out;
  }

  /**
   * Energy management with no engine: the height we need is the height at the start of final plus
   * the glide down the path still to fly (about 1 m in 10). With height to spare, keep circling.
   */
  function deadStick(d, finalAlt, out, t) {
    const need = finalAlt + (d?.length ?? 0) * 0.1 + 25;
    out.alt = -1e4;
    if (fm.pos.y > need + 40) { out.hdg = t.heading + 35 * (d?.s ?? 1); out.bankFF = 30 * (d?.s ?? 1); ap.note = 'circling down'; }
    else ap.note = '';
  }

  // ----- Water: approach across the widest water toward the lagoon's centre.
  function planWater(lg, t, out) {
    // Gliding: no time for a long pattern, come straight in from where we are.
    if (ap.waterHdg == null && g.systems.engineOut) ap.waterHdg = bearing(lg.x - fm.pos.x, lg.z - fm.pos.z);
    if (ap.waterHdg == null) {
      // Pick the approach heading whose last 1.5 km is lowest.
      let best = 1e9;
      for (let h = 0; h < 360; h += 15) {
        let top = 0;
        for (let d = 0; d <= 1800; d += 100) { const p = pointOn(lg.x, lg.z, h, -d); top = Math.max(top, ground(p.x, p.z) - d * 0.06); }
        const turn = Math.abs(wrap(h - bearing(lg.x - fm.pos.x, lg.z - fm.pos.z))) * 0.3;
        if (top + turn < best) { best = top + turn; ap.waterHdg = h; }
      }
    }
    const h = ap.waterHdg;
    const td = pointOn(lg.x, lg.z, h, -lg.r * 0.55);
    const L = onLine(td.x, td.z, h);
    const dead = g.systems.engineOut;
    const slope = Math.tan((dead ? 5.8 : 4) * DEG);
    const far = dead ? 800 : 1800;
    const glideAlt = 2.47 + Math.max(0, -L.along) * slope;
    if (ap.mode !== 'final') {
      const sp = pointOn(td.x, td.z, h, -far);
      const d = arrive(sp.x, sp.z, h);
      out.hdg = d?.hdg ?? t.heading + 30;
      out.bankFF = d?.ff ?? 0;
      out.maxBank = 40;
      if (dead) { deadStick(d, 2.47 + far * slope, out, t); }
      out.alt = Math.max(2.47 + far * slope, 120);
      if (L.along > -far - 50 && L.along < -100 && Math.abs(L.cross) < 150 && Math.abs(wrap(h - t.heading)) < 30) ap.mode = 'final';
      return out;
    }
    out.hdg = track(h, L.cross, 0.35, 30);
    out.alt = glideAlt;
    out.safeAlt = false;
    const madeW = fm.pos.y - glideAlt > 25 || L.along > -350;
    out.flaps = dead && !madeW ? 0 : 2;
    out.maxBank = 15;
    out.landing = true;
    out.vref = 58;
    const aglW = fm.pos.y - 2.47 - ground(fm.pos.x, fm.pos.z);
    if (L.along > lg.r * 0.9 && aglW > 12 && !fm.onSurface) { ap.mode = 'line'; ap.waterHdg = null; ap.note = 'go around'; }
    return out;
  }

  g.input.controls = () => {
    const st = g.runner.stage, t = fm.telemetry();
    if (g.runner.stageIndex !== ap.stageIndex) { ap.stageIndex = g.runner.stageIndex; ap.mode = 'line'; ap.waterHdg = null; ap.rollHdg = null; }
    if (g.decisions.active) g.decisions.pick(pick);
    const c = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7, flaps: 0, brake: 0, crank: false };
    const tgt = g.runner.target();
    const type = st?.type;

    if (fm.onSurface) {
      ap.rollHdg ??= t.heading;
      if (type === 'takeoff') {
        // Head for the lane marker if there is one, then hold that heading down the run.
        if (tgt) ap.rollHdg = Math.hypot(tgt.x - fm.pos.x, tgt.z - fm.pos.z) > 80 ? bearing(tgt.x - fm.pos.x, tgt.z - fm.pos.z) : ap.rollHdg;
        const err = wrap(ap.rollHdg - t.heading);
        const lined = Math.abs(err) < 12;
        c.yaw = clamp(err / 20, -1, 1);
        c.throttle = lined ? 1 : 0.35;
        c.flaps = 1;
        c.pitch = t.ias > 52 ? 0.55 : t.ias > 35 ? -0.1 : 0;
      } else if (type === 'dock' || type === 'board') {
        const dist = tgt ? Math.hypot(tgt.x - fm.pos.x, tgt.z - fm.pos.z) : 0;
        const err = tgt ? wrap(bearing(tgt.x - fm.pos.x, tgt.z - fm.pos.z) - t.heading) : 0;
        c.yaw = clamp(err / 25, -1, 1);
        const vt = type === 'board' ? 0 : clamp(dist / 15, 1.2, 8);
        c.throttle = clamp((vt - fm.speed) * 0.15 + 0.12, 0, 0.5);
        c.brake = fm.speed > vt + 1 ? 1 : 0;
        if (type === 'board') { c.throttle = 0; c.brake = 1; }
      } else if (type === 'land') {
        // Landed on the wrong surface (or bounced): go again.
        c.throttle = 1; c.flaps = 1; c.pitch = t.ias > 52 ? 0.5 : 0;
      } else { c.throttle = 0; c.brake = 1; c.yaw = 0; }
      return c;
    }
    ap.rollHdg = null;

    const p = plan(st, t);
    const agl = fm.pos.y - 2.47 - ground(fm.pos.x, fm.pos.z);
    let alt = p.alt;
    if (p.safeAlt) { const c = p.clear ?? 90; alt = Math.max(alt, terrainAhead(t.heading, c < 90 ? 900 : 1500) + c, terrainAhead(p.hdg, c < 90 ? 900 : 1500) + c); }
    let wantVs = clamp((alt - fm.pos.y) * 3.28 * 10, -1500, 1100);
    c.throttle = p.throttle;
    c.flaps = p.flaps;
    // Well above where we need to be: power back and flaps to come down steeply.
    if (alt - fm.pos.y < -60 && !p.landing && !g.systems.engineOut) { c.throttle = Math.min(c.throttle, 0.25); c.flaps = Math.max(c.flaps, 1); }
    if (p.landing) {
      c.throttle = clamp(0.35 + (p.vref - t.ias) * 0.05, 0, 1);
      if (agl < 9) { wantVs = -100 - agl * 25; c.throttle = 0; }
    }
    if (g.systems.engineOut) {
      // Dead stick: pitch for speed, not height.
      // Dead stick: pitch for speed, not height (68 kt best glide, 60 once the strip is made).
      const vref = p.landing && c.flaps > 0 ? 60 : 68;
      c.pitch = clamp((t.ias - vref) * 0.06, -0.6, 0.6);
      // Round out early: trade the extra speed for a gentle touchdown.
      if (p.landing && agl < 30) c.pitch = clamp((-(100 + agl * 25) - t.vsFpm) / 300, -0.3, 1);
    } else {
      if (t.ias < 52 && !(p.landing && agl < 9)) wantVs = Math.min(wantVs, -150);
      // Pull to hold height in a bank, as a pilot would.
      c.pitch = clamp((wantVs - t.vsFpm) / 450 + (1 / Math.cos(clamp(t.roll, -60, 60) * DEG) - 1) * 1.2, -1, 1);
    }
    const maxBank = agl < 30 ? 8 : p.maxBank;
    const bank = clamp((p.bankFF ?? 0) + wrap(p.hdg - t.heading) * 2, -maxBank, maxBank);
    c.roll = clamp((bank - t.roll) / 15, -1, 1);
    if (type === 'takeoff') { c.throttle = 1; c.flaps = 1; c.roll = clamp(-t.roll / 15, -1, 1); c.pitch = clamp((700 - t.vsFpm) / 450, -1, 1); }
    return c;
  };
})()
