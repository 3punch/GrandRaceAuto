// =========================================================
// Grand Race Auto — TrackThumbFactory
// Draws a small preview sprite of a track (outline + start dot) for
// the track-selection UI, mirroring Render.drawTrackThumb.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;
using GrandRaceAuto.Util;

namespace GrandRaceAuto.Render
{
    public static class TrackThumbFactory
    {
        private static readonly System.Collections.Generic.Dictionary<string, Sprite> Cache = new System.Collections.Generic.Dictionary<string, Sprite>();

        public static Sprite Get(Track track)
        {
            if (Cache.TryGetValue(track.def.id, out Sprite s) && s != null) return s;
            s = Build(track);
            Cache[track.def.id] = s;
            return s;
        }

        private static Sprite Build(Track track)
        {
            int w = 200, h = 160;
            var p = new TexturePainter(w, h, Color.clear);
            TrackTheme th = track.def.theme;

            // background
            p.FillRect(0, 0, w, h, p.Linear(new Vector2(0, 0), new Vector2(w, h),
                ColorUtil.Parse(th.grassAlt ?? th.grass), ColorUtil.Parse(th.grass), ColorUtil.Parse(th.bg)));
            // sun glow
            p.FillEllipse(w * 0.72f, h * 0.22f, w * 0.42f, w * 0.42f,
                p.Radial(new Vector2(w * 0.72f, h * 0.22f), 2f, w * 0.42f,
                    new Color(1f, 0.78f, 0.47f, 0.45f), new Color(1f, 0.78f, 0.47f, 0f)));

            // bounds
            float minX = float.MaxValue, minY = float.MaxValue, maxX = -float.MaxValue, maxY = -float.MaxValue;
            for (int i = 0; i < track.samples.Length; i++)
            {
                TrackSample s = track.samples[i];
                if (s.x < minX) minX = s.x; if (s.x > maxX) maxX = s.x;
                if (s.y < minY) minY = s.y; if (s.y > maxY) maxY = s.y;
            }
            float pad = 12f;
            float sx = (w - pad * 2) / (maxX - minX);
            float sy = (h - pad * 2) / (maxY - minY);
            float s = Mathf.Min(sx, sy);
            float ox = (w - (maxX - minX) * s) / 2f - minX * s;
            float oy = (h - (maxY - minY) * s) / 2f - minY * s;

            var path = new System.Collections.Generic.List<Vector2>();
            for (int i = 0; i < track.samples.Length; i += 3)
                path.Add(new Vector2(track.samples[i].x * s + ox, track.samples[i].y * s + oy));

            // outline strokes
            Stroke(p, path, Mathf.Max(8, track.halfWidth * 2 * s) + 3, new Color(0, 0, 0, 0.55f));
            Stroke(p, path, Mathf.Max(7, track.halfWidth * 2 * s), ColorUtil.Parse(th.road));
            Stroke(p, path, 1.4f, new Color(120f / 255f, 220f / 255f, 1f, 0.55f));

            // start dot
            TrackPoint p0 = track.PointAt(0);
            p.FillEllipse(p0.x * s + ox, p0.y * s + oy, 2.6f, 2.6f, Color.white);

            Texture2D t = p.End();
            return Sprite.Create(t, new Rect(0, 0, w, h), new Vector2(0.5f, 0.5f), 100f);
        }

        private static void Stroke(TexturePainter p, System.Collections.Generic.List<Vector2> path, float w, Color c)
        {
            for (int i = 0; i + 1 < path.Count; i++)
                p.DrawThickLine(path[i].x, path[i].y, path[i + 1].x, path[i + 1].y, w, c);
            // close
            if (path.Count > 2) p.DrawThickLine(path[path.Count - 1].x, path[path.Count - 1].y, path[0].x, path[0].y, w, c);
        }
    }
}
