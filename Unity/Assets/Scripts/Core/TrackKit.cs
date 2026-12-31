// =========================================================
// Grand Race Auto — track geometry
// Port of shared/track.js. Builds a closed smooth circuit from a
// TrackDef (point-based Catmull-Rom or polar radial curve), with
// arc-length parameterisation, projection and curvature.
// =========================================================
using System.Collections.Generic;
using UnityEngine;

namespace GrandRaceAuto.Core
{
    public sealed class TrackSample
    {
        public float x, y;
        public float s;       // cumulative arc length
        public float len;     // segment length to next sample
        public float tx, ty;  // unit tangent
    }

    public sealed class TrackPoint
    {
        public float x, y;
        public float tx, ty;  // tangent
        public float nx, ny;  // left normal
        public float s;
    }

    public sealed class TrackProjection
    {
        public float s;       // arc length of closest point
        public float dist;    // world distance to centerline
        public float lat;     // signed lateral offset
        public float px, py;  // projected point
        public float tx, ty;
        public float nx, ny;
        public int index;
    }

    public sealed class Track
    {
        public readonly TrackDef def;
        public readonly float total;
        public readonly float halfWidth;
        public readonly TrackSample[] samples;

        private readonly int N;

        public Track(TrackDef def)
        {
            this.def = def;
            this.halfWidth = def.halfWidth;
            List<Vector2> dense = BuildDense(def);
            // relax polyline so no corner is sharper than a car can take
            int passes = def.radial != null ? 0 : 14;
            for (int p = 0; p < passes; p++)
            {
                var copy = new Vector2[dense.Count];
                for (int i = 0; i < dense.Count; i++) copy[i] = dense[i];
                for (int i = 0; i < dense.Count; i++)
                {
                    int n = dense.Count;
                    Vector2 a = copy[(i - 1 + n) % n];
                    Vector2 b = copy[i];
                    Vector2 c = copy[(i + 1) % n];
                    dense[i] = new Vector2(a.x * 0.25f + b.x * 0.5f + c.x * 0.25f,
                                            a.y * 0.25f + b.y * 0.5f + c.y * 0.25f);
                }
            }

            float running = 0f;
            samples = new TrackSample[dense.Count];
            for (int i = 0; i < dense.Count; i++)
            {
                int n = dense.Count;
                Vector2 a = dense[i];
                Vector2 b = dense[(i + 1) % n];
                float segLen = Mathf.Sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y));
                samples[i] = new TrackSample
                {
                    x = a.x, y = a.y, s = running, len = segLen,
                    tx = segLen > 0 ? (b.x - a.x) / segLen : 1f,
                    ty = segLen > 0 ? (b.y - a.y) / segLen : 0f,
                };
                running += segLen;
            }
            this.total = running;
            this.N = dense.Count;
        }

        private static List<Vector2> BuildDense(TrackDef def)
        {
            var dense = new List<Vector2>();
            float K = def.scale;

            if (def.radial != null)
            {
                int N = 1400;
                for (int i = 0; i < N; i++)
                {
                    float a = (i / (float)N) * Mathf.PI * 2f;
                    float r = def.radial.base;
                    foreach (var w in def.radial.waves)
                        r += w.amp * Mathf.Sin(w.freq * a + w.phase);
                    dense.Add(new Vector2((def.radial.cx + Mathf.Cos(a) * r) * K,
                                          (def.radial.cy + Mathf.Sin(a) * r) * K));
                }
            }
            else
            {
                var pts = CleanPoints(def.points);
                int n = pts.Count;
                for (int i = 0; i < n; i++)
                {
                    Vector2 p0 = pts[(i - 1 + n) % n];
                    Vector2 p1 = pts[i];
                    Vector2 p2 = pts[(i + 1) % n];
                    Vector2 p3 = pts[(i + 2) % n];
                    float segLen = Vector2.Distance(p2, p1);
                    int steps = Mathf.Clamp(Mathf.CeilToInt(segLen / 7f), 6, 70);
                    for (int s = 0; s < steps; s++)
                    {
                        float t = s / (float)steps;
                        Vector2 q = Catmull(p0, p1, p2, p3, t);
                        dense.Add(new Vector2(q.x * K, q.y * K));
                    }
                }
            }
            return dense;
        }

        private static List<Vector2> CleanPoints(List<Vector2> pts)
        {
            var outp = new List<Vector2>();
            foreach (var p in pts)
            {
                if (outp.Count == 0) { outp.Add(p); continue; }
                Vector2 q = outp[outp.Count - 1];
                if (Vector2.Distance(p, q) > 1f) outp.Add(p);
            }
            if (outp.Count > 3)
            {
                Vector2 a = outp[0], b = outp[outp.Count - 1];
                if (Vector2.Distance(a, b) < 1f) outp.RemoveAt(outp.Count - 1);
            }
            return outp;
        }

        private static Vector2 Catmull(Vector2 p0, Vector2 p1, Vector2 p2, Vector2 p3, float t)
        {
            float t2 = t * t, t3 = t2 * t;
            float x = 0.5f * ((2 * p1.x) + (-p0.x + p2.x) * t +
                (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
                (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
            float y = 0.5f * ((2 * p1.y) + (-p0.y + p2.y) * t +
                (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
                (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
            return new Vector2(x, y);
        }

        public float WrapS(float s)
        {
            s = s % total;
            if (s < 0) s += total;
            return s;
        }

        public float WrapDelta(float d)
        {
            d = d % total;
            if (d > total / 2f) d -= total;
            if (d < -total / 2f) d += total;
            return d;
        }

        private int IndexAt(float s)
        {
            s = WrapS(s);
            int lo = 0, hi = N - 1;
            while (lo < hi)
            {
                int mid = (lo + hi + 1) >> 1;
                if (samples[mid].s <= s) lo = mid; else hi = mid - 1;
            }
            return lo;
        }

        public TrackPoint PointAt(float s)
        {
            s = WrapS(s);
            int i = IndexAt(s);
            TrackSample a = samples[i];
            TrackSample b = samples[(i + 1) % N];
            float t = a.len > 0 ? (s - a.s) / a.len : 0f;
            return new TrackPoint
            {
                x = a.x + (b.x - a.x) * t,
                y = a.y + (b.y - a.y) * t,
                tx = a.tx, ty = a.ty,
                nx = -a.ty, ny = a.tx,
                s = s,
            };
        }

        public Vector2 TangentAt(float s)
        {
            int i = IndexAt(s);
            return new Vector2(samples[i].tx, samples[i].ty);
        }

        public float CurvatureAt(float s)
        {
            s = WrapS(s);
            float d = 90f;
            Vector2 a = TangentAt(s - d);
            Vector2 b = TangentAt(s + d);
            float cross = a.x * b.y - a.y * b.x;
            float dot = a.x * b.x + a.y * b.y;
            return Mathf.Atan2(cross, dot) / (2 * d);
        }

        // Brute-force projection of a world point onto the centerline.
        public TrackProjection Project(float x, float y)
        {
            float bestD2 = float.MaxValue;
            int bestI = 0;
            float bestT = 0;
            for (int i = 0; i < N; i++)
            {
                TrackSample a = samples[i];
                TrackSample b = samples[(i + 1) % N];
                float ex = b.x - a.x, ey = b.y - a.y;
                float L2 = ex * ex + ey * ey;
                float t = L2 > 0 ? ((x - a.x) * ex + (y - a.y) * ey) / L2 : 0f;
                if (t < 0) t = 0; else if (t > 1) t = 1;
                float px = a.x + ex * t, py = a.y + ey * t;
                float dx = x - px, dy = y - py;
                float d2 = dx * dx + dy * dy;
                if (d2 < bestD2) { bestD2 = d2; bestI = i; bestT = t; }
            }
            TrackSample a = samples[bestI];
            TrackSample b = samples[(bestI + 1) % N];
            float px = a.x + (b.x - a.x) * bestT;
            float py = a.y + (b.y - a.y) * bestT;
            float tx = a.tx, ty = a.ty;
            float tl = Mathf.Sqrt(tx * tx + ty * ty) || 1f;
            tx /= tl; ty /= tl;
            float nx = -ty, ny = tx;
            float lat = (x - px) * nx + (y - py) * ny;
            return new TrackProjection
            {
                s = WrapS(a.s + a.len * bestT),
                dist = Mathf.Sqrt(bestD2),
                lat = lat,
                px = px, py = py,
                tx = tx, ty = ty,
                nx = nx, ny = ny,
                index = bestI,
            };
        }
    }

    public static class TrackKit
    {
        public static Track Build(TrackDef def) { return new Track(def); }
    }
}
