// =========================================================
// Grand Race Auto — shared constants
// Port of shared/constants.js (used by server + client).
// World units here are the same "pixels" the original game
// uses, so 1 unit == 1 original pixel.
// =========================================================
using System.Collections.Generic;

namespace GrandRaceAuto.Core
{
    public static class GameConfig
    {
        public const int TICK_RATE = 30;
        public const int SNAPSHOT_RATE = 20;
        public const float STEP = 1f / TICK_RATE;

        public static class Car
        {
            public const float Length = 46f;
            public const float HalfLength = 23f;
            public const float HalfWidth = 12f;
            public const float Mass = 1f;
            public const float EnginePower = 760f;
            public const float ReversePower = 330f;
            public const float MaxSpeed = 760f;
            public const float BrakePower = 900f;
            public const float RollingFriction = 2.4f;
            public const float AirFriction = 0.0016f;
            public const float SteerBase = 2.75f;
            public const float SteerSpeedRef = 330f;
            public const float GripFront = 118f;
            public const float GripRear = 96f;
            public const float BoostTopSpeed = 1.28f;
            public const float BoostThrust = 1.8f;
        }

        /// <summary>Asphalt-style 3-tier nitro: blue -> purple -> orange.</summary>
        public static readonly BoostTier[] BoostTiers = new[]
        {
            new BoostTier(1.17f, 1.50f, 0.20f),
            new BoostTier(1.30f, 1.95f, 0.30f),
            new BoostTier(1.45f, 2.40f, 0.44f),
        };

        public const float TrackHalfWidth = 86f;
        public const float WallRestitution = 0.32f;
        public const int LapsDefault = 3;
        public const int MaxPlayers = 8;
        public const int NameMax = 14;

        public static readonly string[] Palette = new[]
        {
            "#ff3b3b", "#29a3ff", "#ffd23b", "#3bff8b", "#ff7b29",
            "#c05bff", "#ff4fd8", "#25e3d6", "#b6ff3b", "#ffffff",
        };
    }

    public sealed class BoostTier
    {
        public readonly float top;        // max-speed multiplier
        public readonly float thrust;     // engine-power multiplier
        public readonly float drain;      // nitro drain per second

        public BoostTier(float top, float thrust, float drain)
        {
            this.top = top;
            this.thrust = thrust;
            this.drain = drain;
        }
    }
}
