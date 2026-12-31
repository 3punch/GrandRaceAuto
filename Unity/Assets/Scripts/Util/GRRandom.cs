// =========================================================
// Grand Race Auto — seeded RNG (mulberry32)
// Port of public/js/rng.js, so baked art is deterministic.
// =========================================================
namespace GrandRaceAuto.Util
{
    public sealed class GRRandom
    {
        private uint state;
        public GRRandom(uint seed) { state = seed; }

        public static GRRandom Make(uint seed) { return new GRRandom(seed); }

        public float Next()
        {
            state |= 0;
            state = state + 0x6D2B79F5;
            uint t = state;
            t = Math.imul(t ^ (t >> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >> 7), t | 61);
            return ((t ^ (t >> 14)) & 0x7fffffff) / (float)0x7fffffff;
        }

        public float Range(float a, float b) { return a + Next() * (b - a); }
        public int Int(int max) { return (int)(Next() * max); }
        public bool Chance(float p) { return Next() < p; }
    }
}
