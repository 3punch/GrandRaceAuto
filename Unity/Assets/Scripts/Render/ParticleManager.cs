// =========================================================
// Grand Race Auto — ParticleManager
// Pooled 2D sprites for tyre smoke, drift sparks, nitro flames,
// off-road dust and wall-hit sparks, plus fading skid marks.
// Mirrors Render.spawnParticles / updateParticles in the original.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Render
{
    public enum PartKind { Smoke, Spark, Flame, Dust }

    public sealed class Particle
    {
        public PartKind kind;
        public float x, y, vx, vy, life, max, r;
        public Color color;
        public SpriteRenderer renderer;
    }

    public sealed class SkidMark
    {
        public float x, y, angle, life, w;
        public Color color;
        public SpriteRenderer renderer;
    }

    public sealed class ParticleManager : MonoBehaviour
    {
        public int maxParticles = 700;
        public int maxSkid = 900;
        public float quality = 1f;

        private readonly List<Particle> _particles = new List<Particle>();
        private readonly List<SkidMark> _skids = new List<SkidMark>();
        private readonly Stack<SpriteRenderer> _pool = new Stack<SpriteRenderer>();
        private Material _additive;
        private Sprite _smoke, _spark, _flame, _mark;

        void Awake()
        {
            _additive = new Material(Shader.Find("Universal Render Pipeline/Sprite") ?? Shader.Find("Sprite"));
            _additive.enableBlending = true;
            _additive.blendSrc = BlendFactor.SrcAlpha;
            _additive.blendDst = BlendFactor.One;
            _smoke = GlowFactory.Smoke();
            _spark = GlowFactory.Spark();
            _flame = GlowFactory.Smoke();
            _mark = GlowFactory.Mark();
        }

        private SpriteRenderer GetRenderer(bool additive)
        {
            SpriteRenderer r;
            if (_pool.Count > 0)
            {
                r = _pool.Pop();
            }
            else
            {
                var go = new GameObject("particle");
                go.transform.parent = transform;
                r = go.AddComponent<SpriteRenderer>();
            }
            r.gameObject.SetActive(true);
            r.material = additive ? _additive : null;
            return r;
        }

        private void Release(SpriteRenderer r)
        {
            r.gameObject.SetActive(false);
            _pool.Push(r);
        }

        public void Reset()
        {
            foreach (var p in _particles) Release(p.renderer);
            foreach (var m in _skids) Release(m.renderer);
            _particles.Clear();
            _skids.Clear();
        }

        public void Spawn(CarState car, float dt, bool boosting, float drift, string color,
            bool offroad, int tier, float slide)
        {
            float cos = Mathf.Cos(car.angle), sin = Mathf.Sin(car.angle);
            float rx = car.x - cos * 20f, ry = car.y - sin * 20f;

            if (boosting)
            {
                Color[] pal = tier >= 3 ? new[] { new Color(1f, 0.9f, 0.64f, 1f), new Color(1f, 0.54f, 0.17f, 1f) }
                    : tier == 2 ? new[] { new Color(0.9f, 0.72f, 1f, 1f), new Color(0.6f, 0.29f, 1f, 1f) }
                    : new[] { new Color(0.73f, 0.97f, 1f, 1f), new Color(0.29f, 0.55f, 1f, 1f) };
                int n = Mathf.RoundToInt(2 * quality) + 1;
                for (int i = 0; i < n; i++)
                {
                    var p = new Particle
                    {
                        kind = PartKind.Flame,
                        x = car.x - cos * 26f, y = car.y - sin * 26f,
                        vx = -cos * (80f + Random.Range(0f, 120f)) + Random.Range(-30f, 30f),
                        vy = -sin * (80f + Random.Range(0f, 120f)) + Random.Range(-30f, 30f),
                        life = 0.34f, max = 0.34f, r = 4f + Random.Range(0f, 5f),
                        color = Random.Range(0f, 1f) > 0.4f ? pal[0] : pal[1],
                    };
                    p.renderer = GetRenderer(true);
                    p.renderer.sprite = _flame;
                    _particles.Add(p);
                }
            }

            if (slide > 120f && Random.Range(0f, 1f) < 0.42f * quality)
            {
                int side = Random.Range(0, 2) > 0 ? 1 : -1;
                var p = new Particle
                {
                    kind = PartKind.Spark,
                    x = rx - sin * 11f * side, y = ry + cos * 11f * side,
                    vx = -cos * 40f - sin * 70f * side + Random.Range(-25f, 25f),
                    vy = -sin * 40f + cos * 70f * side + Random.Range(-25f, 25f),
                    life = 0.26f, max = 0.26f, r = 1.6f + Random.Range(0f, 1.7f),
                    color = Random.Range(0f, 1f) > 0.45f ? new Color(1f, 0.82f, 0.48f, 1f) : new Color(1f, 0.6f, 0.24f, 1f),
                };
                p.renderer = GetRenderer(true);
                p.renderer.sprite = _spark;
                _particles.Add(p);
            }

            if (drift > 0.75f)
            {
                if (Random.Range(0f, 1f) < 0.85f * quality)
                {
                    var p = new Particle
                    {
                        kind = PartKind.Smoke,
                        x = rx + Random.Range(-7f, 7f), y = ry + Random.Range(-7f, 7f),
                        vx = Random.Range(-27f, 27f), vy = Random.Range(-27f, 27f),
                        life = 0.8f, max = 0.8f, r = 6f + Random.Range(0f, 10f),
                        color = new Color(0.89f, 0.89f, 0.93f, 0.5f),
                    };
                    p.renderer = GetRenderer(false);
                    p.renderer.sprite = _smoke;
                    _particles.Add(p);
                }
                if (Random.Range(0f, 1f) < 0.95f && _skids.Count < maxSkid)
                {
                    var m = new SkidMark
                    {
                        x = rx, y = ry, angle = car.angle, life = 2.6f, w = 8.5f,
                        color = ColorUtil.Parse(color),
                    };
                    m.renderer = GetRenderer(false);
                    m.renderer.sprite = _mark;
                    _skids.Add(m);
                }
            }

            if (offroad && Mathf.Sqrt(car.vx * car.vx + car.vy * car.vy) > 90f && Random.Range(0f, 1f) < 0.75f * quality)
            {
                var p = new Particle
                {
                    kind = PartKind.Dust,
                    x = rx + Random.Range(-9f, 9f), y = ry + Random.Range(-9f, 9f),
                    vx = -cos * 60f + Random.Range(-45f, 45f), vy = -sin * 60f + Random.Range(-45f, 45f),
                    life = 0.7f, max = 0.7f, r = 4f + Random.Range(0f, 8f),
                    color = new Color(0.77f, 0.64f, 0.46f, 0.5f),
                };
                p.renderer = GetRenderer(false);
                p.renderer.sprite = _smoke;
                _particles.Add(p);
            }

            if (car.bump > 0.25f && Random.Range(0f, 1f) < 0.8f)
            {
                for (int i = 0; i < 6; i++)
                {
                    float a = Random.Range(0f, Mathf.PI * 2f);
                    var p = new Particle
                    {
                        kind = PartKind.Spark,
                        x = car.x + cos * 14f, y = car.y + sin * 14f,
                        vx = Mathf.Cos(a) * (90f + Random.Range(0f, 220f)),
                        vy = Mathf.Sin(a) * (90f + Random.Range(0f, 220f)),
                        life = 0.28f, max = 0.28f, r = 1.6f + Random.Range(0f, 1.8f),
                        color = Random.Range(0f, 1f) > 0.5f ? new Color(1f, 0.88f, 0.54f, 1f) : new Color(1f, 0.62f, 0.26f, 1f),
                    };
                    p.renderer = GetRenderer(true);
                    p.renderer.sprite = _spark;
                    _particles.Add(p);
                }
            }
        }

        void Update()
        {
            float dt = Time.deltaTime;
            for (int i = _particles.Count - 1; i >= 0; i--)
            {
                Particle p = _particles[i];
                p.life -= dt;
                if (p.life <= 0)
                {
                    Release(p.renderer);
                    _particles.RemoveAt(i);
                    continue;
                }
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                float drag = p.kind == PartKind.Spark ? 0.90f : 0.955f;
                p.vx *= drag; p.vy *= drag;
                if (p.kind == PartKind.Smoke || p.kind == PartKind.Dust) p.r += dt * 26f;
                if (p.kind == PartKind.Spark) p.vy += 220f * dt;

                float a = Mathf.Clamp01(p.life / p.max);
                p.renderer.transform.position = new Vector3(p.x, p.y, 2f);
                p.renderer.color = p.color;
                p.renderer.transform.localScale = new Vector3(p.r * 2f, p.r * 2f, 1f);
            }
            for (int i = _skids.Count - 1; i >= 0; i--)
            {
                SkidMark m = _skids[i];
                m.life -= dt;
                if (m.life <= 0)
                {
                    Release(m.renderer);
                    _skids.RemoveAt(i);
                    continue;
                }
                m.renderer.transform.position = new Vector3(m.x, m.y, 1f);
                m.renderer.transform.rotation = Quaternion.Euler(0f, 0f, -m.angle * Mathf.Rad2Deg);
                m.renderer.color = m.color;
                float a = Mathf.Clamp01(m.life / 2.6f) * 0.7f;
                m.renderer.color = new Color(m.color.r, m.color.g, m.color.b, a);
                m.renderer.transform.localScale = new Vector3(m.w, m.w * 0.5f, 1f);
            }
        }
    }
}
