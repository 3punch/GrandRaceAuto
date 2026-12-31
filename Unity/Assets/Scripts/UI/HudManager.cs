// =========================================================
// Grand Race Auto — HudManager
// Builds and drives the in-game HUD (speed, nitro, minimap,
// positions, skill/chain, drift popup, countdown, pause, results)
// entirely from code so it works without a hand-placed scene GUI.
// =========================================================
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UI;
using GrandRaceAuto.Core;
using GrandRaceAuto.Game;
using GrandRaceAuto.Render;

namespace GrandRaceAuto.UI
{
    public sealed class HudManager : MonoBehaviour
    {
        private static Font _font;
        private static Font Font { get { if (_font == null) _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf"); return _font; } }

        private Canvas _canvas;
        private GameObject _root;
        private Text _place, _lap, _time, _lastLap, _speed, _gear, _chain, _score, _boostChip;
        private Image _nitroFill;
        private Text _countdown;
        private GameObject _driftPop;
        private Text _driftMain;
        private RectTransform _posList;
        private MinimapGraphic _minimap;
        private GameObject _pips;
        private GameObject _pauseOverlay, _resultsOverlay;
        private Text _resultsList;
        private GameObject _hudRoot;
        private bool _built;

        void Awake() { Build(); }

        public void OnRaceStart(Track track, int laps, int playerCount, bool isHost)
        {
            _nitroFill.fillAmount = 1f;
            _place.text = "1";
            _lap.text = "1/" + laps;
            _time.text = "0:00.00";
            _lastLap.text = "--";
            _speed.text = "0";
            _gear.text = "N";
            _score.text = "0";
            _chain.text = "x1";
            _boostChip.text = "BOOST I";
            SetCountdown("3");
            BuildPips(laps);
            BuildPosList(playerCount);
            _resultsOverlay.SetActive(false);
            _pauseOverlay.SetActive(false);
            _hudRoot.SetActive(true);
        }

        public void SetCountdown(string label)
        {
            _countdown.text = label;
        }

        public void OnLap(CarController cc) { }
        public void OnFinish(CarController cc, int place) { }

        public void ShowDriftPopup(string html, int chain)
        {
            _driftMain.text = html;
            _driftPop.SetActive(true);
            StartCoroutine(HideDriftPop());
        }

        private System.Collections.IEnumerator HideDriftPop()
        {
            yield return new WaitForSeconds(0.8f);
            _driftPop.SetActive(false);
        }

        public void TogglePause(bool on) { _pauseOverlay.SetActive(on); }

        public void ShowResults(RaceController rc, RaceSnapshot snap)
        {
            _resultsOverlay.SetActive(true);
            var sb = new System.Text.StringBuilder();
            var list = rc.Standings;
            if (list.Count == 0 && snap.carCount > 0)
            {
                // client may not have authoritative cars; use the snapshot
                for (int i = 0; i < snap.carCount; i++)
                {
                    var c = snap.cars[i];
                    sb.AppendLine($"<b><color=#{ToHex(c.color)}>{i + 1}</color></b>  {c.name}  {FormatTime(c)}");
                }
            }
            else
            {
                foreach (var cc in list)
                    sb.AppendLine($"<b><color=#{ToHex(cc.color)}>{cc.car.place}</color></b>  {cc.name}  {FormatTime(cc.car)}");
            }
            _resultsList.text = sb.ToString();
        }

        private static string FormatTime(CarState c)
        {
            if (c.finished && c.finishTime != null) return FormatMs(c.finishTime.Value * 1000f);
            return "DNF";
        }
        private static string FormatTime(CarSnapshot c)
        {
            if (c.finished == 1 && c.lastLap != null) return FormatMs(c.lastLap.Value * 1000f);
            return "DNF";
        }
        private static string FormatMs(float ms)
        {
            int total = Mathf.FloorToInt(ms / 1000f);
            int m = total / 60; int s = total % 60;
            int frac = Mathf.FloorToInt(ms) % 1000;
            return $"{m}:{s:D2}.{frac:D3}";
        }

        public void UpdateHud(RaceController rc)
        {
            if (rc.LocalCar == null) return;
            var mc = rc.LocalCar.car;
            float sp = mc.Speed;
            _speed.text = Mathf.RoundToInt(sp * 0.26f).ToString();
            _gear.text = mc.ForwardSpeed < -15f ? "R" : (sp < 12f ? "N" : (1 + Mathf.Min(5, Mathf.FloorToInt(sp / 150f))).ToString());

            _place.text = (mc.place > 0 ? mc.place : 1).ToString();
            _lap.text = Mathf.Max(1, Mathf.Min(rc.laps, mc.lap + 1)) + "/" + rc.laps;
            _time.text = FormatMs(rc.RaceTime * 1000f);
            _lastLap.text = mc.lapTimes.Count > 0 ? FormatMs(mc.lapTimes[mc.lapTimes.Count - 1] * 1000f) : "--";

            float nitro = mc.nitro;
            _nitroFill.fillAmount = nitro;
            int tier = mc.boostTier > 0 ? mc.boostTier : (nitro >= 0.92f ? 3 : nitro >= 0.55f ? 2 : 1);
            _boostChip.text = "BOOST " + new[] { "I", "II", "III" }[tier - 1];
            SetTierColor(_boostChip, tier);
            SetTierColor(_nitroFill, tier);

            if (rc.LocalCar.skill != null)
            {
                _score.text = Mathf.RoundToInt(rc.LocalCar.skill.score).ToString();
                _chain.text = "x" + rc.LocalCar.skill.chain;
            }

            // positions list
            UpdatePosList(rc);
            // minimap
            UpdateMinimap(rc);
        }

        private void SetTierColor(Image img, int tier)
        {
            img.color = tier >= 3 ? new Color(1f, 0.55f, 0.2f, 1f)
                : tier == 2 ? new Color(0.85f, 0.35f, 1f, 1f)
                : new Color(0.4f, 0.75f, 1f, 1f);
        }
        private void SetTierColor(Text t, int tier)
        {
            t.color = tier >= 3 ? new Color(1f, 0.55f, 0.2f, 1f)
                : tier == 2 ? new Color(0.85f, 0.35f, 1f, 1f)
                : new Color(0.4f, 0.75f, 1f, 1f);
        }

        private void UpdatePosList(RaceController rc)
        {
            // rebuild only when order changes
            // (simple: rebuild each frame; small counts)
            int i = 0;
            foreach (var cc in rc.Standings)
            {
                if (i >= _posList.childCount) break;
                var row = _posList.GetChild(i) as RectTransform;
                row.GetComponentInChildren<Text>().text = cc.car.place + "  " + cc.name;
                row.GetComponent<Image>().color = ColorUtil.Parse(cc.color);
                i++;
            }
            for (int k = i; k < _posList.childCount; k++) _posList.GetChild(k).gameObject.SetActive(false);
        }

        private void UpdateMinimap(RaceController rc)
        {
            if (_minimap == null) return;
            _minimap.track = rc.track;
            _minimap.myId = (int)rc.LocalCar.netId;
            _minimap.cars.Clear();
            foreach (var cc in rc.Cars)
            {
                _minimap.cars.Add(new MinimapGraphic.MinimapCar
                {
                    id = (int)cc.netId, x = cc.car.x, y = cc.car.y, angle = cc.car.angle, color = cc.color,
                });
            }
            _minimap.Refresh();
        }

        private void BuildPips(int laps)
        {
            foreach (Transform t in _pips.transform) Destroy(t.gameObject);
            for (int i = 0; i < laps; i++)
            {
                var go = new GameObject("pip");
                go.transform.parent = _pips.transform;
                var img = go.AddComponent<Image>();
                img.sprite = MakeDot(new Color(1, 1, 1, 0.25f));
                img.raycastRay = null;
                RectTransform rt = go.GetComponent<RectTransform>();
                rt.anchorMin = new Vector2(i / (float)Mathf.Max(1, laps), 0.5f);
                rt.anchorMax = new Vector2((i + 1) / (float)Mathf.Max(1, laps), 0.5f);
                rt.sizeDelta = new Vector2(0, 14f);
                rt.anchoredPosition = Vector2.zero;
            }
        }

        private void BuildPosList(int count)
        {
            foreach (Transform t in _posList) Destroy(t.gameObject);
            int n = Mathf.Max(count, 1);
            for (int i = 0; i < n; i++)
            {
                var go = new GameObject("pos");
                go.transform.parent = _posList;
                var rt = go.AddComponent<RectTransform>();
                rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.zero;
                rt.anchoredPosition = new Vector2(0, -i * 18f);
                rt.sizeDelta = new Vector2(160f, 16f);
                var img = go.AddComponent<Image>();
                img.sprite = MakeDot(Color.white);
                var txt = go.AddComponent<Text>();
                txt.font = Font; txt.fontSize = 12; txt.alignment = TextAnchor.MiddleLeft;
                txt.rectTransform.anchorMin = new Vector2(0.28f, 0); txt.rectTransform.anchorMax = new Vector2(1f, 1f);
                txt.rectTransform.anchoredPosition = new Vector2(6f, 0);
                txt.rectTransform.sizeDelta = new Vector2(0, 16f);
                txt.text = "";
            }
        }

        private static Sprite MakeDot(Color c)
        {
            var p = new TexturePainter(16, 16, Color.clear);
            p.FillEllipse(8, 8, 7, 7, c);
            Texture2D t = p.End();
            return Sprite.Create(t, new Rect(0, 0, 16, 16), new Vector2(0.5f, 0.5f), 100f);
        }

        private static string ToHex(string color)
        {
            Color c = ColorUtil.Parse(color);
            return $"{Mathf.RoundToInt(c.r * 255):x2}{Mathf.RoundToInt(c.g * 255):x2}{Mathf.RoundToInt(c.b * 255):x2}";
        }

        // ---- UI construction ----
        private void Build()
        {
            if (_built) return;
            _built = true;
            _canvas = gameObject.AddComponent<Canvas>();
            _canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            _canvas.sortingOrder = 1000;
            var scaler = _canvas.gameObject.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1080, 1920);
            _canvas.gameObject.AddComponent<GraphicRaycaster>();

            _root = new GameObject("HUD");
            _root.transform.SetParent(_canvas.transform, false);
            _hudRoot = _root;

            // ---- top bar
            var top = AddPanel(_root, new Vector2(0.5f, 1f), new Vector2(0, -40f), new Vector2(900f, 56f));
            _place = AddText(top, "1", new Vector2(0f, 0.5f), new Vector2(120f, 56f), 20f);
            _lap = AddText(top, "1/3", new Vector2(0.34f, 0.5f), new Vector2(180f, 56f), 18f);
            _time = AddText(top, "0:00.00", new Vector2(0.62f, 0.5f), new Vector2(200f, 56f), 18f);
            _lastLap = AddText(top, "--", new Vector2(1f, 0.5f), new Vector2(120f, 56f), 16f);

            // ---- skill panel
            var skill = AddPanel(_root, new Vector2(0.92f, 0.86f), new Vector2(0, 0), new Vector2(150f, 70f));
            var skillHead = AddText(skill, "SKILL", new Vector2(0.5f, 0.78f), new Vector2(150f, 20f), 11f);
            _chain = AddText(skill, "x1", new Vector2(0.5f, 0.45f), new Vector2(150f, 30f), 22f);
            _score = AddText(skill, "0", new Vector2(0.5f, 0.1f), new Vector2(150f, 30f), 18f);

            // ---- drift popup
            _driftPop = new GameObject("driftPop");
            _driftPop.transform.SetParent(_root.transform, false);
            var dpRT = _driftPop.AddComponent<RectTransform>();
            dpRT.anchorMin = new Vector2(0.5f, 0.5f); dpRT.anchorMax = new Vector2(0.5f, 0.5f);
            dpRT.anchoredPosition = new Vector2(0, 60f); dpRT.sizeDelta = new Vector2(300f, 60f);
            _driftMain = AddText(_driftPop, "", new Vector2(0.5f, 0.5f), new Vector2(300f, 60f), 22f);
            _driftPop.SetActive(false);

            // ---- right column: positions + minimap
            var right = AddPanel(_root, new Vector2(0.98f, 0.5f), new Vector2(0, 0), new Vector2(190f, 320f));
            _posList = right.GetComponent<RectTransform>();
            var mmPanel = AddPanel(_root, new Vector2(0.98f, 0.22f), new Vector2(0, 0), new Vector2(180f, 120f));
            var mmGO = new GameObject("minimap");
            mmGO.transform.SetParent(mmPanel.transform, false);
            var mmRT = mmGO.AddComponent<RectTransform>();
            mmRT.anchorMin = Vector2.zero; mmRT.anchorMax = Vector2.one; mmRT.sizeDelta = Vector2.zero;
            _minimap = mmGO.AddComponent<MinimapGraphic>();

            // ---- bottom: speed + nitro
            var bottom = AddPanel(_root, new Vector2(0.5f, 0f), new Vector2(0, 40f), new Vector2(900f, 150f));
            var speedBox = AddPanel(bottom, new Vector2(0.12f, 0.5f), new Vector2(0, 0), new Vector2(180f, 120f));
            _speed = AddText(speedBox, "0", new Vector2(0.5f, 0.45f), new Vector2(180f, 70f), 40f);
            var kmh = AddText(speedBox, "km/h", new Vector2(0.5f, 0.12f), new Vector2(180f, 24f), 12f);
            _gear = AddText(speedBox, "N", new Vector2(0.5f, 0.78f), new Vector2(180f, 30f), 18f);

            var rightStack = AddPanel(bottom, new Vector2(0.86f, 0.5f), new Vector2(0, 0), new Vector2(160f, 120f));
            _boostChip = AddText(rightStack, "BOOST I", new Vector2(0.5f, 0.82f), new Vector2(160f, 28f), 14f);
            var nitroBox = AddPanel(rightStack, new Vector2(0.5f, 0.5f), new Vector2(0, -10f), new Vector2(40f, 120f));
            _nitroFill = AddImage(nitroBox, MakeDot(new Color(0.4f, 0.75f, 1f, 1f)));
            _nitroFill.type = Image.Type.Fill;
            _nitroFill.fillMethod = Image.FillMethod.Vertical;
            _nitroFill.fillAmount = 1f;
            _nitroFill.rectTransform.anchorMin = new Vector2(0.5f, 0f);
            _nitroFill.rectTransform.anchorMax = new Vector2(0.5f, 1f);
            _nitroFill.rectTransform.sizeDelta = new Vector2(20f, 0f);
            _nitroFill.rectTransform.anchoredPosition = Vector2.zero;
            var nitroLabel = AddText(rightStack, "NITRO", new Vector2(0.7f, 0.5f), new Vector2(100f, 30f), 12f);
            _pips = new GameObject("pips");
            _pips.transform.SetParent(rightStack.transform, false);
            var pipsRT = _pips.AddComponent<RectTransform>();
            pipsRT.anchorMin = new Vector2(0.5f, 0.18f); pipsRT.anchorMax = new Vector2(0.5f, 0.18f);
            pipsRT.anchoredPosition = new Vector2(0, -30f); pipsRT.sizeDelta = new Vector2(120f, 16f);

            // ---- countdown
            _countdown = AddText(_root, "3", new Vector2(0.5f, 0.5f), new Vector2(300f, 300f), 120f);
            _countdown.alignment = TextAnchor.MiddleCenter;
            _countdown.gameObject.AddComponent<CanvasRenderer>();

            // ---- pause overlay
            _pauseOverlay = AddPanel(_root, new Vector2(0.5f, 0.5f), new Vector2(0, 0), new Vector2(420f, 300f));
            AddText(_pauseOverlay, "توقف", new Vector2(0.5f, 0.9f), new Vector2(420f, 40f), 22f);
            var resumeBtn = AddButton(_pauseOverlay, "ادامه", new Vector2(0.5f, 0.65f), new Vector2(300f, 50f), () => { });
            var quitBtn = AddButton(_pauseOverlay, "خروج از مسابقه", new Vector2(0.5f, 0.3f), new Vector2(300f, 50f), () => { });
            _pauseOverlay.SetActive(false);

            // ---- results overlay
            _resultsOverlay = AddPanel(_root, new Vector2(0.5f, 0.5f), new Vector2(0, 0), new Vector2(520f, 600f));
            AddText(_resultsOverlay, "🏆 نتیجه مسابقه", new Vector2(0.5f, 0.95f), new Vector2(520f, 40f), 22f);
            _resultsList = AddText(_resultsOverlay, "", new Vector2(0.5f, 0.55f), new Vector2(520f, 420f), 16f);
            _resultsList.alignment = TextAnchor.UpperCenter;
            AddButton(_resultsOverlay, "مسابقه دوباره", new Vector2(0.3f, 0.1f), new Vector2(220f, 50f), () => { });
            AddButton(_resultsOverlay, "بازگشت به اتاق", new Vector2(0.7f, 0.1f), new Vector2(220f, 50f), () => { });
            _resultsOverlay.SetActive(false);
        }

        private GameObject AddPanel(GameObject parent, Vector2 anchor, Vector2 pos, Vector2 size)
        {
            var go = new GameObject("panel");
            go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor;
            rt.anchoredPosition = pos; rt.sizeDelta = size;
            var img = go.AddComponent<Image>();
            img.color = new Color(6f / 255f, 9f / 255f, 18f / 255f, 0.55f);
            return go;
        }

        private Text AddText(GameObject parent, string text, Vector2 anchor, Vector2 size, int sizePx)
        {
            var go = new GameObject("txt");
            go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor;
            rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            var t = go.AddComponent<Text>();
            t.font = Font; t.fontSize = sizePx; t.text = text;
            t.alignment = TextAnchor.MiddleCenter;
            t.color = Color.white;
            return t;
        }

        private Image AddImage(GameObject parent, Sprite sprite)
        {
            var go = new GameObject("img");
            go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one; rt.sizeDelta = Vector2.zero;
            var img = go.AddComponent<Image>();
            img.sprite = sprite;
            return img;
        }

        private Button AddButton(GameObject parent, string label, Vector2 anchor, Vector2 size, System.Action onClick)
        {
            var go = new GameObject("btn");
            go.transform.SetParent(parent.transform, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchor; rt.anchorMax = anchor;
            rt.anchoredPosition = Vector2.zero; rt.sizeDelta = size;
            var btn = go.AddComponent<Button>();
            var img = go.AddComponent<Image>();
            img.color = new Color(0.16f, 0.35f, 0.6f, 1f);
            var t = go.AddComponent<Text>();
            t.font = Font; t.fontSize = 16; t.text = label; t.alignment = TextAnchor.MiddleCenter; t.color = Color.white;
            btn.onClick.AddListener(onClick);
            return btn;
        }
    }
}
