// =========================================================
// Grand Race Auto — colour helpers
// Hex / rgba parsing + shading, used by the procedural painters.
// =========================================================
using UnityEngine;

namespace GrandRaceAuto.Util
{
    public static class ColorUtil
    {
        /// <summary>Parse "#rrggbb", "#rgb", "rgb(...)" / "rgba(...)".</summary>
        public static Color Parse(string s)
        {
            if (string.IsNullOrEmpty(s)) return Color.white;
            if (ColorUtility.TryParseHtmlString(s, out Color c)) return c;
            return Color.white;
        }

        /// <summary>Brighten/darken a colour by adding amt to each channel.</summary>
        public static Color Shade(string hex, float amt)
        {
            Color c = Parse(hex);
            return new Color(
                Clamp01(c.r + amt / 255f),
                Clamp01(c.g + amt / 255f),
                Clamp01(c.b + amt / 255f),
                c.a);
        }

        public static Color Shade(Color c, float amt)
        {
            return new Color(Clamp01(c.r + amt), Clamp01(c.g + amt), Clamp01(c.b + amt), c.a);
        }

        public static Color Lerp(Color a, Color b, float t)
        {
            return new Color(
                Mathf.Lerp(a.r, b.r, t),
                Mathf.Lerp(a.g, b.g, t),
                Mathf.Lerp(a.b, b.b, t),
                Mathf.Lerp(a.a, b.a, t));
        }

        public static float Clamp01(float v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    }
}
