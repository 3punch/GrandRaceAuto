// =========================================================
// Grand Race Auto — GRNetManager
// Thin wrapper over Unity Netcode for GameObjects. Manages host /
// client startup, the player prefab, connection events and pushes
// the local player's input into their PlayerNetwork each frame.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using Unity.Netcode;
using GrandRaceAuto.Input;

namespace GrandRaceAuto.Net
{
    public sealed class GRNetManager : MonoBehaviour
    {
        public GameObject playerPrefab;

        public bool IsHost { get { return NetworkManager.Singleton != null && NetworkManager.Singleton.IsServer; } }
        public bool IsClient { get { return NetworkManager.Singleton != null && NetworkManager.Singleton.IsClient; } }
        public ulong MyId { get { return NetworkManager.Singleton != null ? NetworkManager.Singleton.LocalClientId : 0UL; } }

        public event System.Action OnConnected;
        public event System.Action OnDisconnected;
        public event System.Action OnHostStarted;

        void Awake()
        {
            var nm = GetComponent<NetworkManager>();
            if (nm == null) nm = FindObjectOfType<NetworkManager>();
            if (nm != null)
            {
                nm.PlayerPrefab = playerPrefab;
                nm.OnClientConnectedCallback += OnClientConnected;
                nm.OnClientDisconnectedCallback += OnClientDisconnected;
                nm.OnServerStartedCallback += OnServerStarted;
            }
        }

        void OnDestroy()
        {
            if (NetworkManager.Singleton != null)
            {
                NetworkManager.Singleton.OnClientConnectedCallback -= OnClientConnected;
                NetworkManager.Singleton.OnClientDisconnectedCallback -= OnClientDisconnected;
                NetworkManager.Singleton.OnServerStartedCallback -= OnServerStarted;
            }
        }

        public void StartHost()
        {
            NetworkManager.Singleton.StartHost();
        }

        public void StartClient()
        {
            NetworkManager.Singleton.StartClient();
        }

        public void Shutdown()
        {
            if (NetworkManager.Singleton != null && NetworkManager.Singleton.IsRunning)
                NetworkManager.Singleton.Shutdown();
        }

        private void OnClientConnected(ulong id)
        {
            if (id == NetworkManager.Singleton.LocalClientId) OnConnected?.Invoke();
        }
        private void OnClientDisconnected(ulong id)
        {
            if (id == NetworkManager.Singleton.LocalClientId) OnDisconnected?.Invoke();
        }
        private void OnServerStarted()
        {
            if (NetworkManager.Singleton.IsServer) OnHostStarted?.Invoke();
        }

        // Collect every connected player (client id + Network component); the host reads inputs.
        public List<KeyValuePair<ulong, PlayerNetwork>> GetPlayers()
        {
            var list = new List<KeyValuePair<ulong, PlayerNetwork>>();
            if (NetworkManager.Singleton == null) return list;
            foreach (var client in NetworkManager.Singleton.ConnectedClientsList)
            {
                var pn = client.NetworkObject != null ? client.NetworkObject.GetComponent<PlayerNetwork>() : null;
                if (pn != null) list.Add(new KeyValuePair<ulong, PlayerNetwork>(client.ClientId, pn));
            }
            return list;
        }

        void Update()
        {
            // Push local input into the local player's network component.
            if (NetworkManager.Singleton == null || !NetworkManager.Singleton.IsClient) return;
            var inp = GetComponent<InputManager>().Current;
            foreach (var client in NetworkManager.Singleton.ConnectedClientsList)
            {
                if (client.ClientId != NetworkManager.Singleton.LocalClientId) continue;
                var pn = client.NetworkObject != null ? client.NetworkObject.GetComponent<PlayerNetwork>() : null;
                if (pn != null) pn.SetInput(inp.up, inp.down, inp.left, inp.right, inp.handbrake, inp.nitro);
            }
        }
    }
}
