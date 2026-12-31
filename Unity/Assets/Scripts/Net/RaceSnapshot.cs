// =========================================================
// Grand Race Auto — network snapshot types
// Compact serializable snapshot of the authoritative race state,
// mirroring server/game.js snapshot().
// =========================================================
using System;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Net
{
    [Serializable]
    public struct CarSnapshot
    {
        public int id;          // socket/network id (-1 for local placeholder)
        public string name;
        public int carId;
        public string color;
        public float x, y, angle;
        public float vx, vy;
        public float nitro;
        public int boostTier;
        public int lap;
        public int place;
        public int finished;
        public float? lastLap;
        public float drift;
    }

    [Serializable]
    public struct RaceSnapshot
    {
        public float raceTime;
        public int state;          // 0 lobby, 1 countdown, 2 racing, 3 finished
        public float countdown;
        public int carCount;
        public CarSnapshot[] cars;
    }

    public enum RaceState { Lobby = 0, Countdown = 1, Racing = 2, Finished = 3 }
}
