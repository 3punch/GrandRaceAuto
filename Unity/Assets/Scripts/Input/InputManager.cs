// =========================================================
// Grand Race Auto — InputManager
// Aggregates keyboard + touch controls into a CarInput. Exposes
// SetTouch(action, bool) for the on-screen buttons.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Input
{
    public sealed class InputManager : MonoBehaviour
    {
        private readonly CarInput _input = new CarInput();

        public CarInput Current { get { return _input; } }

        void Update()
        {
            _input.up = Key(KeyCode.W) || Key(KeyCode.UpArrow) || Key(KeyCode.Z);
            _input.down = Key(KeyCode.S) || Key(KeyCode.DownArrow);
            _input.left = Key(KeyCode.A) || Key(KeyCode.LeftArrow) || Key(KeyCode.Q);
            _input.right = Key(KeyCode.D) || Key(KeyCode.RightArrow);
            _input.handbrake = Key(KeyCode.LeftShift) || Key(KeyCode.RightShift) || Key(KeyCode.B);
            _input.nitro = Key(KeyCode.Space) || Key(KeyCode.N);
        }

        public void SetTouch(string action, bool on)
        {
            switch (action)
            {
                case "up": _input.up = on; break;
                case "down": _input.down = on; break;
                case "left": _input.left = on; break;
                case "right": _input.right = on; break;
                case "handbrake": _input.handbrake = on; break;
                case "nitro": _input.nitro = on; break;
            }
        }

        public void Clear()
        {
            _input.up = _input.down = _input.left = _input.right = _input.handbrake = _input.nitro = false;
        }

        private static bool Key(KeyCode k) { return Input.GetKey(k); }
    }
}
