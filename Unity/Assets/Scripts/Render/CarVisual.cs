// =========================================================
// Grand Race Auto — CarVisual
// Renders a CarState as a SpriteRenderer plus additive glow
// overlays (nitro flame, brake light, headlights, player
// underglow). Swaps the baked sprite when model/colour changes.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Render
{
    public sealed class CarVisual : MonoBehaviour
    {
        public SpriteRenderer carRenderer;
        public SpriteRenderer nitroRenderer;
        public SpriteRenderer brakeRenderer;
        public SpriteRenderer headlightRenderer;
        public SpriteRenderer underglowRenderer;

        private int _modelId = -1;
        private string _color = "#ffffff";
        private Material _additive;

        public void Setup(int modelId, string color)
        {
            _modelId = modelId;
            _color = color;
            carRenderer.sprite = CarSpriteFactory.Get(modelId, color);
            carRenderer.sortingOrder = 10;

            _additive = AdditiveMaterial();
            nitroRenderer.material = _additive;
            brakeRenderer.material = _additive;
            headlightRenderer.material = _additive;
            underglowRenderer.material = _additive;

            nitroRenderer.sprite = GlowFactory.Radial();
            brakeRenderer.sprite = GlowFactory.Radial();
            headlightRenderer.sprite = GlowFactory.Headlight();
            underglowRenderer.sprite = GlowFactory.Radial();

            nitroRenderer.enabled = false;
            brakeRenderer.enabled = false;
            headlightRenderer.enabled = false;
            underglowRenderer.enabled = false;
        }

        public void ChangeCar(int modelId, string color)
        {
            if (modelId == _modelId && color == _color) return;
            _modelId = modelId;
            _color = color;
            carRenderer.sprite = CarSpriteFactory.Get(modelId, color);
        }

        /// <summary>Sync the visual to a car state each frame.</summary>
        public void UpdateVisual(CarState car, bool night, bool isMine, bool brake, float boostGlow, int boostTier, float boostPunch)
        {
            transform.position = new Vector3(car.x, car.y, 0f);
            transform.rotation = Quaternion.Euler(0f, 0f, -car.angle * Mathf.Rad2Deg);

            // nitro flame (tier-coloured)
            if (boostGlow > 0.02f)
            {
                nitroRenderer.enabled = true;
                nitroRenderer.localPosition = new Vector3(-24f, 0f, 0f);
                float s = 10f + boostGlow * 14f;
                nitroRenderer.transform.localScale = new Vector3(s, s * 0.7f, 1f);
                nitroRenderer.color = TierColor(boostTier, boostGlow);
            }
            else nitroRenderer.enabled = false;

            // brake glow
            if (brake)
            {
                brakeRenderer.enabled = true;
                brakeRenderer.localPosition = new Vector3(-20f, 0f, 0f);
                brakeRenderer.transform.localScale = new Vector3(10f, 8f, 1f);
                brakeRenderer.color = new Color(1f, 0.25f, 0.25f, 0.9f);
            }
            else brakeRenderer.enabled = false;

            // headlights (night only)
            headlightRenderer.enabled = night;
            if (night)
            {
                headlightRenderer.localPosition = new Vector3(22f, 0f, 0f);
                headlightRenderer.transform.localScale = new Vector3(46f, 26f, 1f);
                headlightRenderer.color = new Color(1f, 0.96f, 0.78f, 0.85f);
            }

            // player underglow
            if (isMine)
            {
                underglowRenderer.enabled = true;
                underglowRenderer.localPosition = Vector3.zero;
                underglowRenderer.transform.localScale = new Vector3(60f, 40f, 1f);
                underglowRenderer.color = new Color(0.18f, 0.88f, 1f, 0.18f + boostPunch * 0.15f);
            }
            else underglowRenderer.enabled = false;
        }

        private static Color TierColor(int tier, float glow)
        {
            if (tier >= 3) return new Color(1f, 0.55f, 0.2f, glow);
            if (tier == 2) return new Color(0.85f, 0.35f, 1f, glow);
            return new Color(0.4f, 0.75f, 1f, glow);
        }

        private static Material AdditiveMaterial()
        {
            Shader sh = Shader.Find("Universal Render Pipeline/Sprite");
            if (sh == null) sh = Shader.Find("Sprite");
            var m = new Material(sh);
            m.enableBlending = true;
            m.blendSrc = BlendFactor.SrcAlpha;
            m.blendDst = BlendFactor.One;   // additive
            return m;
        }
    }
}
