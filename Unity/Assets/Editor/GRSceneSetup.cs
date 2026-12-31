// =========================================================
// Grand Race Auto — scene & pipeline setup (editor-only)
// Runs on project load and whenever a scene opens. Ensures the
// URP pipeline + bloom, the NetworkManager, the player prefab and
// all runtime GameObjects exist and are wired, so the project is
// playable the moment it is opened.
// =========================================================
#if UNITY_EDITOR
using System.Collections.Generic;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using Unity.Netcode;
using GrandRaceAuto.Game;
using GrandRaceAuto.Net;
using GrandRaceAuto.Render;
using GrandRaceAuto.Input;
using GrandRaceAuto.Audio;
using GrandRaceAuto.UI;

namespace GrandRaceAuto.Editor
{
    public static class GRSceneSetup
    {
        private static bool _done;

        [InitializeOnLoad]
        static void Init()
        {
            SceneManager.sceneOpened += OnSceneOpened;
            EnsurePipeline();
        }

        private static void OnSceneOpened(Scene scene, LoadSceneMode mode)
        {
            if (scene.name != "Main") return;
            if (_done) return;
            BuildScene();
            _done = true;
            EditorSceneManager.SaveOpenScenes();
        }

        // ---- URP pipeline + bloom ----
        private static void EnsurePipeline()
        {
            try
            {
                if (GraphicsSettings.renderPipelineAsset == null)
                {
                    var urp = ScriptableObject.CreateInstance<UniversalRenderPipeline>();
                    if (!AssetDatabase.IsValidFolder("Assets/Settings"))
                        AssetDatabase.CreateFolder("Assets", "Settings");
                    AssetDatabase.CreateAsset(urp, "Assets/Settings/URPPipeline.asset");
                    GraphicsSettings.renderPipelineAsset = urp;
                }

                // bloom volume profile
                var profilePath = "Assets/Settings/GRVolumeProfile.asset";
                var profile = AssetDatabase.LoadAssetAtPath<VolumeProfile>(profilePath);
                if (profile == null)
                {
                    profile = ScriptableObject.CreateInstance<VolumeProfile>();
                    AssetDatabase.CreateAsset(profile, profilePath);
                }
                bool hasBloom = false;
                foreach (var c in profile.components) if (c is Bloom) hasBloom = true;
                if (!hasBloom) profile.Add(new Bloom());

                // ensure a global volume on the main camera
                var cam = Camera.main;
                if (cam != null && cam.GetComponent<Volume>() == null)
                    cam.gameObject.AddComponent<Volume>().profile = profile;
            }
            catch (System.Exception e)
            {
                Debug.LogWarning("GRSceneSetup pipeline setup skipped: " + e.Message);
            }
        }

        // ---- build the runtime scene ----
        private static void BuildScene()
        {
            GameObject root = new GameObject("GrandRaceAuto");

            // ---- network ----
            var netObj = new GameObject("Network");
            var nm = netObj.AddComponent<NetworkManager>();
            var grnet = netObj.AddComponent<GRNetManager>();
            var roomNet = netObj.AddComponent<RoomNetwork>();

            // player prefab
            GameObject playerPrefab = EnsurePlayerPrefab();
            grnet.playerPrefab = playerPrefab;
            nm.PlayerPrefab = playerPrefab;

            // ---- game manager ----
            var gmObj = new GameObject("GameManager");
            var gm = gmObj.AddComponent<GameManager>();

            // ---- race rig ----
            var raceObj = new GameObject("RaceRig");
            var race = raceObj.AddComponent<RaceController>();
            var bg = raceObj.AddComponent<TrackBackground>();
            var camCtrl = raceObj.AddComponent<CameraController>();
            var parts = raceObj.AddComponent<ParticleManager>();
            bg.worldRenderer = CreateSpriteRenderer(raceObj, null, -1);
            race.background = bg;
            race.cameraCtrl = camCtrl;
            race.particles = parts;

            // ---- hud ----
            var hudObj = new GameObject("Hud");
            var hud = hudObj.AddComponent<HudManager>();

            // ---- audio + input ----
            var audioObj = new GameObject("Audio");
            var audio = audioObj.AddComponent<RaceAudio>();
            var inputObj = new GameObject("Input");
            var input = inputObj.AddComponent<InputManager>();

            // ---- room manager ----
            var roomObj = new GameObject("RoomManager");
            var room = roomObj.AddComponent<RoomManager>();

            // ---- wiring ----
            race.audio = audio;
            race.input = input;
            race.roomNet = roomNet;
            race.net = grnet;
            race.hud = hud;
            race.game = gm;

            gm.net = grnet;
            gm.room = room;
            gm.race = race;
            gm.hud = hud;
            gm.audio = audio;
            gm.input = input;
            gm.roomNet = roomNet;

            room.net = grnet;
            room.roomNet = roomNet;
            room.race = race;
            room.game = gm;

            // skill chain callback -> hud drift popup
            SkillChainHook.OnDrift = (html, chain) => hud.ShowDriftPopup(html, chain);

            // camera: orthographic top-down
            var cam = Camera.main;
            if (cam != null)
            {
                cam.orthographic = true;
                cam.orthographicSize = 46f;
                cam.clearFlags = CameraClearFlags.SolidColor;
                cam.backgroundColor = new Color(0.03f, 0.04f, 0.08f, 1f);
            }

            // sorting layers: ensure a layer for the world/cars
            EnsureSortingLayers();
        }

        private static GameObject CreateSpriteRenderer(GameObject parent, Sprite sprite, int order)
        {
            var go = new GameObject("WorldSprite");
            go.transform.SetParent(parent.transform, false);
            var sr = go.AddComponent<SpriteRenderer>();
            sr.sprite = sprite;
            sr.sortingOrder = order;
            return go;
        }

        private static GameObject EnsurePlayerPrefab()
        {
            string path = "Assets/PlayerPrefab.prefab";
            var prefab = AssetDatabase.LoadAssetAtPath<GameObject>(path);
            if (prefab != null) return prefab;

            var go = new GameObject("Player");
            go.AddComponent<NetworkObject>();
            go.AddComponent<PlayerNetwork>();
            PrefabUtility.SaveAsPrefabAsset(go, path);
            DestroyImmediate(go);
            return AssetDatabase.LoadAssetAtPath<GameObject>(path);
        }

        private static void EnsureSortingLayers()
        {
            // Unity always has "Default"; add named layers for clarity.
            string[] want = { "GRWorld", "GRCars", "GREffects", "GRUI" };
            var existing = new List<string>(SortingLayer.names);
            foreach (var w in want)
            {
                if (!existing.Contains(w))
                {
                    var sl = new SortingLayer();
                    sl.name = w;
                    SortingLayer.Add(sl);
                    existing.Add(w);
                }
            }
        }
    }
}
#endif
