// =========================================================
// Grand Race Auto — track definitions
// Port of the TRACKS object in shared/constants.js.
// =========================================================
using System.Collections.Generic;
using UnityEngine;

namespace GrandRaceAuto.Core
{
    public sealed class TrackTheme
    {
        public string bg;
        public string bgLight;
        public string grass;
        public string grassAlt;
        public string road;
        public string roadEdge;
        public string line;
        public string grade;          // sunset | canyon | neon | night
        public bool night;
        public string[] sky = new string[3];
    }

    public sealed class RadialWave
    {
        public float freq;
        public float amp;
        public float phase;
        public RadialWave(float f, float a, float p) { freq = f; amp = a; phase = p; }
    }

    public sealed class RadialDef
    {
        public float cx;
        public float cy;
        public float base;
        public List<RadialWave> waves = new List<RadialWave>();
    }

    public sealed class TrackDef
    {
        public string id;
        public string name;
        public string nameFa;
        public int laps;
        public float halfWidth;
        public float scale;
        public TrackTheme theme;
        public int start;
        public List<Vector2> points;   // for point-based circuits
        public RadialDef radial;        // for polar circuits
    }

    public static class TrackDefs
    {
        public static readonly TrackDef[] All = new[]
        {
            new TrackDef
            {
                id = "sunset", name = "Sunset Circuit", nameFa = "پیست غروب",
                laps = 3, halfWidth = 92f, scale = 1.55f, start = 0,
                theme = new TrackTheme
                {
                    bg = "#080d1a", bgLight = "#1a2a44", grass = "#16281f", grassAlt = "#0f201a",
                    road = "#23283a", roadEdge = "#6b7699", line = "rgba(255,255,255,0.58)",
                    grade = "sunset", sky = new[] { "#1b2140", "#3a2b57", "#7b3f6b" }
                },
                points = new List<Vector2>
                {
                    V2(760,1750), V2(1500,1740), V2(2080,1660), V2(2470,1420),
                    V2(2620,1080), V2(2440,790), V2(2030,700), V2(1730,900),
                    V2(1450,1000), V2(1130,880), V2(860,640), V2(520,560),
                    V2(260,760), V2(230,1080), V2(420,1330), V2(760,1750),
                },
            },
            new TrackDef
            {
                id = "canyon", name = "Canyon Rush", nameFa = "دره سرعت",
                laps = 3, halfWidth = 84f, scale = 1.75f, start = 0,
                theme = new TrackTheme
                {
                    bg = "#1d0d07", bgLight = "#5a2b12", grass = "#542814", grassAlt = "#40200f",
                    road = "#2b2f3d", roadEdge = "#8d96ad", line = "rgba(255,236,180,0.55)",
                    grade = "canyon", sky = new[] { "#1d0f08", "#4a2413", "#a4562a" }
                },
                radial = new RadialDef
                {
                    cx = 1460, cy = 1080, base = 640,
                    waves = new List<RadialWave>
                    {
                        new RadialWave(1,70,0.4f), new RadialWave(2,120,1.9f),
                        new RadialWave(3,55,0.7f), new RadialWave(4,30,2.4f), new RadialWave(5,26,0.2f),
                    }
                },
            },
            new TrackDef
            {
                id = "neon", name = "Neon Harbor", nameFa = "بندر نئون",
                laps = 4, halfWidth = 80f, scale = 1.8f, start = 0,
                theme = new TrackTheme
                {
                    bg = "#04030c", bgLight = "#1a1050", grass = "#0b0b26", grassAlt = "#0d0d33",
                    road = "#1e2138", roadEdge = "#4a4aff", line = "rgba(80,255,255,0.62)",
                    grade = "neon", night = true, sky = new[] { "#05030f", "#151047", "#3b1a7a" }
                },
                radial = new RadialDef
                {
                    cx = 1480, cy = 1090, base = 650,
                    waves = new List<RadialWave>
                    {
                        new RadialWave(1,40,2.2f), new RadialWave(2,95,0.3f),
                        new RadialWave(3,70,1.2f), new RadialWave(5,30,2.0f), new RadialWave(7,20,0.6f),
                    }
                },
            },
            new TrackDef
            {
                id = "night", name = "Night Run", nameFa = "شب‌گرد",
                laps = 3, halfWidth = 92f, scale = 1.5f, start = 0,
                theme = new TrackTheme
                {
                    bg = "#03040c", bgLight = "#131a3a", grass = "#0a0f1c", grassAlt = "#0c1220",
                    road = "#20253a", roadEdge = "#6ef0ff", line = "rgba(255,255,255,0.7)",
                    grade = "night", night = true, sky = new[] { "#03040c", "#0d1430", "#232a55" }
                },
                radial = new RadialDef
                {
                    cx = 1480, cy = 1090, base = 760,
                    waves = new List<RadialWave>
                    {
                        new RadialWave(2,66,0.8f), new RadialWave(3,74,2.0f),
                        new RadialWave(4,34,1.1f), new RadialWave(6,20,2.8f), new RadialWave(8,11,0.4f),
                    }
                },
            },
        };

        public static TrackDef Get(string id)
        {
            foreach (var t in All) if (t.id == id) return t;
            return All[0];
        }

        private static Vector2 V2(float x, float y) { return new Vector2(x, y); }
    }
}
