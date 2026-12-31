// =========================================================
// Grand Race Auto — GameManager
// Top-level orchestrator: profile persistence, menu screens
// (profile / home / lobby), host & client flow, and the bridge
// between the lobby and the in-game RaceController.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using GrandRaceAuto.Core;
using GrandRaceAuto.Net;
using GrandRaceAuto.Audio;
using GrandRaceAuto.Input;
using GrandRaceAuto.Render;

namespace GrandRaceAuto.Game
{
    public sealed class GameManager : MonoBehaviour
    {
        public static GameManager Instance;

        public GRNetManager net;
        public RoomManager room;
        public RaceController race;
        public HudManager hud;
        public RaceAudio audio;
        public InputManager input;
        public RoomNetwork roomNet;

        public string ProfileName = "Racer";
        public string ProfileColor = "#ff3b3b";
        public int ProfileCarId = 0;
        public int Level = 1;
        public int Xp = 0;

        private Canvas _menuCanvas;
        private GameObject _profileScreen, _homeScreen, _lobbyScreen;
        private InputField _nameField;
        private GameObject _swatches, _carGrid, _carPreviewPanel;
        private Text _lvlBadge, _xpText;
        private Image _xpFill;
        private GameObject _trackGridHome, _trackGridLobby;
        private Text _lobbyCode, _lobbyState, _playerCount;
        private Slider _lapsSlider;
        private Text _lapsOut;
        private GameObject _playerList;
        private string _desiredRoomCode = "";
        private string _hostAddress = "";
        private bool _hostMode;
        private bool _inRace;
        private readonly List<Track> _tracks = new List<Track>();

        void Awake()
        {
            Instance = this;
            if (_menuCanvas == null)
            {
                _menuCanvas = gameObject.AddComponent<Canvas>();
                _menuCanvas.renderMode = RenderMode.ScreenSpaceOverlay;
                _menuCanvas.sortingOrder = 900;
                var scaler = _menuCanvas.gameObject.AddComponent<CanvasScaler>();
                scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
                scaler.referenceResolution = new Vector2(1080, 1920);
                _menuCanvas.gameObject.AddComponent<GraphicRaycaster>();
            }
            LoadProfile();
            for (int i = 0; i < TrackDefs.All.Length; i++) _tracks.Add(TrackKit.Build(TrackDefs.All[i]));

            BuildProfileScreen();
            BuildHomeScreen();
            BuildLobbyScreen();

            net.OnConnected += OnConnected;
            net.OnDisconnected += OnDisconnected;
            net.OnHostStarted += OnHostStarted;
            room.OnRoomChanged += OnRoomChanged;
            room.OnRaceStarted += OnRaceStarted;
            room.OnRaceFinished += OnRaceFinished;

            ShowScreen("profile");
        }

        // ---- profile / XP ----
        static int LevelNeed(int l) { return 1000 + (Mathf.Max(1, l) - 1) * 750; }

        void LoadProfile()
        {
            ProfileName = PlayerPrefs.GetString("gra.name", "");
            ProfileColor = PlayerPrefs.GetString("gra.color", "#ff3b3b");
            ProfileCarId = PlayerPrefs.GetInt("gra.carId", 0);
            Level = PlayerPrefs.GetInt("gra.level", 1);
            Xp = PlayerPrefs.GetInt("gra.xp", 0);
            if (string.IsNullOrEmpty(ProfileName))
            {
                var names = new[] { "Speedy", "Turbo", "Nitro", "Ghost", "Blaze", "Rocket", "Drift", "Apex" };
                ProfileName = names[(int)(Random.Range(0f, 1f) * names.Length)] + Mathf.FloorToInt(Random.Range(10, 99));
            }
        }
        void SaveProfile()
        {
            PlayerPrefs.SetString("gra.name", ProfileName);
            PlayerPrefs.SetString("gra.color", ProfileColor);
            PlayerPrefs.SetInt("gra.carId", ProfileCarId);
            PlayerPrefs.SetInt("gra.level", Level);
            PlayerPrefs.SetInt("gra.xp", Xp);
            PlayerPrefs.Save();
        }

        public (int level, int xp, int need, bool leveled) AddXp(int amount)
        {
            Xp = Mathf.Max(0, Xp + Mathf.RoundToInt(amount));
            bool leveled = false;
            while (Xp >= LevelNeed(Level))
            {
                Xp -= LevelNeed(Level);
                Level++;
                leveled = true;
            }
            SaveProfile();
            RenderLevel();
            return (Level, Xp, LevelNeed(Level), leveled);
        }

        void RenderLevel()
        {
            if (_lvlBadge != null) _lvlBadge.text = "LV " + Level;
            if (_xpFill != null) _xpFill.fillAmount = Mathf.Min(1f, (float)Xp / LevelNeed(Level));
            if (_xpText != null) _xpText.text = $"{Xp} / {LevelNeed(Level)} XP";
        }

        // ---- net events ----
        void OnConnected()
        {
            audio.Resume();
            if (net.IsHost) { /* host room already created */ }
            else
            {
                // client: submit profile + desired room code
                room.SubmitProfile(ProfileName, ProfileColor, ProfileCarId, _desiredRoomCode);
            }
        }
        void OnDisconnected() { if (_inRace) { race.Stop(); _inRace = false; } ShowScreen("home"); }
        void OnHostStarted() { if (!_hostMode) { /* host started */ } }

        void OnRoomChanged()
        {
            if (Application.isPlaying) RefreshLobby();
        }
        void OnRaceStarted()
        {
            _inRace = true;
            ShowScreen("game");
        }
        void OnRaceFinished()
        {
            // results shown by HUD; return to lobby after a beat
            StartCoroutine(BackToLobby());
        }
        System.Collections.IEnumerator BackToLobby()
        {
            yield return new WaitForSeconds(1.5f);
            if (_hostMode) room.RestartToLobby();
            else { race.Stop(); _inRace = false; ShowScreen("lobby"); }
        }

        // ---- screens ----
        void ShowScreen(string name)
        {
            _profileScreen.SetActive(name == "profile");
            _homeScreen.SetActive(name == "home");
            _lobbyScreen.SetActive(name == "lobby");
            _inRace = name == "game";
        }

        // ---- profile screen ----
        private void BuildProfileScreen()
        {
            _profileScreen = new GameObject("profileScreen");
            _profileScreen.transform.SetParent(_menuCanvas.transform, false);
            var card = AddPanel(_profileScreen, new Vector2(0.5f, 0.5f), Vector2.zero, new Vector2(720f, 980f));
            AddText(card, "راننده تو", new Vector2(0.5f, 0.95f), new Vector2(720f, 50f), 26f);

            // car preview
            var prev = AddPanel(card, new Vector2(0.5f, 0.74f), new Vector2(0, -40f), new Vector2(640f, 220f));
            _carPreviewPanel = prev;
            RenderCarPreview(prev);

            // name
            AddText(card, "اسم راننده", new Vector2(0.5f, 0.62f), new Vector2(720f, 30f), 16f);
            _nameField = AddInput(card, ProfileName, new Vector2(0.5f, 0.52f), new Vector2(640f, 50f));
            _nameField.onValueChanged.AddListener(v => { ProfileName = v.Length > GameConfig.NameMax ? v.Substring(0, GameConfig.NameMax) : v; });

            // color swatches
            AddText(card, "رنگ ماشین", new Vector2(0.5f, 0.42f), new Vector2(720f, 30f), 16f);
            _swatches = new GameObject("swatches"); _swatches.transform.SetParent(card.transform, false);
            var swRT = _swatches.AddComponent<RectTransform>();
            swRT.anchorMin = new Vector2(0.5f, 0.32f); swRT.anchorMax = new Vector2(0.5f, 0.32f);
            swRT.anchoredPosition = new Vector2(0, -10f); swRT.sizeDelta = new Vector2(640f, 60f);
            foreach (var col in GameConfig.Palette)
            {
                var b = AddSwatch(_swatches, col, col == ProfileColor, () => { ProfileColor = col; SaveProfile(); RenderSwatches(); RenderCarPreview(prev); });
                b.transform.SetAsLastSibling();
            }

            // car picker
            AddText(card, "مدل ماشین", new Vector2(0.5f, 0.24f), new Vector2(720f, 30f), 16f);
            _carGrid = new GameObject("carGrid"); _carGrid.transform.SetParent(card.transform, false);
            var cgRT = _carGrid.AddComponent<RectTransform>();
            cgRT.anchorMin = new Vector2(0.5f, 0.16f); cgRT.anchorMax = new Vector2(0.5f, 0.16f);
            cgRT.anchoredPosition = new Vector2(0, -10f); cgRT.sizeDelta = new Vector2(660f, 250f);
            RenderCarPicker(_carGrid, "ir");

            // level
            var lvlRow = new GameObject("lvlRow"); lvlRow.transform.SetParent(card.transform, false);
            var lrRT = lvlRow.AddComponent<RectTransform>();
            lrRT.anchorMin = new Vector2(0.5f, 0.05f); lrRT.anchorMax = new Vector2(0.5f, 0.05f);
            lrRT.anchoredPosition = new Vector2(0, -10f); lrRT.sizeDelta = new Vector2(640f, 60f);
            _lvlBadge = AddText(lvlRow, "LV 1", new Vector2(0f, 0.5f), new Vector2(120f, 60f), 18f);
            _xpFill = AddFillBar(lvlRow, new Vector2(0.25f, 0.5f), new Vector2(400f, 30f));
            _xpText = AddText(lvlRow, "0 / 1000 XP", new Vector2(1f, 0.5f), new Vector2(220f, 60f), 12f);

            var done = AddButton(card, "🏁 بزن بریم", new Vector2(0.5f, 0.02f), new Vector2(400f, 60f), () => { SaveProfile(); ShowScreen("home"); audio.Resume(); });
            RenderLevel();
        }

        void RenderCarPreview(GameObject prev)
        {
            foreach (Transform t in prev.transform) if (t.GetComponent<Image>() != null && t.name != "bg") Destroy(t.gameObject);
            var img = AddImage(prev, CarSpriteFactory.Build(ProfileCarId, ProfileColor, 0, 0, 0.5f, false));
            img.rectTransform.anchorMin = Vector2.zero; img.rectTransform.anchorMax = Vector2.one;
            img.rectTransform.sizeDelta = Vector2.zero;
            img.color = Color.white;
        }

        void RenderSwatches()
        {
            int i = 0;
            foreach (Transform t in _swatches.transform)
            {
                var sw = t.GetComponent<Button>();
                var col = GameConfig.Palette[i++];
                var img = sw.GetComponent<Image>();
                img.color = ColorUtil.Parse(col);
                sw.gameObject.SetActive(true);
            }
        }

        private string _carTab = "ir";
        void RenderCarPicker(GameObject parent, string tab)
        {
            _carTab = tab;
            foreach (Transform t in parent.transform) Destroy(t.gameObject);
            // tabs
            var tabs = new GameObject("tabs"); tabs.transform.SetParent(parent.transform, false);
            var tabRT = tabs.AddComponent<RectTransform>();
            tabRT.anchorMin = new Vector2(0.5f, 1f); tabRT.anchorMax = new Vector2(0.5f, 1f);
            tabRT.anchoredPosition = new Vector2(0, -10f); tabRT.sizeDelta = new Vector2(660f, 40f);
            AddTab(tabs, "🇮🇷 ایرانی", tab == "ir", () => RenderCarPicker(parent, "ir"));
            AddTab(tabs, "🌍 جهانی", tab == "intl", () => RenderCarPicker(parent, "intl"));

            // grid
            var grid = new GameObject("grid"); grid.transform.SetParent(parent.transform, false);
            var gRT = grid.AddComponent<RectTransform>();
            gRT.anchorMin = new Vector2(0.5f, 0.5f); gRT.anchorMax = new Vector2(0.5f, 0.5f);
            gRT.anchoredPosition = new Vector2(0, -20f); gRT.sizeDelta = new Vector2(660f, 200f);
            var models = CarModels.All;
            int cols = 4, idx = 0;
            foreach (var m in models)
            {
                if (m.cls != tab) continue;
                var b = AddButton(grid, "", new Vector2((idx % cols + 0.5f) / cols, 1f - (idx / cols) / 3f), new Vector2(150f, 95f), () =>
                {
                    ProfileCarId = m.id; SaveProfile(); RenderCarPicker(parent, tab); RenderCarPreview(_carPreviewPanel);
                });
                var img = b.GetComponent<Image>();
                img.sprite = CarSpriteFactory.Build(m.id, ProfileColor, 0, 0, 0.4f, false);
                img.type = Image.Type.Simple;
                var nm = AddText(b, m.name, new Vector2(0.5f, 0.12f), new Vector2(150f, 24f), 11f);
                if (m.id == ProfileCarId) { img.color = new Color(0.2f, 0.8f, 1f, 0.35f); }
                else img.color = Color.white;
                idx++;
            }
        }

        // ---- home screen ----
        private void BuildHomeScreen()
        {
            _homeScreen = new GameObject("homeScreen");
            _homeScreen.transform.SetParent(_menuCanvas.transform, false);
            AddText(_homeScreen, "GRAND RACE AUTO", new Vector2(0.5f, 0.96f), new Vector2(900f, 50f), 30f);

            var hostCard = AddPanel(_homeScreen, new Vector2(0.25f, 0.5f), new Vector2(-150f, 0), new Vector2(420f, 600f));
            AddText(hostCard, "🏠 میزبان شو", new Vector2(0.5f, 0.92f), new Vector2(420f, 40f), 20f);
            AddText(hostCard, "اتاق بساز؛ کد ۵ رقمی برای دوستات بخوان.", new Vector2(0.5f, 0.82f), new Vector2(420f, 60f), 13f);
            AddButton(hostCard, "➕ ساخت اتاق", new Vector2(0.5f, 0.7f), new Vector2(360f, 60f), () => { StartAsHost(); });
            AddButton(hostCard, "🏎️ مسابقه انفرادی", new Vector2(0.5f, 0.6f), new Vector2(360f, 50f), () => { StartSolo(); });
            AddText(hostCard, "پیست", new Vector2(0.5f, 0.5f), new Vector2(420f, 30f), 14f);
            _trackGridHome = new GameObject("tracks"); _trackGridHome.transform.SetParent(hostCard.transform, false);
            var tgRT = _trackGridHome.AddComponent<RectTransform>();
            tgRT.anchorMin = new Vector2(0.5f, 0.45f); tgRT.anchorMax = new Vector2(0.5f, 0.45f);
            tgRT.anchoredPosition = new Vector2(0, -10f); tgRT.sizeDelta = new Vector2(400f, 280f);
            RenderTracks(_trackGridHome, () => room.SetTrack(_selectedTrack), false);

            var joinCard = AddPanel(_homeScreen, new Vector2(0.78f, 0.5f), new Vector2(150f, 0), new Vector2(420f, 600f));
            AddText(joinCard, "🚗 وارد بازی شو", new Vector2(0.5f, 0.92f), new Vector2(420f, 40f), 20f);
            AddText(joinCard, "کد اتاق + آدرس میزبان:", new Vector2(0.5f, 0.82f), new Vector2(420f, 30f), 13f);
            var codeIn = AddInput(joinCard, "", new Vector2(0.5f, 0.72f), new Vector2(420f, 50f));
            codeIn.contentType = InputField.ContentType.Standard;
            codeIn.characterLimit = 5;
            var addrIn = AddInput(joinCard, "192.168.43.1", new Vector2(0.5f, 0.63f), new Vector2(420f, 50f));
            AddButton(joinCard, "ورود", new Vector2(0.5f, 0.52f), new Vector2(360f, 60f), () => {
                _desiredRoomCode = codeIn.text.ToUpper().Trim();
                _hostAddress = addrIn.text.Trim();
                if (_desiredRoomCode.Length < 4) return;
                StartAsClient();
            });
            AddButton(joinCard, "⚡ مسابقه سریع", new Vector2(0.5f, 0.42f), new Vector2(360f, 50f), () => { StartAsHost(); });
        }

        private int _selectedTrack = 0;
        void RenderTracks(GameObject parent, System.Action onPick, bool small)
        {
            foreach (Transform t in parent.transform) Destroy(t.gameObject);
            for (int i = 0; i < _tracks.Count; i++)
            {
                var tr = _tracks[i];
                var b = AddButton(parent, "", new Vector2(0.5f, 1f - i / (float)_tracks.Count), new Vector2(small ? 150f : 200f, small ? 110f : 160f), () => { _selectedTrack = i; onPick(); });
                b.GetComponent<Image>().sprite = TrackThumbFactory.Get(tr);
                AddText(b, tr.nameFa, new Vector2(0.5f, 0.1f), new Vector2(200f, 30f), 13f);
            }
        }

        void StartAsHost()
        {
            audio.Resume();
            _hostMode = true;
            net.StartHost();
            // room created when host ready
        }
        void StartAsClient()
        {
            audio.Resume();
            _hostMode = false;
            room.JoinRoom(_desiredRoomCode, _hostAddress);
        }
        void StartSolo()
        {
            audio.Resume();
            _hostMode = true;
            var list = new List<PlayerInfo> { new PlayerInfo { netId = 0, name = ProfileName, color = ProfileColor, carId = ProfileCarId, isLocal = true } };
            Track track = _tracks[_selectedTrack];
            race.StartRace(track, 3, list, true);
            _inRace = true;
            ShowScreen("game");
        }

        void OnHostStarted()
        {
            if (_hostMode && !_inRace)
            {
                string code = room.CreateRoom(_selectedTrack, 3);
                ShowScreen("lobby");
            }
        }

        // ---- lobby screen ----
        private void BuildLobbyScreen()
        {
            _lobbyScreen = new GameObject("lobbyScreen");
            _lobbyScreen.transform.SetParent(_menuCanvas.transform, false);
            var head = AddPanel(_lobbyScreen, new Vector2(0.5f, 0.95f), new Vector2(0, -30f), new Vector2(900f, 110f));
            AddText(head, "کد اتاق", new Vector2(0.2f, 0.5f), new Vector2(200f, 50f), 14f);
            _lobbyCode = AddText(head, "-----", new Vector2(0.35f, 0.5f), new Vector2(300f, 60f), 30f);
            _lobbyState = AddText(head, "انتظار", new Vector2(0.75f, 0.5f), new Vector2(200f, 50f), 14f);
            AddButton(head, "خروج", new Vector2(0.95f, 0.5f), new Vector2(120f, 50f), () => LeaveRoom());

            var body = AddPanel(_lobbyScreen, new Vector2(0.5f, 0.5f), new Vector2(0, 20f), new Vector2(900f, 700f));
            AddText(body, "راننده‌ها", new Vector2(0.05f, 0.95f), new Vector2(300f, 40f), 16f);
            _playerCount = AddText(body, "0/8", new Vector2(0.35f, 0.95f), new Vector2(120f, 40f), 16f);
            _playerList = new GameObject("players"); _playerList.transform.SetParent(body.transform, false);
            var plRT = _playerList.AddComponent<RectTransform>();
            plRT.anchorMin = new Vector2(0.05f, 0.88f); plRT.anchorMax = new Vector2(0.45f, 0.88f);
            plRT.anchoredPosition = new Vector2(0, -20f); plRT.sizeDelta = new Vector2(380f, 500f);

            var side = AddPanel(body, new Vector2(0.78f, 0.5f), new Vector2(0, 0), new Vector2(400f, 600f));
            AddText(side, "تنظیم پیست", new Vector2(0.5f, 0.95f), new Vector2(400f, 40f), 16f);
            _trackGridLobby = new GameObject("tracks"); _trackGridLobby.transform.SetParent(side.transform, false);
            var tlRT = _trackGridLobby.AddComponent<RectTransform>();
            tlRT.anchorMin = new Vector2(0.5f, 0.85f); tlRT.anchorMax = new Vector2(0.5f, 0.85f);
            tlRT.anchoredPosition = new Vector2(0, -10f); tlRT.sizeDelta = new Vector2(380f, 280f);
            RenderTracks(_trackGridLobby, () => room.SetTrack(_selectedTrack), true);

            AddText(side, "تعداد دور", new Vector2(0.5f, 0.5f), new Vector2(400f, 30f), 14f);
            _lapsSlider = AddSlider(side, 3, 1, 8, new Vector2(0.5f, 0.42f), new Vector2(360f, 40f));
            _lapsOut = AddText(side, "3", new Vector2(0.85f, 0.42f), new Vector2(80f, 40f), 16f);
            _lapsSlider.onValueChanged.AddListener(v => { _lapsOut.text = Mathf.RoundToInt(v).ToString(); if (net.IsHost) room.SetLaps(Mathf.RoundToInt(v)); });

            AddButton(side, "🏁 شروع مسابقه", new Vector2(0.5f, 0.3f), new Vector2(360f, 60f), () => { if (net.IsHost) room.StartRace(); });
        }

        void RefreshLobby()
        {
            _lobbyCode.text = room.Code;
            _lobbyState.text = StateText(room.State);
            _playerCount.text = $"{net.GetPlayers().Count}/{GameConfig.MaxPlayers}";
            RefreshPlayers();
            // highlight selected track
            int idx = room.TrackIndex;
            _selectedTrack = idx;
        }

        string StateText(int s)
        {
            switch ((RaceState)s)
            {
                case RaceState.Lobby: return "انتظار برای شروع";
                case RaceState.Countdown: return "شمارش معکوس…";
                case RaceState.Racing: return "در حال مسابقه";
                case RaceState.Finished: return "پایان مسابقه";
                default: return "";
            }
        }

        void RefreshPlayers()
        {
            foreach (Transform t in _playerList.transform) Destroy(t.gameObject);
            var players = net.GetPlayers();
            int i = 0;
            foreach (var kv in players)
            {
                var pn = kv.Value;
                var row = new GameObject("player"); row.transform.SetParent(_playerList.transform, false);
                var rt = row.AddComponent<RectTransform>();
                rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.zero;
                rt.anchoredPosition = new Vector2(0, -i * 56f); rt.sizeDelta = new Vector2(380f, 50f);
                var img = row.AddComponent<Image>();
                img.sprite = MakeDot(ColorUtil.Parse(string.IsNullOrEmpty(pn.color.Value) ? "#ff3b3b" : pn.color.Value));
                img.rectTransform.anchorMin = new Vector2(0f, 0.5f); img.rectTransform.anchorMax = new Vector2(0f, 0.5f);
                img.rectTransform.anchoredPosition = new Vector2(20f, 0); img.rectTransform.sizeDelta = new Vector2(24f, 24f);
                var t2 = AddText(row, (string.IsNullOrEmpty(pn.name.Value) ? "Racer" : pn.name.Value) + (kv.Key == net.MyId ? " (تو)" : ""),
                    new Vector2(0.18f, 0.5f), new Vector2(300f, 50f), 14f);
                t2.rectTransform.anchorMin = new Vector2(0f, 0.5f); t2.rectTransform.anchorMax = new Vector2(1f, 0.5f);
                t2.rectTransform.anchoredPosition = new Vector2(10f, 0);
                i++;
            }
        }

        void LeaveRoom()
        {
            if (_inRace) race.Stop();
            _inRace = false;
            net.Shutdown();
            ShowScreen("home");
        }

        // ---- UI helpers ----
        private static Font Font { get { return Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); } }

        private GameObject AddPanel(GameObject parent, Vector2 anchor, Vector2 pos, Vector2 size)
        {
            var go = new GameObject("panel");
            go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor;
            rt.anchoredPosition = pos; rt.sizeDelta = size;
            go.AddComponent<Image>().color = new Color(8f / 255f, 11f / 255f, 22f / 255f, 0.85f);
            return go;
        }
        private Text AddText(GameObject parent, string text, Vector2 anchor, Vector2 size, int px)
        {
            var go = new GameObject("txt"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor; rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            var t = go.AddComponent<Text>(); t.font = Font; t.fontSize = px; t.text = text; t.alignment = TextAnchor.MiddleCenter; t.color = Color.white;
            return t;
        }
        private InputField AddInput(GameObject parent, string text, Vector2 anchor, Vector2 size)
        {
            var go = new GameObject("input"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor; rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            go.AddComponent<Image>().color = new Color(20f / 255f, 26f / 255f, 42f / 255f, 1f);
            var inp = go.AddComponent<InputField>();
            inp.text = text; inp.font = Font; inp.textColor = Color.white;
            inp.caretColor = Color.cyan; inp.selectionColor = new Color(0.2f, 0.6f, 1f, 0.5f);
            return inp;
        }
        private Slider AddSlider(GameObject parent, float val, float min, float max, Vector2 anchor, Vector2 size)
        {
            var go = new GameObject("slider"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor; rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            var s = go.AddComponent<Slider>();
            s.minValue = min; s.maxValue = max; s.value = val;
            return s;
        }
        private Button AddButton(GameObject parent, string label, Vector2 anchor, Vector2 size, System.Action onClick)
        {
            var go = new GameObject("btn"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor; rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            var btn = go.AddComponent<Button>();
            go.AddComponent<Image>().color = new Color(0.16f, 0.35f, 0.66f, 1f);
            var t = go.AddComponent<Text>(); t.font = Font; t.fontSize = 16; t.text = label; t.alignment = TextAnchor.MiddleCenter; t.color = Color.white;
            btn.onClick.AddListener(onClick);
            return btn;
        }
        private Button AddSwatch(GameObject parent, string color, bool on, System.Action onClick)
        {
            var go = new GameObject("swatch"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.sizeDelta = new Vector2(60f, 50f);
            var btn = go.AddComponent<Button>();
            var img = go.AddComponent<Image>(); img.color = ColorUtil.Parse(color);
            if (on) img.color = ColorUtil.Parse(color) * 0.7f + new Color(0.2f, 0.8f, 1f, 0.5f);
            btn.onClick.AddListener(onClick);
            return btn;
        }
        private Button AddTab(GameObject parent, string label, bool on, System.Action onClick)
        {
            var go = new GameObject("tab"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.sizeDelta = new Vector2(180f, 36f);
            rt.anchoredPosition = label.Contains("ایرانی") ? new Vector2(0, 0) : new Vector2(200f, 0);
            var btn = go.AddComponent<Button>();
            go.AddComponent<Image>().color = on ? new Color(0.16f, 0.35f, 0.66f, 1f) : new Color(30f / 255f, 36f / 255f, 54f / 255f, 1f);
            var t = go.AddComponent<Text>(); t.font = Font; t.fontSize = 13; t.text = label; t.alignment = TextAnchor.MiddleCenter; t.color = Color.white;
            btn.onClick.AddListener(onClick);
            return btn;
        }
        private Image AddImage(GameObject parent, Sprite sprite)
        {
            var go = new GameObject("img"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.sizeDelta = Vector2.zero;
            var img = go.AddComponent<Image>(); img.sprite = sprite; return img;
        }
        private Image AddFillBar(GameObject parent, Vector2 anchor, Vector2 size)
        {
            var go = new GameObject("bar"); go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor; rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            var bg = go.AddComponent<Image>(); bg.color = new Color(30f / 255f, 36f / 255f, 54f / 255f, 1f);
            var fg = new GameObject("fg"); fg.transform.SetParent(go.transform, false);
            var frt = fg.AddComponent<RectTransform>();
            frt.anchorMin = new Vector2(0, 0); frt.anchorMax = new Vector2(1, 0); frt.anchoredPosition = Vector2.zero; frt.sizeDelta = new Vector2(0, size.y);
            var fgImg = fg.AddComponent<Image>(); fgImg.color = new Color(0.18f, 0.85f, 1f, 1f); fgImg.type = Image.Type.Fill; fgImg.fillMethod = Image.FillMethod.Horizontal; fgImg.fillAmount = 0f;
            return fgImg;
        }
        private static Sprite MakeDot(Color c)
        {
            var p = new TexturePainter(16, 16, Color.clear);
            p.FillEllipse(8, 8, 7, 7, c);
            return Sprite.Create(p.End(), new Rect(0, 0, 16, 16), new Vector2(0.5f, 0.5f), 100f);
        }
    }
}
