// =========================================================
// Grand Race Auto — RoomNetwork
// Host-authoritative room + race state. Holds the live race
// snapshot (NetworkVariable) that clients read to interpolate, and
// room metadata (code, track, laps, state) for the lobby.
// =========================================================
using UnityEngine;
using Unity.Netcode;
using GrandRaceAuto.Net;

namespace GrandRaceAuto.Net
{
    public sealed class RoomNetwork : MonoBehaviour
    {
        public NetworkVariable<RaceSnapshot> snapshot = new NetworkVariable<RaceSnapshot>();
        public NetworkVariable<string> roomCode = new NetworkVariable<string>("-----");
        public NetworkVariable<int> trackIndex = new NetworkVariable<int>(0);
        public NetworkVariable<int> laps = new NetworkVariable<int>(3);
        public NetworkVariable<int> state = new NetworkVariable<int>(0);
        public NetworkVariable<int> playerCount = new NetworkVariable<int>(0);
    }
}
