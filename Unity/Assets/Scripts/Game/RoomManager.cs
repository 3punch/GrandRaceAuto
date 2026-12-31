// =========================================================
// Grand Race Auto — RoomManager
// Host-side room lifecycle (code, admission by code, track/laps
// selection, race start) and client join. Mirrors server/game.js.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using GrandRaceAuto.Core;
using GrandRaceAuto.Net;
using GrandRaceAuto.Game;

namespace GrandRaceAuto.Game
{
    public sealed class RoomManager : MonoBehaviour
    {
        private const string CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

        public GRNetManager net;
        public RoomNetwork roomNet;
        public RaceController race;
        public GameManager game;

        public string Code { get { return roomNet != null ? roomNet.roomCode.Value : ""; } }
        public int TrackIndex { get { return roomNet != null ? roomNet.trackIndex.Value : 0; } }
        public int Laps { get { return roomNet != null ? roomNet.laps.Value : 3; } }
        public int State { get { return roomNet != null ? roomNet.state.Value : 0; } }

        public event System.Action OnRoomChanged;
        public event System.Action OnRaceStarted;
        public event System.Action OnRaceFinished;

        private bool _admittedCodeSet;

        // ---- host ----
        public string CreateRoom(int trackIndex, int laps)
        {
            string code;
            do { code = MakeCode(); } while (code == "");
            roomNet.roomCode.Value = code;
            roomNet.trackIndex.Value = trackIndex;
            roomNet.laps.Value = laps;
            roomNet.state.Value = (int)RaceState.Lobby;
            roomNet.playerCount.Value = net.GetPlayers().Count;
            OnRoomChanged?.Invoke();
            return code;
        }

        public void SetTrack(int trackIndex)
        {
            if (State != (int)RaceState.Lobby && State != (int)RaceState.Finished) return;
            roomNet.trackIndex.Value = trackIndex;
            OnRoomChanged?.Invoke();
        }

        public void SetLaps(int laps)
        {
            if (State != (int)RaceState.Lobby && State != (int)RaceState.Finished) return;
            roomNet.laps.Value = Mathf.Clamp(laps, 1, 8);
            OnRoomChanged?.Invoke();
        }

        /// <summary>Host starts the race: build the player list and launch the sim.</summary>
        public void StartRace()
        {
            if (State != (int)RaceState.Lobby) return;
            var players = net.GetPlayers();
            if (players.Count == 0) return;

            var list = new List<PlayerInfo>();
            foreach (var kv in players)
            {
                var pn = kv.Value;
                list.Add(new PlayerInfo
                {
                    netId = kv.Key,
                    name = string.IsNullOrEmpty(pn.name.Value) ? "Racer" : pn.name.Value,
                    color = string.IsNullOrEmpty(pn.color.Value) ? "#ff3b3b" : pn.color.Value,
                    carId = pn.carId.Value,
                    isLocal = kv.Key == net.MyId,
                });
            }
            TrackDef def = TrackDefs.All[Mathf.Clamp(roomNet.trackIndex.Value, 0, TrackDefs.All.Length - 1)];
            Track track = TrackKit.Build(def);
            race.StartRace(track, roomNet.laps.Value, list, true);
            roomNet.state.Value = (int)RaceState.Countdown;
            OnRaceStarted?.Invoke();
        }

        public void RestartToLobby()
        {
            race.Stop();
            roomNet.state.Value = (int)RaceState.Lobby;
            roomNet.playerCount.Value = net.GetPlayers().Count;
            OnRoomChanged?.Invoke();
        }

        // ---- client ----
        /// <summary>Client requests to join a room hosted at the given address.</summary>
        public void JoinRoom(string code, string hostAddress)
        {
            // code is submitted once the client is spawned (see GameManager)
            _admittedCodeSet = false;
            roomNet.roomCode.Value = code; // best-effort; client will set its own PlayerNetwork.roomCode
            net.StartClient();
        }

        public void SubmitProfile(string name, string color, int carId, string code)
        {
            if (!net.IsClient) return;
            foreach (var kv in net.GetPlayers())
            {
                if (kv.Key != net.MyId) continue;
                var pn = kv.Value;
                pn.name.Value = name;
                pn.color.Value = color;
                pn.carId.Value = carId;
                pn.roomCode.Value = code;
                pn.ready.Value = 1;
                break;
            }
        }

        // Admission check: a connected client is admitted only if its room code matches.
        public bool IsAdmitted(ulong id)
        {
            foreach (var kv in net.GetPlayers())
            {
                if (kv.Key != id) continue;
                return kv.Value.roomCode.Value == roomNet.roomCode.Value;
            }
            return false;
        }

        void Update()
        {
            if (!net.IsHost) return;
            roomNet.playerCount.Value = net.GetPlayers().Count;
            // auto-reset finished races to lobby
            if (State == (int)RaceState.Finished)
            {
                // RaceController calls OnRaceFinished; reset there.
            }
        }

        private static string MakeCode()
        {
            var s = new System.Text.StringBuilder(5);
            for (int i = 0; i < 5; i++) s.Append(CODE_CHARS[(int)(Random.Range(0f, 1f) * CODE_CHARS.Length)]);
            return s.ToString();
        }
    }
}
