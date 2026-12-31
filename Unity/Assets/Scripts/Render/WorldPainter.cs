// =========================================================
// Grand Race Auto — baked world painter
// Port of Render.bakeWorld in public/js/render.js. Rasterizes the
// full track world (ground, asphalt, kerbs, lines, start/finish,
// grid slots, scenery, billboards, night sky) into one big Sprite.
// =========================================================
using System;
using System.Collections.Generic;
using UnityEngine;
using GrandRaceAuto.Core;
using GrandRaceAuto.Util;

namespace GrandRaceAuto.Render
{
    public sealed class BakedWorld
    {
        public Sprite sprite;
        public float minX, minY, w, h, scale;
        public Track track;
        public TrackTheme theme;
        public bool night;
    }

    public static class WorldPainter
    {
        private static readonly Dictionary<string, BakedWorld> Cache = new Dictionary<string, BakedWorld>();

        public static BakedWorld Get(Track track)
        {
            if (Cache.TryGetValue(track.def.id, out BakedWorld bw) && bw != null) return bw;
            bw = Paint(track);
            Cache[track.def.id] = bw;
            return bw;
        }

        public static BakedWorld Paint(Track track)
        {
            TrackTheme th = track.def.theme;
            bool night = th.night;
            float HW = track.halfWidth;

            // ---- bounds
            float minX = float.MaxValue, minY = float.MaxValue, maxX = -float.MaxValue, maxY = -float.MaxValue;
            for (int i = 0; i < track.samples.Length; i++)
            {
                TrackSample p = track.samples[i];
                if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
                if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
            }
            float pad = 320f;
            minX -= pad; minY -= pad; maxX += pad; maxY += pad;
            float w = maxX - minX, h = maxY - minY;

            // ---- choose scale to cap pixel count
            float scale = 1.6f;
            float maxPixels = 14e6f;
            while (w * h * scale * scale > maxPixels && scale > 1f) scale -= 0.1f;
            scale = Mathf.Max(1f, Mathf.Round(scale * 10) / 10f);

            int tw = Mathf.CeilToInt(w * scale), th2 = Mathf.CeilToInt(h * scale);
            var canvas = new WorldCanvas(tw, th2, scale, minX, minY);

            // ---- ground
            canvas.FillRect(minX, minY, w, h, canvas.Linear(new Vector2(minX, minY), new Vector2(maxX, maxY),
                ColorUtil.Parse(th.grassAlt ?? th.grass), ColorUtil.Parse(th.grass), ColorUtil.Parse(th.grassAlt ?? th.grass)));

            var rnd = GRRandom.Make(77);
            // organic patches
            for (int i = 0; i < 900; i++)
            {
                float x = rnd.Range(minX, maxX), y = rnd.Range(minY, maxY), r = rnd.Range(26, 130);
                float a = rnd.Range(0.03f, 0.08f);
                Color c = rnd.Chance(0.28f) ? new Color(1, 1, 1, a * 0.55f) : ColorUtil.Parse(th.grassAlt ?? "#0f201a");
                canvas.FillEllipse(x, y, r, r, c);
            }
            // ground grain (deterministic noise tile)
            PaintedNoise(canvas, minX, minY, w, h, 0.35f, 128, 77);
            // dirt ripples
            for (int i = 0; i < 260; i++)
            {
                float x = rnd.Range(minX, maxX), y = rnd.Range(minY, maxY), r = rnd.Range(20, 90);
                float a0 = rnd.Range(0, Mathf.PI * 2), a1 = a0 + rnd.Range(1.2f, 2.4f);
                StrokeArc(canvas, x, y, r, a0, a1, 2f, new Color(0, 0, 0, 0.07f));
            }

            // ---- road
            var path = TrackPath(track);
            canvas.LineJoin = canvas.LineCap = "round";
            // shoulder shadow
            canvas.StrokePath(path, HW * 2 + 30, new Color(0, 0, 0, 0.42f));
            // asphalt base
            canvas.StrokePath(path, HW * 2, ColorUtil.Parse(th.road));
            // asphalt grain (painted over the road; the dark base + outline
            // already separate it from the ground, so a full overlay reads well)
            canvas.FillRect(minX, minY, w, h, new Color(0, 0, 0, 0.18f));
            PaintedNoise(canvas, minX, minY, w, h, 0.85f, 128, 91);
            // wet sheen
            canvas.StrokePath(path, HW * 0.5f, new Color(1, 1, 1, night ? 0.16f : 0.08f));
            // tyre-polished racing line
            canvas.StrokePath(path, HW * 0.9f, new Color(0, 0, 0, 0.05f));
            // crisp outline
            canvas.StrokePath(path, HW * 2 + 2.5f, new Color(1, 1, 1, 0.16f));
            canvas.StrokePath(path, HW * 2, ColorUtil.Parse(th.road));

            // ---- edge lines
            foreach (int side in new[] { -1, 1 })
            {
                var line = new List<Vector2>();
                for (float s = 0; s <= track.total; s += 14f)
                {
                    TrackPoint p = track.PointAt(s % track.total);
                    line.Add(new Vector2(p.x + p.nx * (HW - 3) * side, p.y + p.ny * (HW - 3) * side));
                }
                canvas.StrokePolyline(line, 7, new Color(0, 0, 0, 0.45f));
                canvas.StrokePolyline(line, 4.4f, ColorUtil.Parse(th.roadEdge));
                canvas.StrokePolyline(line, 2.0f, new Color(1, 1, 1, 0.85f));
            }

            // ---- centre dashes
            canvas.StrokePath(path, 3f, ColorUtil.Parse(th.line), 26, 30);

            // ---- kerbs on corners
            for (float s = 0; s < track.total; s += 26f)
            {
                float c = Mathf.Abs(track.CurvatureAt(s));
                if (c < 1f / 640f) continue;
                bool on = Mathf.FloorToInt(s / 26f) % 2 == 0;
                TrackPoint p = track.PointAt(s);
                TrackPoint p2 = track.PointAt(s + 26f);
                foreach (int side in new[] { -1, 1 })
                {
                    Vector2 a = new Vector2(p.x + p.nx * (HW - 5) * side, p.y + p.ny * (HW - 5) * side);
                    Vector2 b = new Vector2(p2.x + p2.nx * (HW - 5) * side, p2.y + p2.ny * (HW - 5) * side);
                    Color col = on ? new Color(1f, 0.302f, 0.353f, 1f) : new Color(0.949f, 0.957f, 1f, 1f);
                    canvas.DrawThickLine(a.x, a.y, b.x, b.y, 8f, col);
                    Vector2 a2 = a + new Vector2(p.nx * 3 * side, p.ny * 3 * side);
                    Vector2 b2 = b + new Vector2(p2.nx * 3 * side, p2.ny * 3 * side);
                    canvas.DrawThickLine(a2.x, a2.y, b2.x, b2.y, 2f, new Color(0, 0, 0, 0.28f));
                }
            }

            // ---- start / finish checker
            {
                TrackPoint p = track.PointAt(0);
                canvas.SaveTransform();
                canvas.TranslateRotate(p.x, p.y, Mathf.Atan2(p.ty, p.tx));
                float cell = 11f;
                int cols = Mathf.FloorToInt(HW / cell);
                for (int row = 0; row < 2; row++)
                    for (int col = -cols; col < cols; col++)
                    {
                        Color c = (row + col) % 2 == 0 ? Color.white : new Color(18f / 255f, 23f / 255f, 42f / 255f, 1f);
                        canvas.FillRectLocal(row * cell - cell, col * cell, cell, cell, c);
                    }
                canvas.FillRectLocal(-26f, -HW, 10f, HW * 2, new Color(0, 0, 0, 0.35f));
                canvas.RestoreTransform();
            }

            // ---- grid slots
            for (int i = 0; i < 8; i++)
            {
                int row = i / 2, col = i % 2;
                float s = track.WrapS(track.total - 90 - row * 78);
                TrackPoint p = track.PointAt(s);
                float lat = col == 0 ? -34f : 34f;
                canvas.SaveTransform();
                canvas.TranslateRotate(p.x + p.nx * lat, p.y + p.ny * lat, Mathf.Atan2(p.ty, p.tx));
                canvas.StrokeRectLocal(-26f, -15f, 52f, 30f, 2f, new Color(1, 1, 1, 0.20f));
                canvas.RestoreTransform();
            }

            // ---- scenery
            var scenery = MakeScenery(track);
            var sorted = new List<SceneryItem>(scenery.items);
            sorted.Sort((a, b) => a.y.CompareTo(b.y));
            foreach (var it in sorted) DrawSceneryItem(canvas, it);
            foreach (var bd in scenery.boards) DrawBillboard(canvas, bd);

            // ---- night sky glow
            if (night)
            {
                Vector2 center = new Vector2(minX + w * 0.5f, minY + h * 0.5f);
                float r0 = Mathf.Min(w, h) * 0.25f, r1 = Mathf.Max(w, h) * 0.75f;
                canvas.FillRect(minX, minY, w, h, canvas.Radial(center, r0, r1,
                    new Color(40f / 255f, 30f / 255f, 110f / 255f, 0f),
                    new Color(8f / 255f, 4f / 255f, 26f / 255f, 0.55f)));
            }

            Texture2D tex = canvas.End();
            Sprite sprite = Sprite.Create(tex, new Rect(0, 0, tex.width, tex.height), new Vector2(0.5f, 0.5f), scale);
            return new BakedWorld
            {
                sprite = sprite, minX = minX, minY = minY, w = w, h = h, scale = scale,
                track = track, theme = th, night = night,
            };
        }

        private static List<Vector2> TrackPath(Track track)
        {
            var path = new List<Vector2>(track.samples.Length + 1);
            for (int i = 0; i < track.samples.Length; i++)
                path.Add(new Vector2(track.samples[i].x, track.samples[i].y));
            path.Add(path[0]);
            return path;
        }

        private static void PaintedNoise(WorldCanvas cv, float minX, float minY, float w, float h, float alpha, int tile, uint seed)
        {
            var rt = new TexturePainter(tile, tile, Color.clear);
            var rnd = GRRandom.Make(seed);
            for (int i = 0; i < tile * tile * 0.5; i++)
            {
                float x = rnd.Range(0, tile), y = rnd.Range(0, tile);
                float a = rnd.Range(0.05f, 0.21f);
                Color c = rnd.Chance(0.5f) ? new Color(1, 1, 1, a) : new Color(0, 0, 0, a);
                rt.FillRect(x, y, x + (rnd.Chance(0.15f) ? 2 : 1), y + (rnd.Chance(0.1f) ? 2 : 1), c);
            }
            Texture2D t = rt.End();
            cv.OverlayTile(t, minX, minY, w, h, alpha);
        }

        private static void StrokeArc(WorldCanvas cv, float cx, float cy, float r, float a0, float a1, float th, Color c)
        {
            int steps = Mathf.Max(2, Mathf.CeilToInt(Mathf.Abs(a1 - a0) * r / 2f));
            for (int i = 0; i < steps; i++)
            {
                float t0 = i / (float)steps, t1 = (i + 1) / (float)steps;
                float a0l = Mathf.Lerp(a0, a1, t0), a1l = Mathf.Lerp(a0, a1, t1);
                cv.DrawThickLine(cx + Mathf.Cos(a0l) * r, cy + Mathf.Sin(a0l) * r,
                                 cx + Mathf.Cos(a1l) * r, cy + Mathf.Sin(a1l) * r, th, c);
            }
        }

        /* ---------------- scenery ---------------- */
        private sealed class SceneryItem
        {
            public float x, y, r, rot, tone, tall;
            public int side;
            public string type;
        }
        private sealed class Billboard
        {
            public float x, y, rot; public int hue; public string text;
        }
        private sealed class Scenery
        {
            public List<SceneryItem> items = new List<SceneryItem>();
            public List<Billboard> boards = new List<Billboard>();
        }

        private static Scenery MakeScenery(Track track)
        {
            var rnd = GRRandom.Make((uint)(track.def.id.Length * 977 + 13));
            var s = new Scenery();
            float HW = track.halfWidth;

            bool Free(float x, float y, float extra)
            {
                TrackProjection pr = track.Project(x, y);
                return pr.dist > HW + extra;
            }

            for (int i = 0; i < 1500; i++)
            {
                float s0 = rnd.Range(0, track.total);
                int side = rnd.Chance(0.5f) ? 1 : -1;
                float off = HW + 26f + Mathf.Pow(rnd.Next(), 1.7f) * 460f;
                TrackPoint p = track.PointAt(s0);
                float x = p.x + p.nx * off * side, y = p.y + p.ny * off * side;
                if (!Free(x, y, 26f)) continue;
                float k = rnd.Next();
                string type;
                if (k < 0.48f) type = "tree";
                else if (k < 0.63f) type = "bush";
                else if (k < 0.74f) type = "rock";
                else if (k < 0.80f) type = "tyre";
                else if (k < 0.86f) type = "lamp";
                else if (k < 0.90f) type = "stand";
                else type = "stone";
                float r;
                if (type == "tree") r = rnd.Range(12, 32);
                else if (type == "bush") r = rnd.Range(7, 16);
                else if (type == "rock") r = rnd.Range(7, 20);
                else if (type == "tyre") r = rnd.Range(7, 11);
                else if (type == "stand") r = rnd.Range(26, 52);
                else r = rnd.Range(3, 9);
                s.items.Add(new SceneryItem
                {
                    x = x, y = y, type = type, side = side, r = r, rot = rnd.Range(0, Mathf.PI * 2),
                    tone = rnd.Next(), tall = type == "tree" ? rnd.Range(1, 2.4f) : 1f,
                });
            }

            for (float s0 = 200f; s0 < track.total; s0 += rnd.Range(700, 1320))
            {
                int side = rnd.Chance(0.5f) ? 1 : -1;
                TrackPoint p = track.PointAt(s0);
                float off = HW + 54f + rnd.Range(0, 30);
                s.boards.Add(new Billboard
                {
                    x = p.x + p.nx * off * side, y = p.y + p.ny * off * side,
                    rot = Mathf.Atan2(p.ty, p.tx) + (side > 0 ? Mathf.PI / 2f : -Mathf.PI / 2f),
                    hue = rnd.Int(360),
                    text = new[] { "GRAND RACE", "SPEED", "NITRO", "TURBO", "GO GO GO", "پیکان", "سرعت", "دریفت" }[rnd.Int(8)],
                });
            }
            return s;
        }

        private static void DrawSceneryItem(WorldCanvas cv, SceneryItem it)
        {
            cv.SaveTransform();
            cv.Translate(it.x, it.y);
            if (it.type == "tree") DrawTree(cv, it);
            else if (it.type == "bush")
            {
                cv.FillEllipseLocal(3, 5, it.r, it.r * 0.66f, new Color(0, 0, 0, 0.3f));
                for (int k = 0; k < 4; k++)
                {
                    float ang = k * 1.9f;
                    float lx = Mathf.Cos(ang) * it.r * 0.5f, ly = Mathf.Sin(ang) * it.r * 0.42f;
                    cv.FillEllipseLocal(lx, ly, it.r * 0.62f, it.r * 0.62f,
                        cv.Radial(new Vector2(lx - it.r * 0.2f, ly - it.r * 0.2f), 1f, it.r * 0.8f,
                            new Color(77f / 255f, 143f / 255f, 96f / 255f, 1f),
                            new Color(38f / 255f, 92f / 255f, 61f / 255f, 1f)));
                }
            }
            else if (it.type == "rock" || it.type == "stone")
            {
                cv.FillEllipseLocal(3, 5, it.r, it.r * 0.7f, new Color(0, 0, 0, 0.35f));
                var poly = new List<Vector2>();
                for (int k = 0; k < 7; k++)
                {
                    float a = it.rot + (k / 7f) * Mathf.PI * 2;
                    float rr = it.r * (0.66f + ((k * 37) % 10) / 22f);
                    poly.Add(new Vector2(Mathf.Cos(a) * rr, Mathf.Sin(a) * rr * 0.8f));
                }
                Color top = it.tone > 0.5f ? new Color(139f / 255f, 144f / 255f, 163f / 255f, 1f) : new Color(118f / 255f, 123f / 255f, 141f / 255f, 1f);
                cv.FillPolygonLocal(poly.ToArray(), cv.Linear(new Vector2(-it.r, -it.r), new Vector2(it.r, it.r), top, new Color(66f / 255f, 72f / 255f, 90f / 255f, 1f)));
                cv.FillEllipseLocal(-it.r * 0.25f, -it.r * 0.3f, it.r * 0.32f, it.r * 0.2f, new Color(255, 255, 255, 0.18f));
            }
            else if (it.type == "tyre")
            {
                cv.FillEllipseLocal(2, 4, it.r * 1.1f, it.r * 0.8f, new Color(0, 0, 0, 0.4f));
                for (int k = 2; k >= 0; k--)
                {
                    Color col = k % 2 != 0 ? new Color(27f / 255f, 30f / 255f, 40f / 255f, 1f) : new Color(35f / 255f, 39f / 255f, 51f / 255f, 1f);
                    cv.FillEllipseLocal(0, -k * 2.4f, it.r, it.r, col);
                    StrokeCircle(cv, 0, -k * 2.4f, it.r, 1f, new Color(255, 255, 255, 0.10f));
                }
            }
            else if (it.type == "lamp")
            {
                cv.FillEllipseLocal(2, 4, it.r * 0.5f, it.r * 0.5f, new Color(0, 0, 0, 0.35f));
                cv.FillEllipseLocal(0, 0, it.r * 0.30f, it.r * 0.30f, new Color(57f / 255f, 66f / 255f, 92f / 255f, 1f));
                cv.FillEllipseLocal(0, 0, it.r * 0.13f, it.r * 0.13f, new Color(255, 240, 190, 0.85f));
            }
            else if (it.type == "stand") DrawStand(cv, it);
            cv.RestoreTransform();
        }

        private static void DrawTree(WorldCanvas cv, SceneryItem it)
        {
            float r = it.r;
            cv.FillEllipseLocal(r * 0.55f, r * 0.62f, r * 1.02f, r * 0.72f, new Color(0, 0, 0, 0.34f));
            int[] base = it.tone > 0.62f ? new[] { 64, 142, 92 } : it.tone > 0.3f ? new[] { 50, 120, 78 } : new[] { 38, 98, 66 };
            var lobes = new[] { new Vector2(0, 0) };
            lobes = new[] { new Vector2(0, 0), new Vector2(-r * 0.34f, -r * 0.30f), new Vector2(r * 0.30f, r * 0.26f) };
            float[] ls = { 1f, 0.66f, 0.6f };
            for (int i = 0; i < lobes.Length; i++)
            {
                Vector2 l = lobes[i]; float rr = r * ls[i];
                cv.FillEllipseLocal(l.x, l.y, rr, rr,
                    cv.Radial(l - new Vector2(rr * 0.35f, rr * 0.38f), rr * 0.10f, rr,
                        new Color(Mathf.Min(255, base[0] + 62) / 255f, Mathf.Min(255, base[1] + 60) / 255f, Mathf.Min(255, base[2] + 54) / 255f, 1f),
                        new Color(base[0] / 255f, base[1] / 255f, base[2] / 255f, 1f),
                        new Color(base[0] * 0.42f / 255f, base[1] * 0.46f / 255f, base[2] * 0.44f / 255f, 1f)));
            }
            StrokeArcLocal(cv, -r * 0.22f, -r * 0.24f, r * 0.78f, Mathf.PI * 1.05f, Mathf.PI * 1.62f, Mathf.Max(1.2f, r * 0.06f), new Color(255, 240, 190, 0.16f));
        }

        private static void DrawStand(WorldCanvas cv, SceneryItem it)
        {
            float w = it.r * 1.6f, h = it.r * 0.95f;
            cv.SaveTransform();
            cv.RotateLocal(it.rot);
            cv.FillEllipseLocal(4, 6, w * 0.62f, h * 0.62f, new Color(0, 0, 0, 0.35f));
            cv.FillPolygonLocal(new[]
            {
                new Vector2(-w / 2f, -h / 2f), new Vector2(w / 2f, -h / 2f),
                new Vector2(w / 2f + 4, h / 2f), new Vector2(-w / 2f - 4, h / 2f),
            }, cv.Linear(new Vector2(0, -h / 2f), new Vector2(0, h / 2f), new Color(58f / 255f, 69f / 255f, 96f / 255f, 1f), new Color(28f / 255f, 34f / 255f, 51f / 255f, 1f)));
            var rnd = GRRandom.Make((uint)(it.r * 100));
            var crowd = new[] { new Color(1f, 107f / 255f, 107f / 255f, 1f), new Color(1f, 210f / 255f, 59f / 255f, 1f), new Color(79f / 255f, 209f / 255f, 1f, 1f), new Color(179f / 255f, 136f / 255f, 1f, 1f), new Color(125f / 255f, 255f / 255f, 154f / 255f, 1f), Color.white };
            for (int c = 0; c < 26; c++)
            {
                float x = -w / 2f + 6 + rnd.Range(0, w - 12), y = -h / 2f + 5 + rnd.Range(0, h - 10);
                cv.FillEllipseLocal(x, y, 1.7f, 1.7f, crowd[c % 6]);
            }
            cv.RestoreTransform();
        }

        private static void DrawBillboard(WorldCanvas cv, Billboard b)
        {
            cv.SaveTransform();
            cv.TranslateRotate(b.x, b.y, b.rot);
            cv.FillRectLocal(-44, 6, 88, 9, new Color(0, 0, 0, 0.4f));
            cv.FillRectLocal(-34, 2, 5, 16, new Color(42f / 255f, 49f / 255f, 69f / 255f, 1f));
            cv.FillRectLocal(29, 2, 5, 16, new Color(42f / 255f, 49f / 255f, 69f / 255f, 1f));
            cv.FillRectLocal(-42, -16, 84, 28,
                cv.Linear(new Vector2(0, -16), new Vector2(0, 12),
                    ColorHSL(b.hue, 0.62f, 0.46f), ColorHSL((b.hue + 28) % 360, 0.58f, 0.24f)));
            cv.StrokeRectLocal(-42, -16, 84, 28, 1.5f, new Color(1, 1, 1, 0.55f));
            cv.FillRectLocal(-42, 4, 84, 8, new Color(0, 0, 0, 0.28f));
            cv.RestoreTransform();
        }

        private static Color ColorHSL(float h, float s, float l)
        {
            // h in 0..360, s/l in 0..1
            float c = (1f - Mathf.Abs(2f * l - 1f)) * s;
            float x = c * (1f - Mathf.Abs((h / 60f) % 2f - 1f));
            float m = l - c / 2f;
            float r = 0, g = 0, b = 0;
            if (h < 60) { r = c; g = x; }
            else if (h < 120) { r = x; g = c; }
            else if (h < 180) { g = c; b = x; }
            else if (h < 240) { g = x; b = c; }
            else if (h < 300) { r = x; b = c; }
            else { r = c; b = x; }
            return new Color(r + m, g + m, b + m, 1f);
        }

        private static void StrokeCircle(WorldCanvas cv, float cx, float cy, float r, float th, Color c)
        {
            int steps = Mathf.Max(8, Mathf.CeilToInt(r * 2 * Mathf.PI / 2f));
            for (int i = 0; i < steps; i++)
            {
                float a0 = i / (float)steps * Mathf.PI * 2, a1 = (i + 1) / (float)steps * Mathf.PI * 2;
                cv.DrawThickLineLocal(cx + Mathf.Cos(a0) * r, cy + Mathf.Sin(a0) * r,
                                       cx + Mathf.Cos(a1) * r, cy + Mathf.Sin(a1) * r, th, c);
            }
        }

        private static void StrokeArcLocal(WorldCanvas cv, float cx, float cy, float r, float a0, float a1, float th, Color c)
        {
            int steps = Mathf.Max(2, Mathf.CeilToInt(Mathf.Abs(a1 - a0) * r / 2f));
            for (int i = 0; i < steps; i++)
            {
                float t0 = i / (float)steps, t1 = (i + 1) / (float)steps;
                float a0l = Mathf.Lerp(a0, a1, t0), a1l = Mathf.Lerp(a0, a1, t1);
                cv.DrawThickLineLocal(cx + Mathf.Cos(a0l) * r, cy + Mathf.Sin(a0l) * r,
                                       cx + Mathf.Cos(a1l) * r, cy + Mathf.Sin(a1l) * r, th, c);
            }
        }
    }
}
