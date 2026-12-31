// =========================================================
// Grand Race Auto — car model catalogue
// Port of public/js/sprites.js MODELS. 16 cars: 8 international
// (0-7) and 8 Iranian (8-15). The geometry here drives both the
// physics (size) and the procedural sprite renderer.
// =========================================================
using System;

namespace GrandRaceAuto.Core
{
    public sealed class CarModel
    {
        public int id;
        public string name;
        public string cls;            // "intl" | "ir"
        public float L;               // length factor (body length = 48 * L)
        public float W;               // width factor  (body width  = 23 * W)
        public float rear;            // rear half-width factor
        public float front;           // front half-width factor
        public float[] cabin = new float[2];   // [windscreen base, cabin length] as fractions of half-length
        public float wheelX;          // wheel longitudinal position (fraction of half-length)
        public float wheelW;          // wheel width factor
        public string lamps = "round";   // round | wrap | slim
        public float spoiler = 0f;
        public float wing = 0f;
        public bool stripe;
        public bool chrome;
        public bool flag;            // Iranian flag on roof
        public bool roofLight;
        public bool bed;             // pickup bed

        // Stable race number per model.
        public int RaceNumber { get { return (id * 7 + 3) % 99 + 1; } }

        public bool IsIranian { get { return cls == "ir"; } }
    }

    public static class CarModels
    {
        public static readonly CarModel[] All = new[]
        {
            /* ---------------- international ---------------- */
            mk(0,  "GT",      "intl", 1.02f, 0.98f, 0.96f, 0.70f, new float[]{-0.02f,0.46f}, 0.56f, 1.00f, "slim",   0.85f, false, true,  false, false, false, false),
            mk(1,  "F1",      "intl", 1.12f, 0.80f, 1.00f, 0.42f, new float[]{ 0.00f,0.34f}, 0.58f, 1.20f, "round",  0f,    true, false, false, false, false, false),
            mk(2,  "Rally",   "intl", 0.98f, 1.08f, 0.94f, 0.80f, new float[]{ 0.00f,0.48f}, 0.58f, 1.10f, "round",  0.55f, false, false, false, false, false, true),
            mk(3,  "Muscle",  "intl", 1.06f, 1.06f, 0.98f, 0.84f, new float[]{-0.08f,0.44f}, 0.57f, 1.06f, "round",  0.70f, false, true,  false, false, false, false),
            mk(4,  "Hyper",   "intl", 1.08f, 0.98f, 1.00f, 0.52f, new float[]{ 0.04f,0.40f}, 0.58f, 1.12f, "slim",   0f,    true, false, false, false, false, false),
            mk(5,  "Truck",   "intl", 1.02f, 1.14f, 0.92f, 0.92f, new float[]{ 0.08f,0.42f}, 0.58f, 1.12f, "wrap",   0f,    false,false, false, false, false, false),
            mk(6,  "Classic", "intl", 0.98f, 1.00f, 0.92f, 0.78f, new float[]{-0.06f,0.46f}, 0.56f, 1.00f, "round",  0f,    false,false, true,  false, false, false),
            mk(7,  "Neon",    "intl", 1.04f, 0.98f, 0.98f, 0.60f, new float[]{ 0.02f,0.44f}, 0.57f, 1.08f, "slim",   0.90f, false, true,  false, false, false, false),

            /* ---------------- Iranian ---------------- */
            mk(8,  "پیکان",     "ir", 1.00f, 0.94f, 0.90f, 0.84f, new float[]{-0.10f,0.46f}, 0.55f, 0.96f, "round",  0f,    false,false, true,  true,  false, false),
            mk(9,  "پراید",     "ir", 0.84f, 0.90f, 0.92f, 0.86f, new float[]{-0.02f,0.56f}, 0.62f, 0.94f, "round",  0f,    false,false, false, true,  false, false),
            mk(10, "سمند",      "ir", 1.00f, 1.02f, 0.94f, 0.84f, new float[]{-0.04f,0.52f}, 0.58f, 1.00f, "wrap",   0f,    false,false, false, true,  false, false),
            mk(11, "پژو ۴۰۵",   "ir", 1.04f, 1.00f, 0.90f, 0.80f, new float[]{-0.08f,0.50f}, 0.57f, 1.00f, "wrap",   0f,    false,false, true,  true,  false, false),
            mk(12, "دنا",        "ir", 1.04f, 1.04f, 0.94f, 0.78f, new float[]{ 0.00f,0.46f}, 0.57f, 1.04f, "slim",   0.55f, false,false, false, true,  false, false),
            mk(13, "تارا",       "ir", 1.06f, 1.04f, 0.96f, 0.76f, new float[]{ 0.02f,0.44f}, 0.57f, 1.04f, "slim",   0.40f, false,false, false, true,  false, false),
            mk(14, "شاهین",     "ir", 0.98f, 1.00f, 0.92f, 0.78f, new float[]{ 0.00f,0.46f}, 0.58f, 1.02f, "slim",   0.45f, false,false, false, true,  false, false),
            mk(15, "زامیاد",     "ir", 1.06f, 1.08f, 0.96f, 0.90f, new float[]{ 0.22f,0.38f}, 0.60f, 1.06f, "round",  0f,    false,false, true,  true,  false, true),
        };

        private static CarModel mk(int id, string name, string cls, float L, float W, float rear, float front,
            float[] cabin, float wheelX, float wheelW, string lamps, float spoiler, bool wing, bool stripe,
            bool chrome, bool flag, bool roofLight, bool bed)
        {
            return new CarModel
            {
                id = id, name = name, cls = cls, L = L, W = W, rear = rear, front = front,
                cabin = cabin, wheelX = wheelX, wheelW = wheelW, lamps = lamps,
                spoiler = spoiler, wing = wing, stripe = stripe, chrome = chrome,
                flag = flag, roofLight = roofLight, bed = bed,
            };
        }

        public static CarModel Get(int id)
        {
            if (id < 0 || id >= All.Length) return All[0];
            return All[id];
        }
    }
}
