// =========================================================
// Grand Race Auto — TrackBackground
// Places the baked world sprite so the whole track is rendered
// around the world origin. Rebuilt when the track changes.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Render
{
    public sealed class TrackBackground : MonoBehaviour
    {
        public SpriteRenderer worldRenderer;
        public Track track;

        public void Load(Track t)
        {
            track = t;
            BakedWorld world = WorldPainter.Get(t);
            worldRenderer.sprite = world.sprite;
            transform.position = new Vector3(world.minX + world.w * 0.5f, world.minY + world.h * 0.5f, -5f);
            transform.localScale = Vector3.one;
        }

        public void Clear() { if (worldRenderer != null) worldRenderer.sprite = null; }
    }
}
