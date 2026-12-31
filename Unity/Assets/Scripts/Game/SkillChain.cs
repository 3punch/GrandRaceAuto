// =========================================================
// Grand Race Auto — SkillChain
// Horizon-style drift skill chain: hold a slide to bank points,
// chain multiplies them, wall crashes reset the chain.
// Port of the skill logic in public/js/game.js.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Game
{
    public sealed class SkillChain : MonoBehaviour
    {
        public float score;
        public float best;
        public int bestChain = 1;
        public int chain = 1;
        public float chainTimer;
        public float driftTime;
        public float driftPeak;
        public float totalDrift;
        public int tier;
        private bool crashLatch;

        // callbacks for UI feedback
        public System.Action<string, int> OnDriftPopup;

        public void Init()
        {
            score = 0; best = 0; bestChain = 1; chain = 1; chainTimer = 0;
            driftTime = 0; driftPeak = 0; totalDrift = 0; tier = 0; crashLatch = false;
        }

        public void Update(CarState car, float speed, float vLat, float dt)
        {
            tier = car.boostTier;

            // drift scoring: hold a slide, bank it when the car straightens out
            if (vLat > 68f && speed > 165f && car.bump < 0.2f)
            {
                driftTime += dt;
                driftPeak = Mathf.Max(driftPeak, vLat);
            }
            else if (driftTime > 0f)
            {
                ScoreDrift(speed);
            }

            // chain upkeep / wall crashes break the combo
            if (car.bump > 0.2f)
            {
                if (!crashLatch)
                {
                    crashLatch = true;
                    if (chain > 1)
                    {
                        chain = 1;
                        chainTimer = 0;
                        OnDriftPopup?.Invoke("CHAIN LOST", 0);
                    }
                }
            }
            else if (car.bump < 0.04f)
            {
                crashLatch = false;
            }
            if (chainTimer > 0f)
            {
                chainTimer = Mathf.Max(0f, chainTimer - dt);
                if (chainTimer == 0f && chain > 1) chain = 1;
            }
        }

        private void ScoreDrift(float speed)
        {
            float t = driftTime;
            driftTime = 0f;
            if (t < 0.55f) { driftPeak = 0f; return; }
            float quality = Mathf.Min(1f, driftPeak / 260f);
            float pts = Mathf.RoundToInt((55f + speed * 0.30f) * t * (0.8f + quality * 0.9f));
            bool perfect = t > 1.35f && quality > 0.3f;
            if (perfect) pts = Mathf.RoundToInt(pts * 1.6f);
            chain = Mathf.Min(9, chain + 1);
            chainTimer = 4.5f;
            bestChain = Mathf.Max(bestChain, chain);
            float gain = pts * chain;
            score += gain;
            best = Mathf.Max(best, gain);
            totalDrift += t;
            driftPeak = 0f;
            OnDriftPopup?.Invoke(perfect ? "PERFECT DRIFT" : "DRIFT", chain);
        }
    }
}
