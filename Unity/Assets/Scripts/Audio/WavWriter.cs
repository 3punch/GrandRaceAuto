// =========================================================
// Grand Race Auto — WAV writer
// Builds 16-bit PCM WAV byte arrays from float samples so the
// engine can synthesize audio at runtime with no asset files.
// =========================================================
using System;
using System.IO;
using UnityEngine;

namespace GrandRaceAuto.Audio
{
    public static class WavWriter
    {
        public static byte[] Write(float[] samples, int sampleRate)
        {
            int dataLen = samples.Length * 2;
            using (var ms = new MemoryStream())
            {
                using (var w = new BinaryWriter(ms))
                {
                    w.Write("RIFF".ToCharArray());
                    w.Write(36 + dataLen);
                    w.Write("WAVE".ToCharArray());
                    w.Write("fmt ".ToCharArray());
                    w.Write(16);            // subchunk size
                    w.Write((short)1);      // PCM
                    w.Write((short)1);      // mono
                    w.Write(sampleRate);
                    w.Write(sampleRate * 2); // byte rate
                    w.Write((short)2);      // block align
                    w.Write((short)16);     // bits per sample
                    w.Write("data".ToCharArray());
                    w.Write(dataLen);
                    for (int i = 0; i < samples.Length; i++)
                    {
                        float s = Mathf.Clamp(samples[i], -1f, 1f);
                        w.Write((short)(s * 32767));
                    }
                }
                return ms.ToArray();
            }
        }
    }
}
