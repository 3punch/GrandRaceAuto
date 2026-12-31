// =========================================================
// Grand Race Auto — PlayerNetwork
// Attached to the player NetworkObject (PlayerPrefab). Carries the
// player's identity and a live input bitmask the host reads each
// tick. Owned by the client that spawned it.
// =========================================================
using UnityEngine;
using Unity.Netcode;

namespace GrandRaceAuto.Net
{
    public sealed class PlayerNetwork : MonoBehaviour
    {
        // bitmask: bit0 up, bit1 down, bit2 left, bit3 right, bit4 handbrake, bit5 nitro
        public NetworkVariable<byte> inputMask = new NetworkVariable<byte>(0);
        public NetworkVariable<int> seat = new NetworkVariable<int>(-1);
        public NetworkVariable<string> name = new NetworkVariable<string>("Racer");
        public NetworkVariable<string> color = new NetworkVariable<string>("#ff3b3b");
        public NetworkVariable<int> carId = new NetworkVariable<int>(0);
        public NetworkVariable<int> ready = new NetworkVariable<int>(0);
        public NetworkVariable<string> roomCode = new NetworkVariable<string>("");

        public bool IsHost { get { return NetworkManager.Singleton.IsServer; } }

        public void SetInput(bool up, bool down, bool left, bool right, bool handbrake, bool nitro)
        {
            byte m = 0;
            if (up) m |= 1;
            if (down) m |= 2;
            if (left) m |= 4;
            if (right) m |= 8;
            if (handbrake) m |= 16;
            if (nitro) m |= 32;
            inputMask.Value = m;
        }

        public static CarInput ToCarInput(byte m)
        {
            return new CarInput
            {
                up = (m & 1) != 0,
                down = (m & 2) != 0,
                left = (m & 4) != 0,
                right = (m & 8) != 0,
                handbrake = (m & 16) != 0,
                nitro = (m & 32) != 0,
            };
        }
    }
}
