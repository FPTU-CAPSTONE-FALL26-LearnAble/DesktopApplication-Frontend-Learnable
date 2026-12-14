using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

// No hooks, shell changes, network, files, arbitrary commands or PID-based killing.
class Watchdog {
    [StructLayout(LayoutKind.Sequential)] struct BasicInfo {
        public IntPtr Reserved1, Peb, Reserved2a, Reserved2b, Pid, ParentPid;
    }
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr handle, int info, ref BasicInfo value, int size, out int returned);
    [DllImport("kernel32.dll")] static extern bool TerminateProcess(IntPtr handle, uint code);
    [DllImport("kernel32.dll")] static extern ulong GetTickCount64();
    static readonly object Gate = new object();
    static readonly Stopwatch Clock = Stopwatch.StartNew();
    static Process main, renderer;
    static string secret;
    static long healthy;
    static int sequence;
    static bool armed, stopped;
    static ulong deadline;
    // Demo cap by default; a production session may name a longer lease, never above the compiled ceiling.
    const long DemoLease = 300000, LeaseCeiling = 21600000;
    static long lease = DemoLease;

    static int Parent(Process process) {
        BasicInfo info = new BasicInfo(); int returned;
        if (NtQueryInformationProcess(process.Handle, 0, ref info, Marshal.SizeOf(info), out returned) != 0) throw new Exception();
        return info.ParentPid.ToInt32();
    }
    static string ReadBounded() {
        var value = new System.Text.StringBuilder();
        while (true) {
            int c = Console.In.Read();
            if (c == -1) throw new Exception();
            if (c == '\n') return value.ToString();
            if (c == '\r' || value.Length >= 256) throw new Exception();
            value.Append((char)c);
        }
    }
    static void Recover(string reason) {
        // Handles were opened and checked before READY and remain held until exit.
        try { Console.Out.WriteLine(reason); Console.Out.Flush(); } catch { }
        if (renderer != null) TerminateProcess(renderer.Handle, 70);
        if (main != null) TerminateProcess(main.Handle, 70);
        Environment.Exit(70);
    }
    static void Main() {
        // The timer is independent of blocked pipe reads and of the Electron event loop.
        var timer = new Timer(delegate {
            lock (Gate) {
                if (stopped) return;
                if (Clock.ElapsedMilliseconds >= lease || (armed && GetTickCount64() >= deadline)) {
                    if (armed) Recover("EXPIRED"); else Environment.Exit(71);
                }
                if (Clock.ElapsedMilliseconds - healthy >= 10000) {
                    if (armed) Recover("UNHEALTHY"); else Environment.Exit(71);
                }
            }
        }, null, 100, 100);
        try {
            string[] init = ReadBounded().Split(' ');
            if ((init.Length != 5 && init.Length != 6) || init[0] != "ARM" || init[1].Length != 64) throw new Exception();
            foreach (char c in init[1]) if (!Uri.IsHexDigit(c)) throw new Exception();
            int mainPid = int.Parse(init[2]), rendererPid = int.Parse(init[3]);
            if (Parent(Process.GetCurrentProcess()) != mainPid || mainPid == rendererPid) throw new Exception();
            main = Process.GetProcessById(mainPid);
            renderer = Process.GetProcessById(rendererPid);
            // Materialize retained handles BEFORE checking parentage/image identity.
            IntPtr mh = main.Handle, rh = renderer.Handle;
            DateTime watchdogStarted = Process.GetCurrentProcess().StartTime.ToUniversalTime();
            DateTime mainStarted = main.StartTime.ToUniversalTime();
            // A recycled parent PID cannot precede this already-created watchdog.
            if (mainStarted > watchdogStarted || renderer.StartTime.ToUniversalTime() < mainStarted || renderer.StartTime.ToUniversalTime() > watchdogStarted || main.HasExited || renderer.HasExited) throw new Exception();
            if (Parent(renderer) != mainPid || main.MainModule.FileName != renderer.MainModule.FileName) throw new Exception();
            lock (Gate) {
                if (init.Length == 6) { lease = long.Parse(init[5]); if (lease < DemoLease || lease > LeaseCeiling) throw new Exception(); }
                deadline = ulong.Parse(init[4]);
                ulong now = GetTickCount64();
                if (deadline <= now || deadline - now > (ulong)lease) throw new Exception();
                secret = init[1]; armed = true; healthy = Clock.ElapsedMilliseconds;
                Console.Out.WriteLine("READY " + secret); Console.Out.Flush();
            }
            while (true) {
                string[] message = ReadBounded().Split(' ');
                lock (Gate) {
                    if (message.Length != 3 || message[1] != secret) throw new Exception();
                    if (message[0] == "RELEASE" && message[2] == "0") { stopped = true; return; }
                    int next = int.Parse(message[2]);
                    if (message[0] != "HEALTH" || next <= sequence) throw new Exception();
                    sequence = next; healthy = Clock.ElapsedMilliseconds;
                }
            }
        } catch { lock (Gate) { if (armed) Recover("CHANNEL_LOST"); } }
        finally { timer.Dispose(); }
    }
}
