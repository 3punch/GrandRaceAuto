// =========================================================
// Grand Race Auto — TexturePainter
// A small software rasterizer that paints vector shapes (polygons,
// rects, ellipses, thick lines) into a Texture2D with alpha
// compositing. Used to procedurally generate car sprites and the
// baked track world, mirroring the Canvas drawing in the original.
// =========================================================
using System;
using UnityEngine;

namespace GrandRaceAuto.Util
{
    /// <summary>Samples a colour for a world-space point (for gradients).</summary>
    public delegate Color ColorSampler(float x, float y);

    public sealed class TexturePainter
    {
        private readonly Texture2D tex;
        private readonly Color[] buf;
        public readonly int W, H;

        public TexturePainter(int width, int height, Color clear)
        {
            W = Mathf.Max(1, width);
            H = Mathf.Max(1, height);
            tex = new Texture2D(W, H, TextureFormat.RGBA32, false, true);
            tex.filterMode = FilterMode.Bilinear;
            tex.wrapMode = TextureWrapMode.Clamp;
            buf = new Color[W * H];
            for (int i = 0; i < buf.Length; i++) buf[i] = clear;
        }

        public Texture2D Texture { get { return tex; } }

        private void Set(int x, int y, Color c)
        {
            if (x < 0 || y < 0 || x >= W || y >= H) return;
            int idx = y * W + x;
            // source-over
            Color d = buf[idx];
            float a = c.a;
            if (a >= 1f) { buf[idx] = c; return; }
            if (a <= 0f) return;
            buf[idx] = new Color(
                c.r * a + d.r * (1f - a),
                c.g * a + d.g * (1f - a),
                c.b * a + d.b * (1f - a),
                d.a + c.a * (1f - d.a));
        }

        public void FillRect(float x0, float y0, float x1, float y1, Color c)
        {
            FillRect(x0, y0, x1, y1, (x, y) => c);
        }

        public void FillRect(float x0, float y0, float x1, float y1, ColorSampler sampler)
        {
            int ix0 = Mathf.FloorToInt(Mathf.Min(x0, x1));
            int iy0 = Mathf.FloorToInt(Mathf.Min(y0, y1));
            int ix1 = Mathf.CeilToInt(Mathf.Max(x0, x1)) - 1;
            int iy1 = Mathf.CeilToInt(Mathf.Max(y0, y1)) - 1;
            for (int y = iy0; y <= iy1; y++)
                for (int x = ix0; x <= ix1; x++)
                    Set(x, y, sampler(x + 0.5f, y + 0.5f));
        }

        public void FillEllipse(float cx, float cy, float rx, float ry, Color c)
        {
            FillEllipse(cx, cy, rx, ry, (x, y) => c);
        }

        public void FillEllipse(float cx, float cy, float rx, float ry, ColorSampler sampler)
        {
            if (rx <= 0 || ry <= 0) return;
            int ix0 = Mathf.FloorToInt(cx - rx);
            int iy0 = Mathf.FloorToInt(cy - ry);
            int ix1 = Mathf.CeilToInt(cx + rx) - 1;
            int iy1 = Mathf.CeilToInt(cy + ry) - 1;
            float rx2 = rx * rx, ry2 = ry * ry;
            for (int y = iy0; y <= iy1; y++)
            {
                float fy = y + 0.5f - cy;
                for (int x = ix0; x <= ix1; x++)
                {
                    float fx = x + 0.5f - cx;
                    if ((fx * fx) / rx2 + (fy * fy) / ry2 <= 1f)
                        Set(x, y, sampler(x + 0.5f, y + 0.5f));
                }
            }
        }

        public void FillPolygon(Vector2[] pts, Color c)
        {
            FillPolygon(pts, (x, y) => c);
        }

        public void FillPolygon(Vector2[] pts, ColorSampler sampler)
        {
            if (pts == null || pts.Length < 3) return;
            float minY = float.MaxValue, maxY = float.MinValue;
            for (int i = 0; i < pts.Length; i++)
            {
                if (pts[i].y < minY) minY = pts[i].y;
                if (pts[i].y > maxY) maxY = pts[i].y;
            }
            int iy0 = Mathf.FloorToInt(minY);
            int iy1 = Mathf.CeilToInt(maxY) - 1;
            var xs = new System.Collections.Generic.List<float>(pts.Length);
            for (int y = iy0; y <= iy1; y++)
            {
                float py = y + 0.5f;
                xs.Clear();
                for (int i = 0; i < pts.Length; i++)
                {
                    Vector2 a = pts[i];
                    Vector2 b = pts[(i + 1) % pts.Length];
                    if ((a.y <= py && b.y > py) || (b.y <= py && a.y > py))
                    {
                        float t = (py - a.y) / (b.y - a.y);
                        xs.Add(a.x + t * (b.x - a.x));
                    }
                }
                if (xs.Count < 2) continue;
                xs.Sort();
                for (int i = 0; i + 1 < xs.Count; i += 2)
                {
                    int ix0 = Mathf.FloorToInt(xs[i]);
                    int ix1 = Mathf.CeilToInt(xs[i + 1]) - 1;
                    for (int x = ix0; x <= ix1; x++)
                        Set(x, y, sampler(x + 0.5f, y + 0.5f));
                }
            }
        }

        // Rounded-rect polygon (top-left origin, y down), for bumpers / beds.
        public void RoundRect(float x, float y, float w, float h, float r, Color c)
        {
            RoundRect(x, y, w, h, r, (px, py) => c);
        }

        public void RoundRect(float x, float y, float w, float h, float r, ColorSampler sampler)
        {
            r = Mathf.Min(r, Mathf.Abs(w) / 2f, Mathf.Abs(h) / 2f);
            // Four corner centres, in clockwise order starting top-left.
            Vector2 c00 = new Vector2(x + r, y + r);
            Vector2 c10 = new Vector2(x + w - r, y + r);
            Vector2 c11 = new Vector2(x + w - r, y + h - r);
            Vector2 c01 = new Vector2(x + r, y + h - r);

            var poly = new System.Collections.Generic.List<Vector2>();
            const int seg = 6;
            // top edge left -> right
            poly.Add(new Vector2(x + r, y));
            for (int i = 1; i < seg; i++) poly.Add(new Vector2(x + r + (w - 2 * r) * i / (float)(seg - 1), y));
            // top-right arc
            Arc(poly, c10, r, -Mathf.PI / 2, 0, seg);
            // right edge
            for (int i = 1; i < seg; i++) poly.Add(new Vector2(x + w, y + r + (h - 2 * r) * i / (float)(seg - 1)));
            // bottom-right arc
            Arc(poly, c11, r, 0, Mathf.PI / 2, seg);
            // bottom edge right -> left
            for (int i = 1; i < seg; i++) poly.Add(new Vector2(x + w - r - (w - 2 * r) * i / (float)(seg - 1), y + h));
            // bottom-left arc
            Arc(poly, c01, r, Mathf.PI / 2, Mathf.PI, seg);
            // left edge
            for (int i = 1; i < seg; i++) poly.Add(new Vector2(x, y + h - r - (h - 2 * r) * i / (float)(seg - 1)));
            // top-left arc
            Arc(poly, c00, r, Mathf.PI, Mathf.PI * 1.5f, seg);

            FillPolygon(poly.ToArray(), sampler);
        }

        private static void Arc(System.Collections.Generic.List<Vector2> poly, Vector2 center, float r, float a0, float a1, int seg)
        {
            for (int i = 0; i <= seg; i++)
            {
                float a = Mathf.Lerp(a0, a1, i / (float)seg);
                poly.Add(center + new Vector2(Mathf.Cos(a) * r, Mathf.Sin(a) * r));
            }
        }

        /// <summary>Thick polyline (used for kerbs, edge lines, center dashes).</summary>
        public void DrawThickLine(float x1, float y1, float x2, float y2, float thickness, Color c)
        {
            DrawThickLine(x1, y1, x2, y2, thickness, (x, y) => c);
        }

        public void DrawThickLine(float x1, float y1, float x2, float y2, float thickness, ColorSampler sampler)
        {
            float dx = x2 - x1, dy = y2 - y1;
            float len = Mathf.Sqrt(dx * dx + dy * dy);
            if (len < 0.001f) { FillEllipse(x1, y1, thickness / 2f, thickness / 2f, sampler); return; }
            int steps = Mathf.Max(1, Mathf.CeilToInt(len / 1.5f));
            float r = thickness / 2f;
            for (int i = 0; i <= steps; i++)
            {
                float t = i / (float)steps;
                FillEllipse(x1 + dx * t, y1 + dy * t, r, r, sampler);
            }
        }

        public void DrawDottedLine(Vector2[] path, float dash, float gap, float thickness, Color c, bool closed)
        {
            int n = path.Length;
            if (n < 2) return;
            float run = 0f;
            bool on = true;
            for (int i = 0; i < n; i++)
            {
                int j = (i + 1) % n;
                if (!closed && j == 0) break;
                Vector2 a = path[i], b = path[j];
                float segLen = Vector2.Distance(a, b);
                float dx = (b.x - a.x) / segLen, dy = (b.y - a.y) / segLen;
                float pos = 0f;
                while (pos < segLen)
                {
                    float remain = segLen - pos;
                    float step = on ? Mathf.Min(dash - (run % (dash + gap)), remain) : Mathf.Min(gap - (run % (dash + gap)), remain);
                    if (step <= 0) { on = !on; continue; }
                    float x1 = a.x + dx * pos, y1 = a.y + dy * pos;
                    float x2 = a.x + dx * (pos + step), y2 = a.y + dy * (pos + step);
                    if (on) DrawThickLine(x1, y1, x2, y2, thickness, c);
                    run += step;
                    pos += step;
                    on = !on;
                }
            }
        }

        public Texture2D End()
        {
            tex.SetPixels(buf);
            tex.Apply();
            return tex;
        }

        /// <summary>Composite a tiled colour buffer over a pixel rect with global alpha.</summary>
        public void OverlayTiled(Color[] tile, int tileW, int tileH, int px, int py, int pw, int ph, float alpha)
        {
            if (tileW <= 0 || tileH <= 0) return;
            int x0 = Mathf.Max(0, px), y0 = Mathf.Max(0, py);
            int x1 = Mathf.Min(W - 1, px + pw - 1), y1 = Mathf.Min(H - 1, py + ph - 1);
            for (int y = y0; y <= y1; y++)
            {
                int ty = ((y - py) % tileH + tileH) % tileH;
                for (int x = x0; x <= x1; x++)
                {
                    int tx = ((x - px) % tileW + tileW) % tileW;
                    Color c = tile[ty * tileW + tx];
                    Set(x, y, new Color(c.r, c.g, c.b, c.a * alpha));
                }
            }
        }
    }
}
