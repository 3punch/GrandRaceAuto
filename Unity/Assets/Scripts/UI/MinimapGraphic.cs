// =========================================================
// Grand Race Auto — MinimapGraphic
// A UI Graphic that draws the track outline, start line and every
// car (with a heading cone for the local player) onto the HUD
// canvas. Refreshed each frame by HudManager.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.UI
{
    public sealed class MinimapGraphic : Graphic
    {
        public Track track;
        public List<MinimapCar> cars = new List<MinimapCar>();
        public int myId = -1;

        public struct MinimapCar
        {
            public int id;
            public float x, y, angle;
            public string color;
        }

        public void Refresh() { SetAllDirty(); }

        protected override void OnPopulateMesh(VertexHelper vh)
        {
            vh.Clear();
            if (track == null) return;

            Rect rect = rectTransform.rect;
            // bounds of the track
            float minX = float.MaxValue, minY = float.MaxValue, maxX = -float.MaxValue, maxY = -float.MaxValue;
            for (int i = 0; i < track.samples.Length; i++)
            {
                TrackSample s = track.samples[i];
                if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
                if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y;
            }
            float pad = 22f;
            float sx = (rect.width - pad * 2) / (maxX - minX);
            float sy = (rect.height - pad * 2) / (maxY - minY);
            float s = Mathf.Min(sx, sy);
            float ox = rect.width / 2 - (minX + (maxX - minX) / 2) * s;
            float oy = rect.height / 2 - (minY + (maxY - minY) / 2) * s;
            System.Func<float, float, Vector2> map = (x, y) => new Vector2(x * s + ox, rect.height - (y * s + oy));

            // track outline (two strokes: dark + glow)
            AddPolyline(vh, map, 6.5f, new Color(10f / 255f, 14f / 255f, 26f / 255f, 0.95f));
            AddPolyline(vh, map, 3.4f, new Color(150f / 255f, 190f / 255f, 1f, 0.85f));
            AddPolyline(vh, map, 1.4f, new Color(120f / 255f, 220f / 255f, 1f, 0.35f));

            // start line
            TrackPoint p0 = track.PointAt(0);
            AddDot(vh, map, p0.x, p0.y, 2.8f, Color.white);

            // cars
            foreach (var c in cars)
            {
                Vector2 p = map(c.x, c.y);
                Color col = ColorUtil.Parse(c.color);
                if (c.id == myId)
                {
                    // heading cone
                    AddCone(vh, p, c.angle, 26f, new Color(45f / 255f, 224f / 255f, 1f, 0.4f));
                    AddDot(vh, p, 4.4f, col);
                    AddRing(vh, p, 6.2f, new Color(1, 1, 1, 0.9f));
                }
                else
                {
                    AddDot(vh, p, 3.1f, col);
                }
            }
        }

        private void AddPolyline(VertexHelper vh, System.Func<float, float, Vector2> map, float w, Color c)
        {
            int n = track.samples.Length;
            for (int i = 0; i < n; i++)
            {
                Vector2 a = map(track.samples[i].x, track.samples[i].y);
                Vector2 b = map(track.samples[(i + 1) % n].x, track.samples[(i + 1) % n].y);
                AddSegment(vh, a, b, w, c);
            }
        }

        private static void AddSegment(VertexHelper vh, Vector2 a, Vector2 b, float w, Color c)
        {
            float dx = b.x - a.x, dy = b.y - a.y;
            float len = Mathf.Sqrt(dx * dx + dy * dy);
            if (len < 0.0001f) return;
            float nx = -dy / len * w * 0.5f, ny = dx / len * w * 0.5f;
            AddQuad(vh, a.x - nx, a.y - ny, b.x - nx, b.y - ny, b.x + nx, b.y + ny, a.x + nx, a.y + ny, c);
        }

        private static void AddQuad(VertexHelper vh, float x0, float y0, float x1, float y1, float x2, float y2, float x3, float y3, Color c)
        {
            int id0 = vh.currentVertexCount;
            vh.AddVert(new Vector3(x0, y0, 0), c, new Vector2(0, 0));
            vh.AddVert(new Vector3(x1, y1, 0), c, new Vector2(1, 0));
            vh.AddVert(new Vector3(x2, y2, 0), c, new Vector2(1, 1));
            vh.AddVert(new Vector3(x3, y3, 0), c, new Vector2(0, 1));
            vh.AddTriangle(id0, id0 + 1, id0 + 2);
            vh.AddTriangle(id0, id0 + 2, id0 + 3);
        }

        private static void AddDot(VertexHelper vh, Vector2 p, float r, Color c)
        {
            AddQuad(vh, p.x - r, p.y, p.x, p.y - r, p.x + r, p.y, p.x, p.y + r, c);
        }

        private static void AddRing(VertexHelper vh, Vector2 p, float r, Color c)
        {
            const int seg = 16;
            for (int i = 0; i < seg; i++)
            {
                float a0 = i / (float)seg * Mathf.PI * 2, a1 = (i + 1) / (float)seg * Mathf.PI * 2;
                AddQuad(vh,
                    p.x + Mathf.Cos(a0) * r, p.y + Mathf.Sin(a0) * r,
                    p.x + Mathf.Cos(a1) * r, p.y + Mathf.Sin(a1) * r,
                    p.x + Mathf.Cos(a1) * (r * 0.7f), p.y + Mathf.Sin(a1) * (r * 0.7f),
                    p.x + Mathf.Cos(a0) * (r * 0.7f), p.y + Mathf.Sin(a0) * (r * 0.7f), c);
            }
        }

        private static void AddCone(VertexHelper vh, Vector2 p, float angle, float len, Color c)
        {
            float half = 0.35f;
            Vector2 tip = p + new Vector2(Mathf.Cos(angle) * len, Mathf.Sin(angle) * len);
            Vector2 baseL = p + new Vector2(Mathf.Cos(angle - half) * 5f, Mathf.Sin(angle - half) * 5f);
            Vector2 baseR = p + new Vector2(Mathf.Cos(angle + half) * 5f, Mathf.Sin(angle + half) * 5f);
            int id0 = vh.currentVertexCount;
            vh.AddVert(new Vector3(tip.x, tip.y, 0), c, new Vector2(0.5f, 1f));
            vh.AddVert(new Vector3(baseL.x, baseL.y, 0), c, new Vector2(0f, 0f));
            vh.AddVert(new Vector3(baseR.x, baseR.y, 0), c, new Vector2(1f, 0f));
            vh.AddTriangle(id0, id0 + 1, id0 + 2);
        }
    }
}
