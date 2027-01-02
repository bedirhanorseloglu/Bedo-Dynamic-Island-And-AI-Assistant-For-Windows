// Build with scripts/build-album-meter.ps1. Only band envelopes leave this process.
using System;
using System.Runtime.InteropServices;
using System.Threading;

static class AlbumMeter {
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    class Devices {}
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Enumerator {
        void EnumAudioEndpoints();
        void GetDefaultAudioEndpoint(int flow, int role, out Device device);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Device {
        void Activate(ref Guid id, int context, IntPtr args, out Client client);
    }
    [ComImport, Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Client {
        void Initialize(int mode, uint flags, long duration, long period, IntPtr format, IntPtr session);
        void GetBufferSize();
        void GetStreamLatency();
        void GetCurrentPadding();
        void IsFormatSupported();
        void GetMixFormat(out IntPtr format);
        void GetDevicePeriod();
        void Start();
        void Stop();
        void Reset();
        void SetEventHandle();
        void GetService(ref Guid id, out Capture capture);
    }
    [ComImport, Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface Capture {
        void GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr pos, IntPtr time);
        void ReleaseBuffer(uint frames);
        void GetNextPacketSize(out uint frames);
    }

    // Two cascaded low-pass filters split the render mix around 180 Hz and 3.6 kHz.
    class Bands {
        readonly double a, b;
        double l1, l2, h1, h2, bass, mid, high;
        int count;
        public Bands(int rate) {
            a = 1 - Math.Exp(-2 * Math.PI * 180 / rate);
            b = 1 - Math.Exp(-2 * Math.PI * 3600 / rate);
        }
        public void Add(double x) {
            l1 += a * (x - l1);
            l2 += a * (l1 - l2);
            h1 += b * (x - h1);
            h2 += b * (h1 - h2);
            bass += l2 * l2;
            mid += (h2 - l2) * (h2 - l2);
            high += (x - h1) * (x - h1);
            count++;
        }
        int Level(double sum) {
            return (int)Math.Min(255, Math.Sqrt(sum / Math.Max(1, count)) * 1250);
        }
        public void Flush() {
            Console.WriteLine("{0},{1},{2}", Level(bass), Level(mid), Level(high));
            bass = mid = high = count = 0;
        }
    }

    [MTAThread]
    static unsafe int Main(string[] args) {
        if (args.Length == 1 && args[0] == "--test") {
            foreach (int freq in new int[] { 0, 60, 1000, 10000 }) {
                var sample = new Bands(48000);
                for (int i = 0; i < 4800; i++) sample.Add(.1 * Math.Sin(2 * Math.PI * freq * i / 48000));
                sample.Flush();
            }
            return 0;
        }
        try {
            if (args.Length != 1) return 2;
            var parent = System.Diagnostics.Process.GetProcessById(int.Parse(args[0]));
            parent.Exited += delegate { Environment.Exit(0); };
            parent.EnableRaisingEvents = true;
            Device device;
            ((Enumerator)new Devices()).GetDefaultAudioEndpoint(0, 0, out device);
            Guid id = typeof(Client).GUID;
            Client client;
            device.Activate(ref id, 23, IntPtr.Zero, out client);
            IntPtr fmt;
            client.GetMixFormat(out fmt);
            int channels = Marshal.ReadInt16(fmt, 2);
            int rate = Marshal.ReadInt32(fmt, 4);
            int bits = Marshal.ReadInt16(fmt, 14);
            int tag = Marshal.ReadInt16(fmt);
            if (tag == -2) tag = Marshal.ReadInt32(fmt, 24);
            if (channels < 1 || !((tag == 3 && bits == 32) || (tag == 1 && bits == 16))) return 2;
            client.Initialize(0, 0x20000, 1500000, 0, fmt, IntPtr.Zero);
            Marshal.FreeCoTaskMem(fmt);
            id = typeof(Capture).GUID;
            Capture capture;
            client.GetService(ref id, out capture);
            var bands = new Bands(rate);
            client.Start();
            while (true) {
                Thread.Sleep(40);
                uint frames, flags;
                IntPtr data;
                while (true) {
                    capture.GetNextPacketSize(out frames);
                    if (frames == 0) break;
                    capture.GetBuffer(out data, out frames, out flags, IntPtr.Zero, IntPtr.Zero);
                    if ((flags & 2) == 0 && data != IntPtr.Zero) {
                        for (int i = 0; i < frames * channels; i += channels) {
                            int j = channels > 1 ? i + 1 : i;
                            bands.Add(tag == 3 ? (((float*)data)[i] + ((float*)data)[j]) * .5
                                               : (((short*)data)[i] + ((short*)data)[j]) / 65536.0);
                        }
                    }
                    capture.ReleaseBuffer(frames);
                }
                bands.Flush();
            }
        } catch { return 1; }
    }
}
