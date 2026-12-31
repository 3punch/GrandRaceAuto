// =========================================================
// Grand Race Auto — RaceAudio
// Synthesized engine / skid / nitro / impact / UI sounds, built
// at runtime from generated WAV samples (port of public/js/audio.js).
// No audio asset files required.
// =========================================================
using UnityEngine;

namespace GrandRaceAuto.Audio
{
    public sealed class RaceAudio : MonoBehaviour
    {
        public float sampleRate = 22050f;

        private AudioSource _engine, _skid, _master;
        private AudioClip _engineClip, _skidClip;
        private bool _started, _enabled = true;

        void Awake()
        {
            _master = gameObject.AddComponent<AudioSource>();
            _master.playOnAwake = false;
            _engine = gameObject.AddComponent<AudioSource>();
            _engine.loop = true;
            _engine.playOnAwake = false;
            _skid = gameObject.AddComponent<AudioSource>();
            _skid.loop = true;
            _skid.playOnAwake = false;
        }

        public void Resume()
        {
            if (_started) { _master.volume = _enabled ? 0.9f : 0f; return; }
            BuildClips();
            _engine.clip = _engineClip;
            _skid.clip = _skidClip;
            _engine.loop = true;
            _skid.loop = true;
            _engine.Play();
            _skid.Play();
            _master.volume = _enabled ? 0.9f : 0f;
            _started = true;
        }

        private void BuildClips()
        {
            int sr = (int)sampleRate;
            // ---- engine: saw + detuned square, 3s loop
            var eng = new float[sr * 3];
            for (int i = 0; i < eng.Length; i++)
            {
                float t = i / (float)sr;
                float s = Mathf.Sin(t * Mathf.PI * 2 * 60) * 0.5;          // saw-ish fundamental
                s += Mathf.Sign(Mathf.Sin(t * Mathf.PI * 2 * 60.5)) * 0.2;  // square detune
                eng[i] = s * 0.5f;
            }
            _engineClip = Decode(WavWriter.Write(eng, sr));

            // ---- skid: white noise, 2s loop
            var skid = new float[sr * 2];
            for (int i = 0; i < skid.Length; i++) skid[i] = Random.Range(-1f, 1f);
            _skidClip = Decode(WavWriter.Write(skid, sr));
        }

        private static AudioClip Decode(byte[] wav)
        {
            if (wav == null || wav.Length == 0) return null;
            try { return AudioSettings.DecodeAudioFile(wav); }
            catch { return null; }
        }

        public void SetEngine(float speed01, float throttle, bool boosting)
        {
            if (!_started || _engineClip == null) return;
            float f = 42f + speed01 * 150f + (boosting ? 28f : 0f);
            _engine.pitch = Mathf.Clamp(f / 60f, 0.5f, 3f);
            _engine.volume = _enabled ? (0.05f + throttle * 0.075f + speed01 * 0.03f) : 0f;
        }

        public void SetSkid(float amount)
        {
            if (!_started || _skidClip == null) return;
            _skid.volume = _enabled ? Mathf.Min(0.16f, amount * 0.2f) : 0f;
            _skid.pitch = Mathf.Clamp(1f + amount * 0.2f, 0.8f, 1.8f);
        }

        public void MuteEngine()
        {
            if (_engine != null) _engine.volume = 0f;
            if (_skid != null) _skid.volume = 0f;
        }

        public void Blip(float freq = 520f, float dur = 0.09f, float vol = 0.14f)
        {
            if (!_enabled) return;
            var clip = OneShot(freq, dur, "sine", vol);
            if (clip != null) _master.PlayOneShot(clip);
        }

        public void NoiseHit(float vol = 0.3f, float dur = 0.22f)
        {
            if (!_enabled) return;
            int sr = (int)sampleRate;
            var samples = new float[Mathf.FloorToInt(sr * dur)];
            for (int i = 0; i < samples.Length; i++)
                samples[i] = Random.Range(-1f, 1f) * Mathf.Pow(1f - i / (float)samples.Length, 2.2f);
            var clip = Decode(WavWriter.Write(samples, sr));
            if (clip != null) _master.PlayOneShot(clip, vol);
        }

        public void NitroBlast()
        {
            if (!_enabled) return;
            int sr = (int)sampleRate;
            var samples = new float[Mathf.FloorToInt(sr * 0.4f)];
            for (int i = 0; i < samples.Length; i++)
            {
                float t = i / (float)sr;
                float f = Mathf.Lerp(120f, 880f, t / 0.4f);
                samples[i] = Mathf.Sign(Mathf.Sin(t * Mathf.PI * 2 * f)) * (1f - t / 0.4f);
            }
            var clip = Decode(WavWriter.Write(samples, sr));
            if (clip != null) _master.PlayOneShot(clip, 0.16f);
        }

        public void CountdownBeep(bool go)
        {
            Blip(go ? 880f : 440f, go ? 0.3f : 0.14f, "square", 0.13f);
        }

        private AudioClip OneShot(float freq, float dur, string type, float vol)
        {
            int sr = (int)sampleRate;
            var samples = new float[Mathf.Max(1, Mathf.FloorToInt(sr * dur))];
            for (int i = 0; i < samples.Length; i++)
            {
                float t = i / (float)sr;
                samples[i] = type == "square"
                    ? Mathf.Sign(Mathf.Sin(t * Mathf.PI * 2 * freq))
                    : Mathf.Sin(t * Mathf.PI * 2 * freq);
                samples[i] *= Mathf.Lerp(0f, 1f, t / 0.012f) * Mathf.Pow(1f - t / dur, 2f);
            }
            return Decode(WavWriter.Write(samples, sr));
        }

        public bool Toggle()
        {
            _enabled = !_enabled;
            if (_master != null) _master.volume = _enabled ? 0.9f : 0f;
            return _enabled;
        }

        public bool Enabled { get { return _enabled; } }
    }
}
