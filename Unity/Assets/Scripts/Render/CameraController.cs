// =========================================================
// Grand Race Auto — CameraController
// Top-down follow camera with look-ahead, speed-based zoom and
// impact shake, mirroring the original render camera.
// =========================================================
using UnityEngine;
using GrandRaceAuto.Core;

namespace GrandRaceAuto.Render
{
    public sealed class CameraController : MonoBehaviour
    {
        public float baseSize = 46f;       // orthographic half-height at zoom 1
        public float lookAheadBase = 80f;
        public float lookAheadSpeed = 0.30f;
        public float zoomMin = 0.88f, zoomMax = 1.24f;
        public float zoomSpeed = 2.2f;
        public float shakeDecay = 2.6f;
        public float shakeAmount = 18f;

        private CarState _car;
        private float _shake;
        private Vector2 _pos;
        private float _zoom;
        private bool _init;

        public void Follow(CarState car) { _car = car; _init = false; }
        public void Stop() { _car = null; }

        void LateUpdate()
        {
            if (_car == null) return;
            float sp = _car.Speed;
            float lookAhead = lookAheadBase + sp * lookAheadSpeed;
            float tx = _car.x + Mathf.Cos(_car.angle) * lookAhead * 0.55f;
            float ty = _car.y + Mathf.Sin(_car.angle) * lookAhead * 0.55f;

            float k = 1f - Mathf.Exp(-Time.deltaTime * 7f);
            if (!_init) { _pos = new Vector2(tx, ty); _init = true; }
            else _pos = Vector2.Lerp(_pos, new Vector2(tx, ty), k);

            float punch = _car.boostPunch * 0.05f;
            float targetZoom = Mathf.Clamp(0.92f + sp / 3600f, zoomMin, zoomMax) * (1f + punch);
            _zoom = Mathf.Lerp(_zoom, targetZoom, 1f - Mathf.Exp(-Time.deltaTime * zoomSpeed));

            if (_car.bump > 0.05f) _shake = Mathf.Min(1f, _car.bump);
            _shake = Mathf.Max(0f, _shake - Time.deltaTime * shakeDecay);

            float sx = (Random.Range(-0.5f, 0.5f)) * _shake * shakeAmount;
            float sy = (Random.Range(-0.5f, 0.5f)) * _shake * shakeAmount;
            transform.position = new Vector3(_pos.x + sx, _pos.y + sy, -10f);
            camera.orthographicSize = baseSize / _zoom;
        }
    }
}
