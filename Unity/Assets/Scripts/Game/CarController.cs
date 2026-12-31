// =========================================================
// Grand Race Auto — CarController
// Per-car agent: holds the authoritative/predicted CarState, the
// visual, and applies physics. The host steps every car; clients
// step their own car locally (prediction) and reconcile.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;
using GrandRaceAuto.Render;

namespace GrandRaceAuto.Game
{
    public sealed class CarController : MonoBehaviour
    {
        public int modelId;
        public string color = "#ff3b3b";
        public string name = "Racer";
        public bool isLocalPlayer;
        public ulong netId;
        public bool isRemote;   // render-only (client interpolation, no physics)

        public CarState car;
        public CarVisual visual;
        public SkillChain skill;

        public void Setup(Track track, float s, float lateral, Track def)
        {
            car = CarState.NewCar(track, s, lateral, color);
            car.carId = modelId;
            visual = GetComponent<CarVisual>();
            visual.Setup(modelId, color);
            if (skill == null)
            {
                skill = gameObject.AddComponent<SkillChain>();
                skill.Init();
                skill.OnDriftPopup = (html, chain) => SkillChainHook.OnDrift?.Invoke(html, chain);
            }
        }

        public void ChangeCar(int newModel, string newColor)
        {
            modelId = newModel;
            color = newColor;
            if (visual != null) visual.ChangeCar(newModel, newColor);
            if (car != null) car.color = newColor;
        }

        /// <summary>Run one physics step (prediction on client, authority on host).</summary>
        public CarStepResult Step(CarInput input, Track track, float dt)
        {
            return CarPhysics.StepCar(car, input, track, dt);
        }

        public void UpdateVisual(Track track, bool night)
        {
            bool brake = car.ForwardSpeed < -15f;
            float boostGlow = car.boostActive ? Mathf.Max(car.boostPunch, car.nitro > 0.03f ? 0.6f : 0f) : 0f;
            visual.UpdateVisual(car, night, isLocalPlayer, brake, boostGlow, car.boostTier, car.boostPunch);
        }
    }
}
