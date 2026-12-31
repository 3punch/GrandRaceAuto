// =========================================================
// Grand Race Auto — glow sprite factory
// Builds soft radial-gradient sprites used for nitro flames, brake
// glow, headlight pools and the player underglow. Tinted per use.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Util;

namespace GrandRaceAuto.Render
{
    public static class GlowFactory
    {
        private static Sprite _radial;

        public static Sprite Radial()
        {
            if (_radial != null) return _radial;
            int size = 128;
            var p = new TexturePainter(size, size, Color.clear);
            p.FillEllipse(size / 2f, size / 2f, size / 2f, size / 2f,
                p.Radial(new Vector2(size / 2f, size / 2f), 1f, size / 2f,
                    Color.white, new Color(1, 1, 1, 0.55f), new Color(1, 1, 1, 0f)));
            Texture2D t = p.End();
            _radial = Sprite.Create(t, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f);
            return _radial;
        }

        // Warm headlight glow (radial, tinted warm).
        public static Sprite Headlight()
        {
            int size = 160;
            var p = new TexturePainter(size, size, Color.clear);
            p.FillEllipse(size / 2f, size / 2f, size / 2f, size / 2f,
                p.Radial(new Vector2(size / 2f, size / 2f), 1f, size / 2f,
                    new Color(1f, 0.96f, 0.78f, 1f),
                    new Color(1f, 0.94f, 0.71f, 0.5f),
                    new Color(1f, 0.94f, 0.71f, 0f)));
            Texture2D t = p.End();
            return Sprite.Create(t, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f);
        }

        private static Sprite _smoke, _spark, _mark;

        public static Sprite Smoke()
        {
            if (_smoke != null) return _smoke;
            int size = 96;
            var p = new TexturePainter(size, size, Color.clear);
            p.FillEllipse(size / 2f, size / 2f, size / 2f, size / 2f,
                p.Radial(new Vector2(size / 2f, size / 2f), 1f, size / 2f,
                    Color.white, new Color(1, 1, 1, 0.5f), new Color(1, 1, 1, 0f)));
            Texture2D t = p.End();
            _smoke = Sprite.Create(t, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f);
            return _smoke;
        }

        public static Sprite Spark()
        {
            if (_spark != null) return _spark;
            int size = 32;
            var p = new TexturePainter(size, size, Color.clear);
            p.FillEllipse(size / 2f, size / 2f, size / 2f, size / 2f,
                p.Radial(new Vector2(size / 2f, size / 2f), 1f, size / 2f,
                    Color.white, new Color(1, 1, 1, 0.6f), new Color(1, 1, 1, 0f)));
            Texture2D t = p.End();
            _spark = Sprite.Create(t, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f);
            return _spark;
        }

        public static Sprite Mark()
        {
            if (_mark != null) return _mark;
            int size = 32;
            var p = new TexturePainter(size, size, Color.clear);
            p.FillRect(2, 2, size - 4, size - 4, new Color(6f / 255f, 6f / 255f, 11f / 255f, 0.9f));
            Texture2D t = p.End();
            _mark = Sprite.Create(t, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f), 100f);
            return _mark;
        }
    }
}
