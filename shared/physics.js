/* =========================================================
   Car physics — shared by server (authoritative) and client
   (local prediction). Deterministic arcade-top-down model.
   ========================================================= */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./constants'));
  else root.CarPhysics = factory(root.GR);
})(typeof self !== 'undefined' ? self : this, function (C) {
  const CAR = C.CAR;

  function newCar(track, s, lateral, color) {
    const p = track.pointAt(s);
    const x = p.x + p.nx * lateral;
    const y = p.y + p.ny * lateral;
    return {
      x, y,
      angle: Math.atan2(p.ty, p.tx),
      vx: 0, vy: 0,
      steer: 0,
      nitro: 1,
      lastS: s,
      raceDist: 0,
      lap: 0,
      lapStart: 0,
      lapTimes: [],
      bestLap: null,
      finished: false,
      finishTime: null,
      place: 0,
      drift: 0,
      bump: 0,
      boostActive: false,
      boostTier: 0,
      boostPunch: 0,
      color
    };
  }

  function speedOf(car) {
    return Math.hypot(car.vx, car.vy);
  }

  function forwardSpeed(car) {
    return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
  }

  /**
   * Advance one car by dt seconds.
   * input: { up, down, left, right, handbrake, nitro }
   * returns { turn, boosting } for effects
   */
  function stepCar(car, input, track, dt) {
    // keep the frame the velocity was measured in: the car turns, but its
    // momentum does not. That gap is what makes the car slide.
    const a0 = car.angle;
    const cos = Math.cos(a0);
    const sin = Math.sin(a0);
    let vLong = car.vx * cos + car.vy * sin;
    let vLat = -car.vx * sin + car.vy * cos;

    // ----- steering input smoothing
    // note: front tyres are drawn at +X (the nose), so pressing LEFT
    // produces a NEGATIVE steer value = counter-clockwise rotation.
    // Canvas has y pointing DOWN, so on-screen LEFT = negative angle delta.
    const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    // A handbrake flick should start a slide, not a spin: less lock, more slip.
    const targetSteer = input.handbrake ? steerInput * 0.9 : steerInput;
    car.steer += (targetSteer - car.steer) * Math.min(1, dt * 14);

    const spd = Math.abs(vLong);

    // ----- nitro: 3-tier burst, tier locked when the boost starts so
    // draining the bottle never makes the car stutter
    let boosting = false;
    const tiers = C.BOOST_TIERS;
    if (input.nitro && car.nitro > 0.03 && vLong > 40) {
      if (!car.boostActive) {
        car.boostTier = car.nitro >= 0.92 ? 3 : car.nitro >= 0.55 ? 2 : 1;
        car.boostActive = true;
        car.boostPunch = 1;
      }
      car.nitro = Math.max(0, car.nitro - dt * tiers[car.boostTier - 1].drain);
      boosting = true;
    } else {
      car.boostActive = false;
      car.boostTier = 0;
      car.nitro = Math.min(1, car.nitro + dt * 0.04);
    }
    const boostCfg = boosting ? tiers[car.boostTier - 1] : null;
    if (car.boostPunch > 0) car.boostPunch = Math.max(0, car.boostPunch - dt * 2.6);

    // ----- steering: more rotation low speed, stabilised at top speed
    const steerFactor = Math.min(1, spd / 150) *
      (1 - Math.min(0.5, spd / (CAR.maxSpeed * 2.4)));
    const dir = vLong < -8 ? -1 : 1;
    const turn = car.steer * CAR.steerBase * steerFactor * dir *
      (input.handbrake ? 0.78 : 1) * (boosting ? 0.92 : 1);
    car.angle += turn * dt;

    const maxSpeed = CAR.maxSpeed * (boostCfg ? boostCfg.top : 1);

    // ----- throttle / brake / reverse
    if (input.up) {
      const power = CAR.enginePower * (boostCfg ? boostCfg.thrust : 1);
      if (vLong < maxSpeed) vLong += power * dt;
    }
    if (input.down) {
      if (vLong > 40) vLong -= CAR.brakePower * dt;
      else vLong -= CAR.reversePower * dt;
    }
    if (vLong > maxSpeed) vLong = Math.max(maxSpeed, vLong - 520 * dt);
    if (vLong < -CAR.maxSpeed * 0.4) vLong = -CAR.maxSpeed * 0.4;

    // ----- drag
    vLong -= 0.00052 * vLong * Math.abs(vLong) * dt;
    if (!input.up && !input.down) {
      const roll = CAR.rollingFriction * dt * (input.handbrake ? 3.2 : 1);
      if (Math.abs(vLong) <= roll) vLong = 0;
      else vLong -= Math.sign(vLong) * roll;
    }
    // hard cornering scrubs a little speed
    vLong *= 1 - Math.min(0.5, Math.abs(turn) * 0.11 * dt);

    // ----- lateral grip (drifting when handbraking)
    const baseGrip = input.handbrake ? 1.3 : 9.0;
    const speedGrip = spd > 560 ? 0.82 : 1;
    vLat *= Math.exp(-baseGrip * speedGrip * dt);

    car.drift += ((Math.abs(vLat) * 0.02) - car.drift) * Math.min(1, dt * 6);

    // ----- Asphalt rule: sliding sideways refills the nitro bottle.
    // A big, committed drift fills it far faster than cruising.
    const slide = Math.abs(vLat);
    if (spd > 150 && slide > 26) {
      const slip = Math.min(1, slide / Math.max(1, spd));
      car.nitro = Math.min(1, car.nitro + slip * dt * (input.nitro ? 0.35 : 0.95));
    }

    // ----- back to world space & integrate
    car.vx = vLong * Math.cos(a0) - vLat * Math.sin(a0);
    car.vy = vLong * Math.sin(a0) + vLat * Math.cos(a0);
    car.x += car.vx * dt;
    car.y += car.vy * dt;

    // ----- walls
    const proj = track.project(car.x, car.y);
    const limit = track.halfWidth - 12;
    if (proj.dist > limit) {
      const dx = car.x - proj.px;
      const dy = car.y - proj.py;
      const d = proj.dist || 1;
      const nx = dx / d, ny = dy / d;
      const over = proj.dist - limit;
      car.x -= nx * over;
      car.y -= ny * over;
      const vn = car.vx * nx + car.vy * ny;
      if (vn > 0) {
        car.vx -= (1 + C.WALL_RESTITUTION) * vn * nx;
        car.vy -= (1 + C.WALL_RESTITUTION) * vn * ny;
        car.vx *= 0.88;
        car.vy *= 0.88;
        if (vn > 90) car.bump = Math.min(1, vn / 500);
      }
    }

    if (car.bump > 0) car.bump = Math.max(0, car.bump - dt * 3);

    // ----- progress & laps
    const ds = track.wrapDelta(proj.s - car.lastS);
    car.raceDist += ds;
    car.lastS = proj.s;

    return { turn, boosting, tier: boosting ? car.boostTier : 0, proj };
  }

  /** lap bookkeeping; returns true when a new lap was completed */
  function updateLaps(car, track, raceTime, laps) {
    const done = Math.max(0, Math.floor(car.raceDist / track.total));
    if (done > car.lap) {
      car.lap = done;
      const lapTime = raceTime - car.lapStart;
      car.lapStart = raceTime;
      if (lapTime > 1) {
        car.lapTimes.push(lapTime);
        if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
      }
      if (car.lap >= laps) {
        car.finished = true;
        car.finishTime = raceTime;
        return true;
      }
      return 'lap';
    }
    return false;
  }

  return { newCar, stepCar, updateLaps, speedOf, forwardSpeed };
});
