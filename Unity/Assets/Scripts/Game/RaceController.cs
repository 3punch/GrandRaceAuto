// =========================================================
// Grand Race Auto — RaceController
// Orchestrates a single race: track setup, the authoritative
// simulation (host) or local prediction + interpolation (client),
// countdown, laps, collisions, snapshots and all rendering.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using GrandRaceAuto.Core;
using GrandRaceAuto.Render;
using GrandRaceAuto.Input;
using GrandRaceAuto.Net;
using GrandRaceAuto.Audio;
using GrandRaceAuto.UI;

namespace GrandRaceAuto.Game
{
    public struct PlayerInfo
    {
        public ulong netId;
        public string name;
        public string color;
        public int carId;
        public bool isLocal;
    }

    public sealed class RaceController : MonoBehaviour
    {
        public TrackBackground background;
        public CameraController cameraCtrl;
        public ParticleManager particles;
        public RaceAudio audio;
        public InputManager input;
        public RoomNetwork roomNet;
        public GRNetManager net;
        public HudManager hud;
        public GameManager game;

        public Track track;
        public int laps = 3;
        public bool isHost;
        public bool active;

        private readonly List<CarController> _cars = new List<CarController>();
        private readonly Dictionary<ulong, CarController> _byId = new Dictionary<ulong, CarController>();
        private CarController _local;
        private float _acc;
        private float _raceTime;
        private float _countdown;
        private RaceState _state = RaceState.Lobby;
        private int _finishCount;
        private readonly List<ulong> _finishOrder = new List<ulong>();
        private bool _countdownShown = -1;
        private float _lastBoostTier;

        public IReadOnlyList<CarController> Cars { get { return _cars; } }
        public CarController LocalCar { get { return _local; } }
        public RaceState State { get { return _state; } }
        public float RaceTime { get { return _raceTime; } }

        // ---- setup ----
        public void StartRace(Track t, int totalLaps, List<PlayerInfo> players, bool host)
        {
            isHost = host;
            track = t;
            laps = totalLaps;
            _state = RaceState.Countdown;
            _countdown = 3.2f;
            _countdownShown = -1;
            _raceTime = 0f;
            _finishCount = 0;
            _finishOrder.Clear();
            _acc = 0f;
            active = true;

            background.Load(track);
            particles.Reset();
            background.gameObject.SetActive(true);

            foreach (var go in _cars) Destroy(go.gameObject);
            _cars.Clear();
            _byId.Clear();

            // starting grid: two columns behind the line
            float total = track.total;
            for (int i = 0; i < players.Count; i++)
            {
                var pi = players[i];
                int row = i / 2, col = i % 2;
                float s = track.WrapS(total - 90 - row * 78);
                float lateral = col == 0 ? -34f : 34f;

                var go = new GameObject("car_" + pi.netId);
                go.transform.parent = transform;
                var cc = go.AddComponent<CarController>();
                cc.modelId = pi.carId;
                cc.color = pi.color;
                cc.name = pi.name;
                cc.netId = pi.netId;
                cc.isLocalPlayer = pi.isLocal;
                cc.isRemote = false;
                cc.Setup(track, s, lateral, track.def);
                // distance is 0 at the line
                cc.car.raceDist = -((total - s) % total);
                _cars.Add(cc);
                _byId[pi.netId] = cc;
                if (pi.isLocal) _local = cc;
            }

            cameraCtrl.Follow(_local != null ? _local.car : null);
            hud.OnRaceStart(track, laps, players.Count, isHost);
        }

        public void Stop()
        {
            active = false;
            cameraCtrl.Stop();
            background.Clear();
            particles.Reset();
            audio.MuteEngine();
        }

        // ---- simulation ----
        void Update()
        {
            if (!active) return;
            if (isHost) HostSim();
            else ClientSim();
            Render();
        }

        private void HostSim()
        {
            // fixed-step authoritative simulation at TICK_RATE
            float dt = Time.deltaTime;
            if (dt > 0.25f) dt = 0.25f;
            _acc += dt;
            int guard = 0;
            while (_acc >= GameConfig.STEP && guard < 6)
            {
                StepSim(GameConfig.STEP);
                _acc -= GameConfig.STEP;
                guard++;
            }
        }

        private void ClientSim()
        {
            if (_state != RaceState.Racing)
            {
                // during countdown, follow the server countdown value
                float cd = roomNet != null ? roomNet.snapshot.Value.countdown : _countdown;
                _countdown = cd;
                UpdateCountdownDisplay();
                return;
            }
            // local prediction of our own car
            if (_local != null && track != null)
            {
                float dt = Time.deltaTime;
                int steps = Mathf.Min(4, Mathf.Max(1, Mathf.RoundToInt(dt / GameConfig.STEP)));
                float sdt = dt / steps;
                for (int i = 0; i < steps; i++)
                    _local.Step(input.Current, track, sdt);
                // reconcile with server snapshot
                ReconcileLocal();
                // skill chain + audio for local car
                UpdateLocalEffects(dt);
            }
        }

        private void StepSim(float dt)
        {
            if (_state == RaceState.Countdown)
            {
                _countdown -= dt;
                if (_countdown <= 0) { _state = RaceState.Racing; _raceTime = 0f; audio.CountdownBeep(true); }
                UpdateCountdownDisplay();
                return;
            }
            if (_state != RaceState.Racing) return;

            _raceTime += dt;
            var players = net.GetPlayers();
            var inputsById = new Dictionary<ulong, CarInput>();
            foreach (var kv in players) inputsById[kv.Key] = PlayerNetwork.ToCarInput(kv.Value.inputMask.Value);

            for (int i = 0; i < _cars.Count; i++)
            {
                CarController cc = _cars[i];
                if (cc.car.finished) continue;
                CarInput ci;
                if (cc.isLocalPlayer) ci = input.Current;   // host's own input
                else inputsById.TryGetValue(cc.netId, out ci);
                if (ci.up == false && ci.down == false && ci.left == false && ci.right == false &&
                    ci.handbrake == false && ci.nitro == false)
                    ci = new CarInput();
                cc.Step(ci, track, dt);
                object r = CarPhysics.UpdateLaps(cc.car, track, _raceTime, laps);
                if (r is string && (string)r == "lap")
                {
                    hud.OnLap(cc);
                }
                else if (r is bool && (bool)r)
                {
                    _finishOrder.Add(cc.netId);
                    _finishCount++;
                    hud.OnFinish(cc, _finishCount);
                }
            }
            ResolveCollisions();
            ComputeStandings();
            BuildSnapshot();
        }

        private void ReconcileLocal()
        {
            if (_local == null || roomNet == null) return;
            var snap = roomNet.snapshot.Value;
            CarSnapshot mine = FindCar(snap, _local.netId);
            if (mine.id == -1) return;
            float dist = Mathf.Sqrt((_local.car.x - mine.x) * (_local.car.x - mine.x) +
                                    (_local.car.y - mine.y) * (_local.car.y - mine.y));
            if (dist > 170f)
            {
                _local.car.x = mine.x; _local.car.y = mine.y; _local.car.angle = mine.angle;
                _local.car.vx = mine.vx; _local.car.vy = mine.vy;
            }
            else
            {
                _local.car.x += (mine.x - _local.car.x) * 0.12f;
                _local.car.y += (mine.y - _local.car.y) * 0.12f;
                float d = AngleDelta(mine.angle, _local.car.angle);
                _local.car.angle += d * 0.12f;
                _local.car.vx = mine.vx; _local.car.vy = mine.vy;
            }
            _local.car.nitro = mine.nitro;
            _local.car.place = mine.place;
            _local.car.finished = mine.finished == 1;
        }

        private void ClientInterpolate()
        {
            if (roomNet == null) return;
            var snap = roomNet.snapshot.Value;
            if (snap.state == (int)RaceState.Countdown) { _countdown = snap.countdown; UpdateCountdownDisplay(); }
            if (snap.state == (int)RaceState.Racing && _state == RaceState.Countdown)
            {
                _state = RaceState.Racing; _raceTime = 0f; audio.CountdownBeep(true);
            }
            if (snap.state == (int)RaceState.Finished && _state != RaceState.Finished)
            {
                FinishRace(snap);
            }

            for (int i = 0; i < snap.carCount; i++)
            {
                CarSnapshot cs = snap.cars[i];
                if (cs.id == (int)_local.netId) continue;
                CarController cc;
                if (!_byId.TryGetValue((ulong)cs.id, out cc))
                {
                    var go = new GameObject("car_" + cs.id);
                    go.transform.parent = transform;
                    cc = go.AddComponent<CarController>();
                    cc.modelId = cs.carId; cc.color = cs.color; cc.name = cs.name;
                    cc.netId = (ulong)cs.id; cc.isLocalPlayer = false; cc.isRemote = true;
                    cc.Setup(track, 0, 0, track.def);
                    _cars.Add(cc); _byId[(ulong)cs.id] = cc;
                }
                cc.car.x = cs.x; cc.car.y = cs.y; cc.car.angle = cs.angle;
                cc.car.vx = cs.vx; cc.car.vy = cs.vy;
                cc.car.nitro = cs.nitro; cc.car.boostTier = cs.boostTier;
                cc.car.place = cs.place; cc.car.finished = cs.finished == 1;
                cc.car.drift = cs.drift;
            }
        }

        // ---- rendering ----
        private void Render()
        {
            bool night = track != null && track.def.theme != null && track.def.theme.night;
            if (_state == RaceState.Racing && !isHost) ClientInterpolate();

            for (int i = 0; i < _cars.Count; i++)
            {
                CarController cc = _cars[i];
                cc.UpdateVisual(track, night);
            }

            if (_local != null)
            {
                cameraCtrl.Follow(_local.car);
                // particles + audio for local car
                if (_state == RaceState.Racing)
                {
                    float sp = _local.car.Speed;
                    float vLat = Mathf.Abs(-_local.car.vx * Mathf.Sin(_local.car.angle) + _local.car.vy * Mathf.Cos(_local.car.angle));
                    bool boosting = input.Current.nitro && _local.car.nitro > 0.03f && sp > 60f;
                    TrackProjection pr = track.Project(_local.car.x, _local.car.y);
                    bool offroad = pr.dist > track.halfWidth - 6f;
                    particles.Spawn(_local.car, Time.deltaTime, boosting, _local.car.drift, _local.car.color, offroad, _local.car.boostTier, vLat);
                    audio.SetEngine(Mathf.Min(1f, sp / 780f), input.Current.up ? 1f : 0f, boosting);
                    audio.SetSkid(Mathf.Min(1f, _local.car.drift * 0.45f));
                }
            }
            else audio.SetSkid(0f);

            hud.UpdateHud(this);
        }

        private void UpdateLocalEffects(float dt)
        {
            if (_local == null || _local.skill == null) return;
            float sp = _local.car.Speed;
            float vLat = Mathf.Abs(-_local.car.vx * Mathf.Sin(_local.car.angle) + _local.car.vy * Mathf.Cos(_local.car.angle));
            _local.skill.Update(_local.car, sp, vLat, dt);
            if (_local.car.boostTier > 0 && _lastBoostTier != _local.car.boostTier) audio.NitroBlast();
            _lastBoostTier = _local.car.boostTier;
        }

        private void UpdateCountdownDisplay()
        {
            if (_countdownShown == -1) { }
            int num = Mathf.CeilToInt(_countdown - 0.2f);
            if (num != _countdownShown && num >= 0)
            {
                _countdownShown = num;
                string label = num <= 0 ? "GO" : num.ToString();
                hud.SetCountdown(label);
                if (num > 0) audio.CountdownBeep(false);
            }
            if (_countdown <= 0.05f && _countdownShown != 0)
            {
                _countdownShown = 0;
                hud.SetCountdown("GO");
            }
        }

        // ---- collisions (port of resolveCarCollisions) ----
        private void ResolveCollisions()
        {
            const float R = 21f;
            for (int i = 0; i < _cars.Count; i++)
            {
                for (int j = i + 1; j < _cars.Count; j++)
                {
                    CarState a = _cars[i].car, b = _cars[j].car;
                    float dx = b.x - a.x, dy = b.y - a.y;
                    float d = Mathf.Sqrt(dx * dx + dy * dy);
                    if (d < 0.0001f) { dx = 1f; dy = 0f; d = 1f; }
                    float min = R * 2f;
                    if (d < min)
                    {
                        float nx = dx / d, ny = dy / d;
                        float overlap = (min - d) * 0.5f;
                        a.x -= nx * overlap; a.y -= ny * overlap;
                        b.x += nx * overlap; b.y += ny * overlap;
                        float av = a.vx * nx + a.vy * ny;
                        float bv = b.vx * nx + b.vy * ny;
                        if (av - bv > 0)
                        {
                            float imp = (av - bv) * 0.75f;
                            a.vx -= imp * nx; a.vy -= imp * ny;
                            b.vx += imp * nx; b.vy += imp * ny;
                            if (Mathf.Abs(imp) > 110f) audio.NoiseHit(0.22f, 0.18f);
                        }
                    }
                }
            }
        }

        // ---- standings ----
        private List<CarController> _standings = new List<CarController>();
        public IReadOnlyList<CarController> Standings { get { return _standings; } }

        private void ComputeStandings()
        {
            _standings.Clear();
            _standings.AddRange(_cars);
            _standings.Sort((a, b) =>
            {
                bool af = a.car.finished && a.car.finishTime != null;
                bool bf = b.car.finished && b.car.finishTime != null;
                if (af != bf) return af ? -1 : 1;
                if (af) return a.car.finishTime.Value - b.car.finishTime.Value;
                if (a.car.finished != b.car.finished) return a.car.finished ? 1 : -1;
                return b.car.raceDist.CompareTo(a.car.raceDist);
            });
            for (int i = 0; i < _standings.Count; i++) _standings[i].car.place = i + 1;
        }

        // ---- snapshot ----
        private void BuildSnapshot()
        {
            if (roomNet == null) return;
            ComputeStandings();
            var cars = new CarSnapshot[_cars.Count];
            for (int i = 0; i < _cars.Count; i++)
            {
                CarController cc = _cars[i];
                CarState c = cc.car;
                cars[i] = new CarSnapshot
                {
                    id = (int)cc.netId,
                    name = cc.name,
                    carId = cc.modelId,
                    color = cc.color,
                    x = Mathf.Round(c.x * 10) / 10f,
                    y = Mathf.Round(c.y * 10) / 10f,
                    angle = Mathf.Round(c.angle * 1000) / 1000f,
                    vx = Mathf.Round(c.vx), vy = Mathf.Round(c.vy),
                    nitro = Mathf.Round(c.nitro * 100) / 100f,
                    boostTier = c.boostActive ? c.boostTier : 0,
                    lap = Mathf.Min(laps, c.lap + 1),
                    place = c.place,
                    finished = c.finished ? 1 : 0,
                    lastLap = c.lapTimes.Count > 0 ? Mathf.Round(c.lapTimes[c.lapTimes.Count - 1] * 100) / 100f : null,
                    drift = Mathf.Round(c.drift * 10) / 10f,
                };
            }
            roomNet.snapshot.Value = new RaceSnapshot
            {
                raceTime = Mathf.Round(_raceTime * 1000) / 1000f,
                state = (int)_state,
                countdown = Mathf.Max(0, Mathf.Round(_countdown * 100) / 100f),
                carCount = _cars.Count,
                cars = cars,
            };
        }

        private static CarSnapshot FindCar(RaceSnapshot snap, ulong id)
        {
            for (int i = 0; i < snap.carCount; i++)
                if (snap.cars[i].id == (int)id) return snap.cars[i];
            return new CarSnapshot { id = -1 };
        }

        private void FinishRace(RaceSnapshot snap)
        {
            _state = RaceState.Finished;
            audio.MuteEngine();
            hud.ShowResults(this, snap);
            game.OnRaceFinished(this);
        }

        public void EndRaceLocally()
        {
            if (_state == RaceState.Finished) return;
            _state = RaceState.Finished;
            audio.MuteEngine();
            hud.ShowResults(this, roomNet != null ? roomNet.snapshot.Value : default(RaceSnapshot));
            game.OnRaceFinished(this);
        }

        private static float AngleDelta(float a, float b)
        {
            float d = (a - b + Mathf.PI) % (Mathf.PI * 2);
            if (d < 0) d += Mathf.PI * 2;
            return d - Mathf.PI;
        }
    }
}
