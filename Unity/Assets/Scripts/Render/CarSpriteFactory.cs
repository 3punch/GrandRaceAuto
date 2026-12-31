// =========================================================
// Grand Race Auto — procedural car sprite factory
// Port of public/js/sprites.js. Rasterizes the vector car (body,
// cabin/glass, wheels, bumpers, grille, lamps, flag, nitro flame)
// into a cached Sprite. No image assets required.
// =========================================================
using System;
using System.Collections.Generic;
using UnityEngine;
using GrandRaceAuto.Core;
using GrandRaceAuto.Util;

namespace GrandRaceAuto.Render
{
    public sealed class ColorStop
    {
        public float t; public Color c;
        public ColorStop(float t, Color c) { this.t = t; this.c = c; }
    }

    /// <summary>Drawing-space canvas over a TexturePainter (y-down, nose +X).</summary>
    internal sealed class CarCanvas
    {
        private readonly TexturePainter p;
        private readonly float SS, CX, CY;

        public CarCanvas(int supersample, float cx, float cy)
        {
            SS = supersample; CX = cx; CY = cy;
            p = new TexturePainter((int)(2 * cx * SS), (int)(2 * cy * SS), Color.clear);
        }

        private Vector2 P(float x, float y) { return new Vector2((x + CX) * SS, (y + CY) * SS); }

        private ColorSampler S(ColorSampler world)
        {
            return (px, py) =>
            {
                float x = px / SS - CX;
                float y = py / SS - CY;
                return world(x, y);
            };
        }

        public void FillPolygon(Vector2[] pts, Color c) { p.FillPolygon(ToPx(pts), S((x, y) => c)); }
        public void FillPolygon(Vector2[] pts, ColorSampler sampler) { p.FillPolygon(ToPx(pts), S(sampler)); }
        public void FillRect(float x, float y, float w, float h, Color c) { p.FillRect((x + CX) * SS, (y + CY) * SS, (x + w + CX) * SS, (y + h + CY) * SS, S((px, py) => c)); }
        public void FillEllipse(float cx, float cy, float rx, float ry, Color c) { p.FillEllipse((cx + CX) * SS, (cy + CY) * SS, rx * SS, ry * SS, S((px, py) => c)); }
        public void RoundRect(float x, float y, float w, float h, float r, Color c) { p.RoundRect((x + CX) * SS, (y + CY) * SS, w * SS, h * SS, r * SS, S((px, py) => c)); }
        public void DrawThickLine(float x1, float y1, float x2, float y2, float th, Color c) { p.DrawThickLine((x1 + CX) * SS, (y1 + CY) * SS, (x2 + CX) * SS, (y2 + CY) * SS, th * SS, S((px, py) => c)); }
        public void DrawDotted(Vector2[] path, float dash, float gap, float th, Color c, bool closed)
        {
            p.DrawDottedLine(ToPx(path), dash * SS, gap * SS, th * SS, c, closed);
        }

        public ColorSampler Linear(Vector2 a, Vector2 b, params Color[] stops)
        {
            var cs = new ColorStop[stops.Length];
            for (int i = 0; i < stops.Length; i++) cs[i] = new ColorStop(i / (float)(stops.Length - 1), stops[i]);
            return Linear(a, b, cs);
        }
        public ColorSampler Linear(Vector2 a, Vector2 b, ColorStop[] stops)
        {
            Vector2 d = b - a;
            float len2 = d.x * d.x + d.y * d.y;
            return (x, y) =>
            {
                float t = len2 > 0 ? ((x - a.x) * d.x + (y - a.y) * d.y) / len2 : 0f;
                t = Mathf.Clamp01(t);
                for (int i = 1; i < stops.Length; i++)
                {
                    if (t <= stops[i].t)
                    {
                        float u = stops.Length == 1 ? 0 : (t - stops[i - 1].t) / (stops[i].t - stops[i - 1].t);
                        return ColorUtil.Lerp(stops[i - 1].c, stops[i].c, u);
                    }
                }
                return stops[stops.Length - 1].c;
            };
        }
        public ColorSampler Radial(Vector2 center, float inner, float outer, params Color[] stops)
        {
            var cs = new ColorStop[stops.Length];
            for (int i = 0; i < stops.Length; i++) cs[i] = new ColorStop(i / (float)(stops.Length - 1), stops[i]);
            return (x, y) =>
            {
                float dist = Mathf.Sqrt((x - center.x) * (x - center.x) + (y - center.y) * (y - center.y));
                float t = Mathf.Clamp01((dist - inner) / (outer - inner));
                for (int i = 1; i < cs.Length; i++)
                {
                    if (t <= cs[i].t)
                    {
                        float u = cs.Length == 1 ? 0 : (t - cs[i - 1].t) / (cs[i].t - cs[i - 1].t);
                        return ColorUtil.Lerp(cs[i - 1].c, cs[i].c, u);
                    }
                }
                return cs[cs.Length - 1].c;
            };
        }

        public Sprite End(float pixelsPerUnit)
        {
            Texture2D t = p.End();
            return Sprite.Create(t, new Rect(0, 0, t.width, t.height), new Vector2(0.5f, 0.5f), pixelsPerUnit);
        }

        private Vector2[] ToPx(Vector2[] pts)
        {
            var o = new Vector2[pts.Length];
            for (int i = 0; i < pts.Length; i++) o[i] = P(pts[i].x, pts[i].y);
            return o;
        }
    }

    public static class CarSpriteFactory
    {
        private const int SS = 6;            // supersample
        private const float CX = 36f;       // drawing half-width
        private const float CY = 15f;       // drawing half-height
        private const float PPU = SS;       // pixels per world unit for the sprite

        private static readonly Dictionary<int, Sprite> Cache = new Dictionary<int, Sprite>();

        /// <summary>Build (or fetch cached) a car sprite for the given model id + body colour.</summary>
        public static Sprite Get(int modelId, string color)
        {
            int key = modelId * 1000 + Mathf.FloorToInt(ColorUtil.Parse(color).r * 100);
            // colour is part of the cache key via a separate map to avoid explosion; we
            // cache per (model, rounded colour bucket) and rebuild on mismatch.
            if (Cache.TryGetValue(modelId, out Sprite s) && s != null)
            {
                // colour baked at build time; if requested colour differs we rebuild.
            }
            // Simpler: cache per model+colour string.
            string ckey = modelId + "|" + color;
            if (Cache.TryGetValue(Hash(ckey), out Sprite cached)) return cached;
            Sprite built = Build(modelId, color);
            Cache[Hash(ckey)] = built;
            return built;
        }

        private static int Hash(string s)
        {
            unchecked
            {
                int h = 17;
                foreach (char c in s) h = h * 31 + c;
                return h;
            }
        }

        public static Sprite Build(int modelId, string color)
        {
            var m = CarModels.Get(modelId);
            var cv = new CarCanvas(SS, CX, CY);
            DrawBody(cv, m, color, 0f, 0f, 0f, 0f);
            return cv.End(PPU);
        }

        public static Sprite Build(CarModel m, string color, float steer, float spin, float glow, bool brake)
        {
            var cv = new CarCanvas(SS, CX, CY);
            DrawBody(cv, m, color, steer, spin, glow, brake);
            return cv.End(PPU);
        }

        private static void DrawBody(CarCanvas cv, CarModel m, string color, float steer, float spin, float glow, bool brake)
        {
            float L = 48f * m.L, W = 23f * m.W;
            float hl = L / 2f, hw = W / 2f;
            float frontX = hl, rearX = -hl;
            float frontW = hw * (m.front != 0 ? m.front : 0.8f);
            float rearW = hw * (m.rear != 0 ? m.rear : 0.92f);
            float shoulderX = hl * 0.34f;

            // shadow
            cv.FillEllipse(1.6f, 3.4f, hl * 0.98f, hw * 1.08f, new Color(0, 0, 0, 0.42f));

            DrawWheels(cv, hl * m.wheelX, hw - 0.5f, 8f * (m.wheelW != 0 ? m.wheelW : 1f), steer, spin);

            // body polygon (straight flanks, flat tail, tapered nose)
            var body = new List<Vector2>();
            body.Add(new Vector2(rearX + 2.2f, -rearW));
            body.Add(new Vector2(shoulderX, -hw));
            Quad(body, new Vector2(frontX - noseTaper(hl, frontW) * 0.55f, -hw * 0.99f), new Vector2(frontX, -frontW * 0.42f), new Vector2(frontX - noseTaper(hl, frontW), -frontW));
            body.Add(new Vector2(frontX, frontW * 0.42f));
            Quad(body, new Vector2(frontX - noseTaper(hl, frontW), frontW), new Vector2(frontX - noseTaper(hl, frontW) * 0.55f, hw * 0.99f), new Vector2(shoulderX, hw));
            body.Add(new Vector2(rearX + 2.2f, rearW));
            Quad(body, new Vector2(rearX, rearW), new Vector2(rearX, rearW * 0.72f), new Vector2(rearX, -rearW * 0.72f));
            body.Add(new Vector2(rearX, -rearW * 0.72f));
            Quad(body, new Vector2(rearX, -rearW), new Vector2(rearX + 2.2f, -rearW), null);
            cv.FillPolygon(body.ToArray(), cv.Linear(new Vector2(0, -hw), new Vector2(0, hw),
                ColorUtil.Shade(color, 58), ColorUtil.Shade(color, 20), ColorUtil.Parse(color),
                ColorUtil.Shade(color, -40), ColorUtil.Shade(color, -70)));

            // bonnet shut-lines
            cv.DrawThickLine(hl * 0.30f, -hw * 0.74f, hl * 0.86f, -frontW * 0.68f, 0.7f, new Color(0, 0, 0, 0.20f));
            cv.DrawThickLine(hl * 0.30f, hw * 0.74f, hl * 0.86f, frontW * 0.68f, 0.7f, new Color(0, 0, 0, 0.20f));

            // pickup bed
            if (m.bed)
            {
                float bx0 = rearX + 2.0f, bx1 = -hl * 0.06f;
                cv.RoundRect(bx0, -rearW * 0.90f, bx1 - bx0, rearW * 1.80f, 2.0f, new Color(18f / 255f, 20f / 255f, 28f / 255f, 0.94f));
                for (int i = 1; i < 4; i++)
                {
                    float x = bx0 + (bx1 - bx0) * (i / 4f);
                    cv.DrawThickLine(x, -rearW * 0.88f, x, rearW * 0.88f, 0.8f, new Color(255, 255, 255, 0.09f));
                }
                cv.FillRect(bx0, -rearW * 0.98f, bx1 - bx0, 1.8f, new Color(130, 137, 154, 0.9f));
                cv.FillRect(bx0, rearW * 0.98f - 1.8f, bx1 - bx0, 1.8f, new Color(130, 137, 154, 0.9f));
            }

            // cabin
            float c0 = m.cabin[0] * hl;
            float c1 = c0 + m.cabin[1] * hl;
            float gw = hw * 0.74f;
            var glass = new List<Vector2>();
            glass.Add(new Vector2(c0 + 2.2f, -gw * 0.94f));
            glass.Add(new Vector2(c1 - 1.2f, -gw * 0.80f));
            Quad(glass, new Vector2(c1 + 2.6f, 0f), new Vector2(c1 - 1.2f, gw * 0.80f), null);
            glass.Add(new Vector2(c0 + 2.2f, gw * 0.94f));
            Quad(glass, new Vector2(c0 - 2.6f, 0f), new Vector2(c0 + 2.2f, -gw * 0.94f), null);
            cv.FillPolygon(glass.ToArray(), cv.Linear(new Vector2(c0, -gw), new Vector2(c1, gw),
                new Color(10f / 255f, 16f / 255f, 30f / 255f, 0.97f),
                new Color(64f / 255f, 106f / 255f, 152f / 255f, 0.95f),
                new Color(112f / 255f, 158f / 255f, 196f / 255f, 0.92f),
                new Color(10f / 255f, 17f / 255f, 32f / 255f, 0.97f)));
            StrokePolygon(cv, glass, 0.9f, new Color(190, 214, 244, 0.34f));

            // painted roof panel
            float rx0 = c0 + (c1 - c0) * 0.34f;
            float rx1 = c1 - (c1 - c0) * 0.16f;
            cv.FillPolygon(new[]
            {
                new Vector2(rx0, -gw * 0.90f), new Vector2(rx1, -gw * 0.86f),
                new Vector2(rx1, gw * 0.86f), new Vector2(rx0, gw * 0.90f),
            }, cv.Linear(new Vector2(0, -gw), new Vector2(0, gw),
                ColorUtil.Shade(color, 34), ColorUtil.Shade(color, -6), ColorUtil.Shade(color, -46)));

            // roof highlight + B-pillar
            cv.DrawThickLine(rx0 + 1.2f, -gw * 0.70f, rx1 - 0.6f, -gw * 0.66f, 1.0f, new Color(255, 255, 255, 0.20f));
            cv.DrawThickLine((rx0 + rx1) / 2f, -gw * 0.88f, (rx0 + rx1) / 2f, gw * 0.88f, 0.8f, new Color(0, 0, 0, 0.28f));

            // windscreen reflection
            cv.DrawThickLine(c0 + (rx0 - c0) * 0.58f, -gw * 0.42f, c0 + (rx0 - c0) * 0.34f, gw * 0.34f, 1.1f, new Color(255, 255, 255, 0.7f * 0.42f));

            // Iranian flag on roof
            if (m.flag) DrawFlag(cv, (rx0 + rx1) / 2f, 0f, 9.5f);

            // racing stripes
            if (m.stripe)
            {
                cv.FillRect(rx1 + 1.5f, -1.4f, hl - rx1 - 5.5f, 2.8f, new Color(255, 255, 255, 0.34f));
                cv.FillRect(rearX + 3.5f, -1.4f, (rx0 - 1.5f) - (rearX + 3.5f), 2.8f, new Color(255, 255, 255, 0.34f));
            }

            // bumpers / trim
            if (m.chrome)
            {
                cv.RoundRect(rearX + 1.6f, -rearW * 0.965f, hl * 2f - 3.2f, rearW * 1.93f, rearW * 0.35f, new Color(238, 242, 255, 0.0f));
                // stroke-style: fill with alpha ring via two rects
                cv.RoundRect(rearX + 1.6f, -rearW * 0.965f, hl * 2f - 3.2f, rearW * 1.93f, rearW * 0.35f, new Color(238, 242, 255, 0.55f));
                cv.RoundRect(frontX - 4.0f, -frontW * 0.95f, 4.0f, frontW * 1.90f, 1.2f, new Color(232, 238, 250, 0.95f));
                cv.RoundRect(rearX + 0.2f, -rearW * 0.95f, 4.0f, rearW * 1.90f, 1.2f, new Color(232, 238, 250, 0.95f));
            }
            else
            {
                cv.RoundRect(frontX - 2.6f, -frontW * 0.94f, 2.8f, frontW * 1.88f, 1.1f, new Color(26f / 255f, 30f / 255f, 42f / 255f, 0.88f));
                cv.RoundRect(rearX + 0.1f, -rearW * 0.94f, 2.8f, rearW * 1.88f, 1.1f, new Color(26f / 255f, 30f / 255f, 42f / 255f, 0.88f));
            }

            // grille
            cv.RoundRect(frontX - 8.6f, -frontW * 0.40f, 4.8f, frontW * 0.80f, 1.2f, new Color(18f / 255f, 22f / 255f, 32f / 255f, 0.95f));
            for (int i = 1; i < 4; i++)
            {
                float y = -frontW * 0.40f + (frontW * 0.80f) * (i / 4f);
                cv.DrawThickLine(frontX - 8.6f, y, frontX - 3.8f, y, 0.6f, new Color(255, 255, 255, 0.20f));
            }

            // racing number roundel
            cv.FillEllipse(hl * 0.52f, 0f, hw * 0.40f, hw * 0.40f, new Color(248, 250, 255, 0.92f));

            // door livery stripe
            cv.FillRect(-hl * 0.20f, -hw * 0.98f, hl * 0.34f, 1.6f, new Color(0, 0, 0, 0.35f));
            cv.FillRect(-hl * 0.20f, hw * 0.98f - 1.6f, hl * 0.34f, 1.6f, new Color(0, 0, 0, 0.35f));

            // wing mirrors
            cv.RoundRect(c0 + 1.2f, -hw * 1.02f, 3.0f, 2.0f, 0.8f, ColorUtil.Shade(color, -16));
            cv.RoundRect(c0 + 1.2f, hw * 1.02f - 2.0f, 3.0f, 2.0f, 0.8f, ColorUtil.Shade(color, -16));

            // rally roof lights
            if (m.roofLight)
            {
                cv.RoundRect((rx0 + rx1) / 2f - 3.5f, -gw * 0.62f, 7f, 2.0f, 0.9f, new Color(255, 250, 220, 0.92f));
                cv.RoundRect((rx0 + rx1) / 2f - 3.5f, gw * 0.62f - 2.0f, 7f, 2.0f, 0.9f, new Color(255, 250, 220, 0.92f));
            }

            // rear wing / boot lip
            if (m.wing)
            {
                cv.RoundRect(rearX - 1.4f, -rearW * 1.02f, 5.0f, rearW * 2.04f, 1.5f, new Color(15f / 255f, 18f / 255f, 28f / 255f, 0.95f));
                cv.FillRect(rearX - 1.4f, -rearW * 1.02f, 5.0f, 1.3f, new Color(255, 255, 255, 0.15f));
            }
            else if (m.spoiler > 0.3f)
            {
                cv.RoundRect(rearX + 0.4f, -rearW * (0.68f + m.spoiler * 0.28f), 3.0f, rearW * (1.36f + m.spoiler * 0.56f), 1.1f, new Color(24f / 255f, 27f / 255f, 38f / 255f, 0.88f));
            }

            // lamps
            if (m.lamps == "round")
            {
                cv.FillEllipse(frontX - 3.0f, -frontW * 0.68f, 2.5f, 2.5f, new Color(255, 248, 210, 1f));
                cv.FillEllipse(frontX - 3.0f, frontW * 0.68f, 2.5f, 2.5f, new Color(255, 248, 210, 1f));
            }
            else if (m.lamps == "wrap")
            {
                cv.RoundRect(frontX - 7.0f, -frontW * 0.92f, 5.4f, 4.0f, 1.5f, new Color(255, 244, 198, 1f));
                cv.RoundRect(frontX - 7.0f, frontW * 0.92f - 4.0f, 5.4f, 4.0f, 1.5f, new Color(255, 244, 198, 1f));
            }
            else
            {
                cv.RoundRect(frontX - 7.6f, -frontW * 0.94f, 4.4f, 3.6f, 1.4f, new Color(234, 248, 255, 1f));
                cv.RoundRect(frontX - 7.6f, frontW * 0.94f - 3.6f, 4.4f, 3.6f, 1.4f, new Color(234, 248, 255, 1f));
            }

            // tail lamps
            Color tail = brake ? new Color(1f, 0.165f, 0.165f, 1f) : new Color(0.56f, 0.125f, 0.125f, 1f);
            cv.RoundRect(rearX + 4.6f, -rearW * 0.86f, 3.2f, 4.6f, 1.3f, tail);
            cv.RoundRect(rearX + 4.6f, rearW * 0.86f - 4.6f, 3.2f, 4.6f, 1.3f, tail);

            // number plate
            cv.RoundRect(rearX + 0.6f, -2.1f, 2.0f, 4.2f, 0.7f, new Color(245, 246, 236, 0.82f));

            // nitro flame
            if (glow > 0.02f)
            {
                float fr = 14f + glow * 16f;
                cv.FillEllipse(rearX - 5f - glow * 6f, 0f, 8f + glow * 12f, 5f + glow * 5f,
                    cv.Radial(new Vector2(rearX - 4f, 0f), 1f, fr,
                        new Color(180f / 255f, 240f / 255f, 255f, 0.95f),
                        new Color(60f / 255f, 160f / 255f, 255f, 0.62f),
                        new Color(40f / 255f, 110f / 255f, 255f, 0f)));
            }
        }

        private static float noseTaper(float hl, float frontW) { return Mathf.Min(hl * 0.34f, frontW * 1.15f); }

        private static void StrokePolygon(CarCanvas cv, List<Vector2> path, float thickness, Color c)
        {
            for (int i = 0; i < path.Count; i++)
            {
                Vector2 a = path[i];
                Vector2 b = path[(i + 1) % path.Count];
                cv.DrawThickLine(a.x, a.y, b.x, b.y, thickness, c);
            }
        }

        private static void DrawWheels(CarCanvas cv, float wheelX, float hw, float wheelW, float steer, float spin)
        {
            var positions = new[]
            {
                new { x = wheelX, y = -hw, steer = steer },
                new { x = wheelX, y = hw, steer = steer },
                new { x = -wheelX, y = -hw, steer = 0f },
                new { x = -wheelX, y = hw, steer = 0f },
            };
            foreach (var w in positions)
            {
                cv.RoundRect(w.x - wheelW / 2f, w.y - 2.5f, wheelW, 5.0f, 1.8f, new Color(11f / 255f, 12f / 255f, 19f / 255f, 1f));
                cv.RoundRect(w.x - wheelW * 0.24f, w.y - 1.15f, wheelW * 0.48f, 2.3f, 0.9f, new Color(198, 206, 226, 0.34f));
                for (int k = 0; k < 3; k++)
                {
                    float a = spin + k * (Mathf.PI / 3f);
                    float x1 = w.x - Mathf.Cos(a) * wheelW * 0.22f, y1 = w.y - Mathf.Sin(a) * 1.15f;
                    float x2 = w.x + Mathf.Cos(a) * wheelW * 0.22f, y2 = w.y + Mathf.Sin(a) * 1.15f;
                    cv.DrawThickLine(x1, y1, x2, y2, 0.55f, new Color(240, 246, 255, 0.35f));
                }
            }
        }

        private static void DrawFlag(CarCanvas cv, float cx, float cy, float s)
        {
            cv.FillRect(cx - s / 2f, cy - s * 0.55f, s, s * 0.37f, new Color(31f / 255f, 166f / 255f, 74f / 255f, 1f));
            cv.FillRect(cx - s / 2f, cy - s * 0.18f, s, s * 0.36f, Color.white);
            cv.FillRect(cx - s / 2f, cy + s * 0.18f, s, s * 0.37f, new Color(216f / 255f, 30f / 255f, 30f / 255f, 1f));
        }

        // Append a quadratic curve (p1 control -> p2 end) sampled to a polygon builder.
        private static void Quad(List<Vector2> path, Vector2 p1, Vector2 p2, Vector2? p3)
        {
            Vector2 start = path[path.Count - 1];
            int steps = 8;
            for (int i = 1; i <= steps; i++)
            {
                float t = i / (float)steps;
                float mt = 1 - t;
                Vector2 point = p3.HasValue
                    ? new Vector2(mt * mt * start.x + 2 * mt * t * p1.x + t * t * p3.Value.x,
                                  mt * mt * start.y + 2 * mt * t * p1.y + t * t * p3.Value.y)
                    : new Vector2(mt * (mt * start.x + t * p1.x) + t * (mt * p1.x + t * p2.x),
                                  mt * (mt * start.y + t * p1.y) + t * (mt * p1.y + t * p2.y));
                path.Add(point);
            }
        }
    }
}
