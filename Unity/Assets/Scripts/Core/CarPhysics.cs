// =========================================================
// Grand Race Auto — car physics
// Port of shared/physics.js. Deterministic arcade top-down model,
// shared between the (host-)authoritative simulation and the local
// client predictor.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Core
{
    public sealed class CarState
    {
        public float x, y;
        public float angle;
        public float vx, vy;
        public float steer;
        public float nitro = 1f;
        public float lastS;
        public float raceDist;
        public int lap;
        public float lapStart;
        public List<float> lapTimes = new List<float>();
        public float? bestLap;
        public bool finished;
        public float? finishTime;
        public int place;
        public float drift;
        public float bump;
        public bool boostActive;
        public int boostTier;
        public float boostPunch;
        public string color;
        public int carId;

        public static CarState NewCar(Track track, float s, float lateral, string color)
        {
            TrackPoint p = track.PointAt(s);
            return new CarState
            {
                x = p.x + p.nx * lateral,
                y = p.y + p.ny * lateral,
                angle = Mathf.Atan2(p.ty, p.tx),
                vx = 0, vy = 0,
                steer = 0,
                nitro = 1f,
                lastS = s,
                raceDist = 0,
                lap = 0,
                lapStart = 0,
                color = color,
            };
        }

        public float Speed { get { return Mathf.Sqrt(vx * vx + vy * vy); } }
        public float ForwardSpeed { get { return vx * Mathf.Cos(angle) + vy * Mathf.Sin(angle); } }
    }

    public struct CarInput
    {
        public bool up, down, left, right, handbrake, nitro;
    }

    public static class CarPhysics
    {
        public static float SpeedOf(CarState c) { return c.Speed; }
        public static float ForwardSpeed(CarState c) { return c.ForwardSpeed; }

        /// <summary>Advance one car by dt seconds. Returns turn/boost info for effects.</summary>
        public static CarStepResult StepCar(CarState car, CarInput input, Track track, float dt)
        {
            float cos = Mathf.Cos(car.angle);
            float sin = Mathf.Sin(car.angle);
            float vLong = car.vx * cos + car.vy * sin;
            float vLat = -car.vx * sin + car.vy * cos;

            // steering input smoothing
            float steerInput = (input.right ? 1f : 0f) - (input.left ? 1f : 0f);
            float targetSteer = input.handbrake ? steerInput * 1.3f : steerInput;
            car.steer += (targetSteer - car.steer) * Mathf.Min(1f, dt * 14f);

            float spd = Mathf.Abs(vLong);

            // nitro: 3-tier burst, tier locked when boost starts
            bool boosting = false;
            var tiers = GameConfig.BoostTiers;
            if (input.nitro && car.nitro > 0.03f && vLong > 40f)
            {
                if (!car.boostActive)
                {
                    car.boostTier = car.nitro >= 0.92f ? 3 : car.nitro >= 0.55f ? 2 : 1;
                    car.boostActive = true;
                    car.boostPunch = 1f;
                }
                car.nitro = Mathf.Max(0, car.nitro - dt * tiers[car.boostTier - 1].drain);
                boosting = true;
            }
            else
            {
                car.boostActive = false;
                car.boostTier = 0;
                car.nitro = Mathf.Min(1f, car.nitro + dt * 0.04f);
            }
            BoostTier boostCfg = boosting ? tiers[car.boostTier - 1] : null;
            if (car.boostPunch > 0) car.boostPunch = Mathf.Max(0, car.boostPunch - dt * 2.6f);

            // steering: more rotation low speed, stabilised at top speed
            float steerFactor = Mathf.Min(1f, spd / 150f) * (1f - Mathf.Min(0.5f, spd / (GameConfig.Car.MaxSpeed * 2.4f)));
            float dir = vLong < -8f ? -1f : 1f;
            float turn = car.steer * GameConfig.Car.SteerBase * steerFactor * dir *
                         (input.handbrake ? 1.45f : 1f) * (boosting ? 0.92f : 1f);
            car.angle += turn * dt;

            float maxSpeed = GameConfig.Car.MaxSpeed * (boostCfg != null ? boostCfg.top : 1f);

            // throttle / brake / reverse
            if (input.up)
            {
                float power = GameConfig.Car.EnginePower * (boostCfg != null ? boostCfg.thrust : 1f);
                if (vLong < maxSpeed) vLong += power * dt;
            }
            if (input.down)
            {
                if (vLong > 40f) vLong -= GameConfig.Car.BrakePower * dt;
                else vLong -= GameConfig.Car.ReversePower * dt;
            }
            if (vLong > maxSpeed) vLong = Mathf.Max(maxSpeed, vLong - 520f * dt);
            if (vLong < -GameConfig.Car.MaxSpeed * 0.4f) vLong = -GameConfig.Car.MaxSpeed * 0.4f;

            // drag
            vLong -= 0.00052f * vLong * Mathf.Abs(vLong) * dt;
            if (!input.up && !input.down)
            {
                float roll = GameConfig.Car.RollingFriction * dt * (input.handbrake ? 3.2f : 1f);
                if (Mathf.Abs(vLong) <= roll) vLong = 0;
                else vLong -= Mathf.Sign(vLong) * roll;
            }
            vLong *= 1f - Mathf.Min(0.5f, Mathf.Abs(turn) * 0.11f * dt);

            // lateral grip (drifting when handbraking)
            float baseGrip = input.handbrake ? 1.7f : 7.2f;
            float speedGrip = spd > 560f ? 0.82f : 1f;
            vLat *= Mathf.Exp(-baseGrip * speedGrip * dt);

            car.drift += ((Mathf.Abs(vLat) * 0.02f) - car.drift) * Mathf.Min(1f, dt * 6f);

            // Asphalt rule: sliding sideways refills the nitro bottle
            float slide = Mathf.Abs(vLat);
            if (spd > 150f && slide > 26f)
            {
                float slip = Mathf.Min(1f, slide / Mathf.Max(1f, spd));
                car.nitro = Mathf.Min(1f, car.nitro + slip * dt * (input.nitro ? 0.35f : 0.95f));
            }

            // back to world space & integrate
            car.vx = vLong * Mathf.Cos(car.angle) - vLat * Mathf.Sin(car.angle);
            car.vy = vLong * Mathf.Sin(car.angle) + vLat * Mathf.Cos(car.angle);
            car.x += car.vx * dt;
            car.y += car.vy * dt;

            // walls
            TrackProjection proj = track.Project(car.x, car.y);
            float limit = track.halfWidth - 12f;
            if (proj.dist > limit)
            {
                float dx = car.x - proj.px;
                float dy = car.y - proj.py;
                float d = proj.dist != 0 ? proj.dist : 1f;
                float nx = dx / d, ny = dy / d;
                float over = proj.dist - limit;
                car.x -= nx * over;
                car.y -= ny * over;
                float vn = car.vx * nx + car.vy * ny;
                if (vn > 0)
                {
                    car.vx -= (1f + GameConfig.WallRestitution) * vn * nx;
                    car.vy -= (1f + GameConfig.WallRestitution) * vn * ny;
                    car.vx *= 0.88f;
                    car.vy *= 0.88f;
                    if (vn > 90f) car.bump = Mathf.Min(1f, vn / 500f);
                }
            }
            if (car.bump > 0) car.bump = Mathf.Max(0, car.bump - dt * 3f);

            // progress & laps
            float ds = track.WrapDelta(proj.s - car.lastS);
            car.raceDist += ds;
            car.lastS = proj.s;

            return new CarStepResult { turn = turn, boosting = boosting, tier = boosting ? car.boostTier : 0, proj = proj };
        }

        /// <summary>Lap bookkeeping; returns "lap" when a lap completed, true on finish, false otherwise.</summary>
        public static object UpdateLaps(CarState car, Track track, float raceTime, int laps)
        {
            int done = Mathf.Max(0, Mathf.FloorToInt(car.raceDist / track.total));
            if (done > car.lap)
            {
                car.lap = done;
                float lapTime = raceTime - car.lapStart;
                car.lapStart = raceTime;
                if (lapTime > 1f)
                {
                    car.lapTimes.Add(lapTime);
                    if (car.bestLap == null || lapTime < car.bestLap) car.bestLap = lapTime;
                }
                if (car.lap >= laps)
                {
                    car.finished = true;
                    car.finishTime = raceTime;
                    return true;
                }
                return "lap";
            }
            return false;
        }
    }

    public sealed class CarStepResult
    {
        public float turn;
        public bool boosting;
        public int tier;
        public TrackProjection proj;
    }
}
