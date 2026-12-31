// =========================================================
// Grand Race Auto — WorldCanvas
// Wraps TexturePainter with a world->pixel transform and a local
// transform stack (translate/rotate) so track art, the start line,
// grid slots and billboards can be drawn in local coordinates.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using GrandRaceAuto.Util;

namespace GrandRaceAuto.Render
{
    public sealed class WorldCanvas
    {
        private readonly TexturePainter p;
        private readonly float scale, minX, minY;
        private Matrix4x4 local = Matrix4x4.identity;
        private readonly Stack<Matrix4x4> stack = new Stack<Matrix4x4>();

        public string LineJoin { get; set; } = "round";
        public string LineCap { get; set; } = "round";

        public WorldCanvas(int tw, int th, float scale, float minX, float minY)
        {
            p = new TexturePainter(tw, th, Color.clear);
            this.scale = scale;
            this.minX = minX;
            this.minY = minY;
        }

        public Texture2D End() { return p.End(); }

        // ---- transform helpers ----
        private Vector2 ToPixelWorld(float x, float y)
        {
            Vector3 w = local.MultiplyPoint(new Vector3(x, y, 0f));
            return new Vector2((w.x - minX) * scale, (w.y - minY) * scale);
        }

        private Vector2 ToPixelWorld(Vector2 v) { return ToPixelWorld(v.x, v.y); }

        public void SaveTransform() { stack.Push(local); }
        public void RestoreTransform() { if (stack.Count > 0) local = stack.Pop(); }

        public void Translate(float x, float y)
        {
            local = Matrix4x4.Translate(new Vector3(x, y, 0f)) * local;
        }
        public void Rotate(float angle)
        {
            local = Matrix4x4.Rotate(angle) * local;
        }
        public void TranslateRotate(float x, float y, float angle)
        {
            local = Matrix4x4.Translate(new Vector3(x, y, 0f)) * Matrix4x4.Rotate(angle) * local;
        }
        public void RotateLocal(float angle) { local = Matrix4x4.Rotate(angle) * local; }

        // ---- world-space drawing (no local transform) ----
        public void FillRect(float x, float y, float w, float h, Color c)
        {
            Vector2 a = ToPixelWorld(x, y), b = ToPixelWorld(x + w, y + h);
            p.FillRect(a.x, a.y, b.x, b.y, c);
        }
        public void FillRect(float x, float y, float w, float h, ColorSampler sampler)
        {
            Vector2 a = ToPixelWorld(x, y), b = ToPixelWorld(x + w, y + h);
            p.FillRect(a.x, a.y, b.x, b.y, sampler);
        }
        public void FillEllipse(float cx, float cy, float rx, float ry, Color c)
        {
            Vector2 p = ToPixelWorld(cx, cy);
            p.FillEllipse(p.x, p.y, rx * scale, ry * scale, c);
        }
        public void FillEllipse(float cx, float cy, float rx, float ry, ColorSampler sampler)
        {
            Vector2 p = ToPixelWorld(cx, cy);
            p.FillEllipse(p.x, p.y, rx * scale, ry * scale, sampler);
        }
        public void FillPolygon(Vector2[] pts, Color c)
        {
            p.FillPolygon(ToPixel(pts), c);
        }
        public void FillPolygon(Vector2[] pts, ColorSampler sampler)
        {
            p.FillPolygon(ToPixel(pts), sampler);
        }
        public void DrawThickLine(float x1, float y1, float x2, float y2, float th, Color c)
        {
            Vector2 a = ToPixelWorld(x1, y1), b = ToPixelWorld(x2, y2);
            p.DrawThickLine(a.x, a.y, b.x, b.y, th * scale, c);
        }
        public void DrawThickLine(Vector2 a, Vector2 b, float th, Color c)
        {
            Vector2 pa = ToPixelWorld(a), pb = ToPixelWorld(b);
            p.DrawThickLine(pa.x, pa.y, pb.x, pb.y, th * scale, c);
        }
        public void StrokePolyline(List<Vector2> path, float thickness, Color c)
        {
            for (int i = 0; i + 1 < path.Count; i++) DrawThickLine(path[i], path[i + 1], thickness, c);
        }
        public void StrokePath(List<Vector2> path, float thickness, Color c, bool closed = true)
        {
            for (int i = 0; i + 1 < path.Count; i++) DrawThickLine(path[i], path[i + 1], thickness, c);
            if (closed && path.Count > 2) DrawThickLine(path[path.Count - 1], path[0], thickness, c);
        }
        public void StrokePath(List<Vector2> path, float thickness, Color c, float dash, float gap, bool closed = true)
        {
            p.DrawDottedLine(ToPixel(path), dash * scale, gap * scale, thickness * scale, c, closed);
        }
        public void StrokeRect(float x, float y, float w, float h, float th, Color c)
        {
            DrawThickLine(x, y, x + w, y, th, c);
            DrawThickLine(x + w, y, x + w, y + h, th, c);
            DrawThickLine(x + w, y + h, x, y + h, th, c);
            DrawThickLine(x, y + h, x, y, th, c);
        }
        public void OverlayTile(Texture2D tile, float x, float y, float w, float h, float alpha)
        {
            Color[] cols = tile.GetPixels();
            Vector2 a = ToPixelWorld(x, y);
            p.OverlayTiled(cols, tile.width, tile.height,
                Mathf.FloorToInt(a.x), Mathf.FloorToInt(a.y),
                Mathf.CeilToInt((ToPixelWorld(x + w, y + h).x - a.x)),
                Mathf.CeilToInt((ToPixelWorld(x, y + h).y - a.y)), alpha);
        }

        // ---- local-space drawing (applies local transform) ----
        public void FillRectLocal(float x, float y, float w, float h, Color c)
        {
            Vector2 a = ToPixelWorld(x, y), b = ToPixelWorld(x + w, y + h);
            p.FillRect(a.x, a.y, b.x, b.y, c);
        }
        public void FillPolygonLocal(Vector2[] pts, Color c) { p.FillPolygon(ToPixelLocal(pts), c); }
        public void FillPolygonLocal(Vector2[] pts, ColorSampler sampler) { p.FillPolygon(ToPixelLocal(pts), sampler); }
        public void FillEllipseLocal(float cx, float cy, float rx, float ry, Color c)
        {
            Vector2 p = ToPixelWorld(cx, cy);
            p.FillEllipse(p.x, p.y, rx * scale, ry * scale, c);
        }
        public void FillEllipseLocal(float cx, float cy, float rx, float ry, ColorSampler sampler)
        {
            Vector2 p = ToPixelWorld(cx, cy);
            p.FillEllipse(p.x, p.y, rx * scale, ry * scale, sampler);
        }
        public void DrawThickLineLocal(float x1, float y1, float x2, float y2, float th, Color c)
        {
            Vector2 a = ToPixelWorld(x1, y1), b = ToPixelWorld(x2, y2);
            p.DrawThickLine(a.x, a.y, b.x, b.y, th * scale, c);
        }
        public void StrokeRectLocal(float x, float y, float w, float h, float th, Color c)
        {
            DrawThickLineLocal(x, y, x + w, y, th, c);
            DrawThickLineLocal(x + w, y, x + w, y + h, th, c);
            DrawThickLineLocal(x + w, y + h, x, y + h, th, c);
            DrawThickLineLocal(x, y + h, x, y, th, c);
        }

        private Vector2[] ToPixel(Vector2[] pts)
        {
            var o = new Vector2[pts.Length];
            for (int i = 0; i < pts.Length; i++) o[i] = ToPixelWorld(pts[i]);
            return o;
        }
        private Vector2[] ToPixelLocal(Vector2[] pts)
        {
            var o = new Vector2[pts.Length];
            for (int i = 0; i < pts.Length; i++) o[i] = ToPixelWorld(pts[i]);
            return o;
        }
    }
}
