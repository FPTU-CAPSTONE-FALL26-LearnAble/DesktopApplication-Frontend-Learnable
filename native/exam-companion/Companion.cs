using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using System.Threading;

// Standard-user companion. It answers "is one of these policy-listed executables running?", "are documented VM markers present?"
// and, on request, suppresses a short fixed list of ordinary app-switching shortcuts (including Precision Touchpad multi-finger
// shortcuts) with a low-level keyboard hook and disables fullscreen touch edge swipes on the exam window's HWND.
// The hook never records or reports keystrokes: it only counts suppressed shortcuts by name. Screen-reader navigation/typing
// (such as NVDA) is never touched. No terminate/kill, command lines, window titles, file or network access, OS/registry shell
// changes or arbitrary commands.
// Protocol (ASCII lines on inherited pipes, each <= 256 chars, authenticated by a per-launch secret):
//   ARM <secret> <mainPid> <lifetimeMs>   FORBID <secret> <n> <name.exe>   SCAN <secret> <n>   RELEASE <secret> 0
//   VM <secret> <n>   INPUT <secret> <n> <check|enforce|restore> [hwnd]   INPUTPROBE <secret> <n>
// Replies: READY <secret> | MATCH <n> <name.exe> <verified|unverified> | DONE <n>
//          INPUTREADY <n> <ok|failed> | INPUTEVENT <n> <blocked|observed> <kind> <count> | INPUTDONE <n> <healthy|unhealthy>
//          VMSIGNAL <n> <firmware-vendor|system-model|guest-driver> | VMDONE <n> <complete|incomplete>
// Hook: `check` installs a pass-through hook, proves it receives input and removes it. `enforce` keeps an enforcing hook,
// temporarily disables HKCU Precision Touchpad 3/4-finger gestures (with a crash-safe backup key) and, when given the owning
// process's HWND, sets System.EdgeGesture.DisableTouchWhenFullscreen on that window (best-effort). `restore` recovers any
// leftover touchpad backup from a prior unclean exit without installing a hook. Either check/enforce proves itself by injecting
// an unused key (F24) that only that hook swallows. The hook, touchpad settings and window property are restored by RELEASE,
// by the lease, by loss of the pipe, by process death, and by a dead-man timer if main stops probing for 5 seconds. Callbacks do no
// I/O; they only classify and count.
// Blocked (physical or injected): Alt+Tab, Alt+Esc, Ctrl+Esc, the Windows key, Win+Tab, Win+D/S/Q/A/N, Ctrl+Win+Left/Right, Alt+F4.
// Never blocked: Ctrl+Shift+Esc (Task Manager, reported as observed), Ctrl+Alt+Shift+F12 (demo escape), screen-reader modifiers
// (Insert, CapsLock) and non-switching injected input. Ctrl+Alt+Del cannot be intercepted.
// VM markers are coarse heuristics read from standard-user-readable registry keys (firmware strings, guest driver
// services). Only the marker kind is reported, never the underlying strings. No CPUID/hypervisor-bit probe is used
// because a Windows host with virtualization-based security also sets it.
class Companion {
    [StructLayout(LayoutKind.Sequential)] struct BasicInfo {
        public IntPtr Reserved1, Peb, Reserved2a, Reserved2b, Pid, ParentPid;
    }
    [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr handle, int info, ref BasicInfo value, int size, out int returned);
    [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint access, bool inherit, int pid);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool QueryFullProcessImageName(IntPtr handle, int flags, StringBuilder name, ref int size);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    delegate IntPtr HookProc(int code, IntPtr wParam, IntPtr lParam);
    [StructLayout(LayoutKind.Sequential)] struct Msg { public IntPtr Hwnd; public uint Message; public IntPtr WParam, LParam; public uint Time; public int X, Y; }
    [StructLayout(LayoutKind.Sequential)] struct MouseInput { public int Dx, Dy; public uint Data, Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Sequential)] struct KeyInput { public ushort Vk, Scan; public uint Flags, Time; public IntPtr Extra; }
    [StructLayout(LayoutKind.Explicit)] struct InputUnion { [FieldOffset(0)] public MouseInput Mouse; [FieldOffset(0)] public KeyInput Key; }
    [StructLayout(LayoutKind.Sequential)] struct Input { public uint Type; public InputUnion Union; }
    [DllImport("user32.dll", SetLastError = true)] static extern IntPtr SetWindowsHookEx(int id, HookProc proc, IntPtr module, uint thread);
    [DllImport("user32.dll")] static extern bool UnhookWindowsHookEx(IntPtr hook);
    [DllImport("user32.dll")] static extern IntPtr CallNextHookEx(IntPtr hook, int code, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern int GetMessage(out Msg msg, IntPtr hwnd, uint min, uint max);
    [DllImport("user32.dll")] static extern bool PostThreadMessage(uint thread, uint message, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
    [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint count, Input[] inputs, int size);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool AttachThreadInput(uint from, uint to, bool attach);
    [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd, IntPtr after, int x, int y, int cx, int cy, uint flags);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll", SetLastError = true)] static extern bool SystemParametersInfo(uint action, uint param, ref TouchpadParameters value, uint winIni);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern IntPtr SendMessageTimeout(IntPtr hwnd, uint msg, IntPtr wParam, string lParam, uint flags, uint timeout, out IntPtr result);
    [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);

    [StructLayout(LayoutKind.Sequential)]
    struct TouchpadParameters {
        public uint VersionNumber, MaxSupportedContacts, LegacyFeatures, Flags1, Flags2, Sensitivity, CursorSpeed, FeedbackIntensity, ClickForce, RightClickWidth, RightClickHeight;
    }
    const uint SpiGetTouchpadParameters = 0x00AE, SpiSetTouchpadParameters = 0x00AF, SpifUpdateAndSend = 0x0003;
    const uint WmSettingChange = 0x001A, SmtoAbortIfHung = 0x0002;
    const string TouchpadKeyPath = @"Software\Microsoft\Windows\CurrentVersion\PrecisionTouchPad";
    const string TouchpadBackupPath = @"Software\LearnAble\ExamLockdown\TouchpadBackup";
    const string AbsentSentinel = "__ABSENT__";
    static readonly string[] TouchpadGestureValues = { "ThreeFingerSlideEnabled", "ThreeFingerTapEnabled", "FourFingerSlideEnabled", "FourFingerTapEnabled", "EnableEdgy" };

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    struct PropertyKey { public Guid FmtId; public uint Pid; }
    [StructLayout(LayoutKind.Explicit, Size = 24)]
    struct PropVariant { [FieldOffset(0)] public ushort Vt; [FieldOffset(8)] public short BoolVal; }
    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IPropertyStore {
        int GetCount(out uint count);
        int GetAt(uint index, out PropertyKey key);
        int GetValue(ref PropertyKey key, out PropVariant value);
        int SetValue(ref PropertyKey key, ref PropVariant value);
        int Commit();
    }
    [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid riid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ppv);

    static readonly Guid IidPropertyStore = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
    static readonly PropertyKey EdgeGestureDisableTouchWhenFullscreen = new PropertyKey {
        FmtId = new Guid("32CE38B2-2C9A-41B1-9BC5-B3784394AA44"),
        Pid = 2,
    };

    const uint QueryLimited = 0x1000;
    const int MaxNames = 64;
    static readonly Regex Name = new Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,62}\\.exe$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly object Gate = new object();
    static readonly HashSet<string> Names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    static readonly Stopwatch Clock = Stopwatch.StartNew();
    static string secret;
    static int ownerPid;
    static int sequence;

    static int Parent(Process process) {
        BasicInfo info = new BasicInfo(); int returned;
        if (NtQueryInformationProcess(process.Handle, 0, ref info, Marshal.SizeOf(info), out returned) != 0) throw new Exception();
        return info.ParentPid.ToInt32();
    }
    static string ReadBounded() {
        var value = new StringBuilder();
        while (true) {
            int c = Console.In.Read();
            if (c == -1) throw new Exception();
            if (c == '\n') return value.ToString();
            if (c == '\r' || value.Length >= 256) throw new Exception();
            value.Append((char)c);
        }
    }
    static void Write(string line) { Console.Out.WriteLine(line); Console.Out.Flush(); }

    // Verified: a same-user process whose readable image path ends in exactly the listed name and lies outside the OS directory.
    // Unverified: that name was seen but its image could not be read (elevated or protected), so the name alone proves nothing.
    // Processes under the Windows directory are operating-system components and are never reported.
    static string Identity(Process process, string name, string windows) {
        IntPtr handle = IntPtr.Zero;
        try {
            handle = OpenProcess(QueryLimited, false, process.Id);
            if (handle == IntPtr.Zero) return "unverified";
            var path = new StringBuilder(1024); int size = path.Capacity;
            if (!QueryFullProcessImageName(handle, 0, path, ref size)) return "unverified";
            string full = path.ToString();
            if (full.StartsWith(windows, StringComparison.OrdinalIgnoreCase)) return "os";
            return string.Equals(Path.GetFileName(full), name, StringComparison.OrdinalIgnoreCase) ? "verified" : "unverified";
        } catch { return "unverified"; }
        finally { if (handle != IntPtr.Zero) CloseHandle(handle); }
    }
    static void Scan(int n) {
        string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows).TrimEnd('\\') + "\\";
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (Process process in Process.GetProcesses()) {
            try {
                string name = process.ProcessName + ".exe";
                if (!Names.Contains(name)) continue;
                string identity = Identity(process, name, windows);
                if (identity == "os") continue;
                string prior;
                if (!result.TryGetValue(name, out prior) || identity == "verified") result[name] = identity;
            } catch { } finally { process.Dispose(); }
        }
        foreach (var match in result) Write("MATCH " + n + " " + match.Key + " " + match.Value);
        Write("DONE " + n);
    }
    static readonly string[] VendorMarkers = { "vmware", "virtualbox", "innotek", "qemu", "xen", "parallels", "bochs", "kvm", "bhyve" };
    static readonly string[] ModelMarkers = { "virtual machine", "virtualbox", "vmware", "kvm", "qemu", "hvm domu", "parallels", "standard pc (q35", "standard pc (i440fx" };
    // Guest-side only: host-side components such as VMware's vmci or VirtualBox's VBoxDrv exist on physical machines that merely run VMs.
    static readonly string[] GuestDrivers = { "VBoxGuest", "VBoxSF", "VBoxMouse", "VBoxVideo", "vmhgfs", "vmmouse", "vmtools", "VMTools", "vm3dmp", "vioscsi", "viostor", "netkvm", "xenbus", "prl_tg", "prl_fs" };
    static bool Contains(string value, string[] markers) {
        // Whole-word match so short tokens such as "xen" or "kvm" do not fire inside unrelated OEM strings.
        foreach (string marker in markers) if (Regex.IsMatch(value, "(?<![A-Za-z0-9])" + Regex.Escape(marker) + "(?![A-Za-z0-9])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)) return true;
        return false;
    }
    // Reads one firmware string; returns null when it cannot be read, which makes the whole check incomplete.
    static string Firmware(RegistryKey bios, string name) {
        try { object value = bios == null ? null : bios.GetValue(name); return value as string; } catch { return null; }
    }
    static void VmCheck(int n) {
        bool complete = true;
        var found = new List<string>();
        try {
            using (RegistryKey bios = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DESCRIPTION\System\BIOS")) {
                string vendor = Firmware(bios, "SystemManufacturer"), biosVendor = Firmware(bios, "BIOSVendor"), model = Firmware(bios, "SystemProductName");
                if (vendor == null && biosVendor == null) complete = false;
                else if ((vendor != null && Contains(vendor, VendorMarkers)) || (biosVendor != null && Contains(biosVendor, VendorMarkers))) found.Add("firmware-vendor");
                // Microsoft's manufacturer string alone is also used by physical Surface devices, so only the model counts.
                if (model == null) complete = false;
                else if (Contains(model, ModelMarkers)) found.Add("system-model");
            }
        } catch { complete = false; }
        try {
            using (RegistryKey services = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services")) {
                if (services == null) complete = false;
                else foreach (string driver in GuestDrivers) {
                    using (RegistryKey key = services.OpenSubKey(driver)) { if (key != null) { found.Add("guest-driver"); break; } }
                }
            }
        } catch { complete = false; }
        foreach (string kind in found) Write("VMSIGNAL " + n + " " + kind);
        Write("VMDONE " + n + " " + (complete ? "complete" : "incomplete"));
    }

    // ---- Keyboard hook ----
    // Kinds in report order. Indices 0-5 are suppressed; 6 is only observed.
    static readonly string[] InputKinds = { "alt-tab", "alt-esc", "ctrl-esc", "windows-key", "windows-tab", "alt-f4", "task-manager" };
    static readonly int[] InputCounts = new int[InputKinds.Length];
    static readonly object HookGate = new object();
    static readonly IntPtr Marker = new IntPtr(0x4C41 + new Random().Next(1, 0x7FFF));
    static HookProc hookProc;
    static IntPtr hookHandle = IntPtr.Zero;
    static uint hookThread;
    static Thread hookWorker;
    static volatile int hookMode;      // 0 none, 1 pass-through check, 2 enforcing
    static volatile int markerSeen;
    static volatile bool winSwallowed;   // a Windows key press this hook swallowed; GetAsyncKeyState cannot see it
    static IntPtr edgeHwnd = IntPtr.Zero;
    static bool touchpadDisabled;
    static long lastPing;

    static bool Down(int vk) { return (GetAsyncKeyState(vk) & 0x8000) != 0; }
    static bool IsOwnedWindow(IntPtr hwnd) {
        if (hwnd == IntPtr.Zero) return false;
        uint pid;
        return GetWindowThreadProcessId(hwnd, out pid) != 0 && (int)pid == ownerPid;
    }
    static bool HasSessionExplorer(int sessionId) {
        foreach (Process p in Process.GetProcessesByName("explorer")) {
            try { if (p.SessionId == sessionId && !p.HasExited) return true; }
            catch { }
            finally { p.Dispose(); }
        }
        return false;
    }
    // Restarting explorer.exe hands it the foreground and draws a new taskbar over the exam window, and Windows refuses a plain
    // SetForegroundWindow from a process that is not in front. Attaching to the foreground thread's input queue lets the
    // request through. Waits for the new taskbar first (it appears after the process does), then keeps the exam window in
    // front for a short settling period. Bounded, best effort, and only ever for a window owned by the exam process.
    static void ReclaimForeground(IntPtr hwnd) {
        if (!IsOwnedWindow(hwnd)) return;
        try {
            for (int waited = 0; waited < 2000 && FindWindow("Shell_TrayWnd", null) == IntPtr.Zero; waited += 100) Thread.Sleep(100);
            uint me = GetCurrentThreadId();
            for (int attempt = 0; attempt < 12; attempt++) {
                IntPtr front = GetForegroundWindow();
                if (front == hwnd && attempt >= 3) break;
                uint pid;
                uint frontThread = front == IntPtr.Zero ? 0 : GetWindowThreadProcessId(front, out pid);
                bool attached = frontThread != 0 && frontThread != me && AttachThreadInput(me, frontThread, true);
                try {
                    SetWindowPos(hwnd, new IntPtr(-1), 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040); // topmost, no move/size, show
                    BringWindowToTop(hwnd);
                    SetForegroundWindow(hwnd);
                } finally { if (attached) AttachThreadInput(me, frontThread, false); }
                Thread.Sleep(150);
            }
        } catch { }
        finally { Interlocked.Exchange(ref lastPing, Environment.TickCount); }
    }
    // Restarts explorer.exe once in the current session so Windows 11 reloads HKCU PrecisionTouchPad 3/4-finger gesture flags.
    // Ensures explorer.exe is running again before returning (even if AutoRestartShell is disabled).
    static void RestartExplorer() {
        try {
            int sessionId;
            using (Process me = Process.GetCurrentProcess()) sessionId = me.SessionId;
            bool killedAny = false;
            foreach (Process p in Process.GetProcessesByName("explorer")) {
                try {
                    if (p.SessionId != sessionId) continue;
                    p.Kill();
                    p.WaitForExit(1500);
                    killedAny = true;
                } catch { }
                finally { p.Dispose(); }
            }
            if (!killedAny) return;
            for (int waited = 0; waited < 1000; waited += 100) {
                if (HasSessionExplorer(sessionId)) break;
                Thread.Sleep(100);
            }
            if (!HasSessionExplorer(sessionId)) {
                string explorerPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "explorer.exe");
                Process.Start(new ProcessStartInfo { FileName = explorerPath, UseShellExecute = false });
                for (int waited = 0; waited < 1000; waited += 100) {
                    if (HasSessionExplorer(sessionId)) break;
                    Thread.Sleep(100);
                }
            }
        } catch { }
        finally { Interlocked.Exchange(ref lastPing, Environment.TickCount); }
    }
    // Notifies Windows Precision Touchpad & Shell to reload HKCU touchpad settings, restarting explorer.exe once so 3/4-finger
    // gesture changes take effect immediately on Windows 11.
    static void NotifyTouchpadSettingsChanged(bool restartShell) {
        try {
            var p = new TouchpadParameters { VersionNumber = 1 };
            uint size = (uint)Marshal.SizeOf(typeof(TouchpadParameters));
            if (SystemParametersInfo(SpiGetTouchpadParameters, size, ref p, 0))
                SystemParametersInfo(SpiSetTouchpadParameters, size, ref p, SpifUpdateAndSend);
        } catch { }
        try {
            IntPtr result;
            SendMessageTimeout(new IntPtr(0xFFFF), WmSettingChange, IntPtr.Zero, "PrecisionTouchPad", SmtoAbortIfHung, 500, out result);
        } catch { }
        if (restartShell) RestartExplorer();
    }
    // Best-effort: backs up and disables Windows Precision Touchpad 3- and 4-finger gestures under HKCU (standard user).
    // Only runs when enforcing on a real window owned by mainPid; preserves any existing backup from a prior unclean exit.
    static void DisableTouchpadGestures(IntPtr hwnd) {
        if (touchpadDisabled || !IsOwnedWindow(hwnd)) return;
        try {
            using (RegistryKey ptp = Registry.CurrentUser.OpenSubKey(TouchpadKeyPath, true)) {
                if (ptp == null) return;
                bool hasBackup;
                using (RegistryKey existing = Registry.CurrentUser.OpenSubKey(TouchpadBackupPath, false)) { hasBackup = existing != null; }
                if (!hasBackup) {
                    using (RegistryKey backup = Registry.CurrentUser.CreateSubKey(TouchpadBackupPath)) {
                        if (backup == null) return;
                        foreach (string name in TouchpadGestureValues) {
                            object current = ptp.GetValue(name);
                            if (current is int) backup.SetValue(name, (int)current, RegistryValueKind.DWord);
                            else backup.SetValue(name, AbsentSentinel, RegistryValueKind.String);
                        }
                    }
                }
                foreach (string name in TouchpadGestureValues) ptp.SetValue(name, 0, RegistryValueKind.DWord);
                touchpadDisabled = true;
            }
            NotifyTouchpadSettingsChanged(true);
            ReclaimForeground(hwnd);
        } catch { }
    }
    // Restores Precision Touchpad 3- and 4-finger gesture values from the backup key and removes the backup.
    // Safe to call repeatedly and on startup recovery after a crash or power loss.
    static void RestoreTouchpadGestures(bool forceCheckBackup) {
        if (!touchpadDisabled && !forceCheckBackup) return;
        touchpadDisabled = false;
        bool restored = false;
        try {
            using (RegistryKey backup = Registry.CurrentUser.OpenSubKey(TouchpadBackupPath, false)) {
                if (backup == null) return;
                using (RegistryKey ptp = Registry.CurrentUser.OpenSubKey(TouchpadKeyPath, true)) {
                    if (ptp != null) {
                        foreach (string name in TouchpadGestureValues) {
                            object saved = backup.GetValue(name);
                            if (saved is int) ptp.SetValue(name, (int)saved, RegistryValueKind.DWord);
                            else if ((saved as string) == AbsentSentinel) ptp.DeleteValue(name, false);
                        }
                        restored = true;
                    }
                }
            }
            Registry.CurrentUser.DeleteSubKeyTree(TouchpadBackupPath, false);
        } catch { }
        if (restored) NotifyTouchpadSettingsChanged(true);
    }
    // Best-effort: sets or clears System.EdgeGesture.DisableTouchWhenFullscreen on a window owned by mainPid.
    // Never fails enforcement or throws; only affects the exam window while fullscreen and never modifies OS settings.
    static void SetEdgeGesture(IntPtr hwnd, bool disable) {
        if (hwnd == IntPtr.Zero) return;
        IPropertyStore store = null;
        try {
            uint pid;
            if (GetWindowThreadProcessId(hwnd, out pid) == 0 || (int)pid != ownerPid) return;
            Guid iid = IidPropertyStore;
            if (SHGetPropertyStoreForWindow(hwnd, ref iid, out store) != 0 || store == null) return;
            PropertyKey key = EdgeGestureDisableTouchWhenFullscreen;
            PropVariant value = new PropVariant();
            if (disable) { value.Vt = 11; value.BoolVal = -1; }      // VT_BOOL, VARIANT_TRUE
            else { value.Vt = 0; }                                    // VT_EMPTY (remove property)
            store.SetValue(ref key, ref value);
            store.Commit();
        } catch { }
        finally { if (store != null) try { Marshal.ReleaseComObject(store); } catch { } }
    }
    static void ClearEdgeGesture() {
        IntPtr hwnd = edgeHwnd;
        edgeHwnd = IntPtr.Zero;
        if (hwnd != IntPtr.Zero) SetEdgeGesture(hwnd, false);
    }
    // Returns the kind index to suppress or observe, or -1. Pure classification; nothing is recorded or logged.
    static int Classify(int vk, int flags) {
        bool alt = (flags & 0x20) != 0;
        bool ctrl = Down(0x11), shift = Down(0x10);
        bool win = winSwallowed || Down(0x5B) || Down(0x5C);
        if (vk == 0x5B || vk == 0x5C) return 3;                       // Windows key
        if (vk == 0x09) { if (alt) return 0; if (win) return 4; return -1; }
        if (vk == 0x1B) {
            if (alt) return 1;
            if (ctrl && shift) return 6;                              // Task Manager: left available, observed only
            if (ctrl) return 2;
            return -1;
        }
        if (vk == 0x73 && alt) return 5;                              // Alt+F4
        // Swallow companion keys of touchpad/shell Win shortcuts while Win is held/swallowed so stray input never reaches the exam:
        // Win+D (Show Desktop), Win+S/Q (Search), Win+A/N (Action/Notification Center), Ctrl+Win+Left/Right (Virtual Desktops).
        if (win && (vk == 0x44 || vk == 0x53 || vk == 0x51 || vk == 0x41 || vk == 0x4E || vk == 0x25 || vk == 0x27)) return 3;
        return -1;
    }
    static IntPtr HookCallback(int code, IntPtr wParam, IntPtr lParam) {
        if (code < 0) return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
        try {
            int vk = Marshal.ReadInt32(lParam, 0), flags = Marshal.ReadInt32(lParam, 8);
            IntPtr extra = Marshal.ReadIntPtr(lParam, 16);
            if ((flags & 0x12) != 0 && extra == Marker) {             // our own liveness probe
                markerSeen = 1;
                return (IntPtr)1;
            }
            if (hookMode == 2) {
                int kind = Classify(vk, flags);
                if (kind >= 0) {
                    int message = wParam.ToInt32();
                    bool down = message == 0x100 || message == 0x104;
                    if (vk == 0x5B || vk == 0x5C) {
                        // Only release a Windows key whose press we swallowed; one already held when the hook started is passed through.
                        if (down) winSwallowed = true;
                        else if (!winSwallowed) return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
                        else winSwallowed = false;
                    }
                    if (down) Interlocked.Increment(ref InputCounts[kind]);
                    if (kind != 6) return (IntPtr)1;
                }
            }
        } catch { }
        return CallNextHookEx(IntPtr.Zero, code, wParam, lParam);
    }
    static void UnhookOnly() {
        lock (HookGate) {
            hookMode = 0;
            winSwallowed = false;
            Thread worker = hookWorker; uint thread = hookThread;
            hookWorker = null; hookThread = 0;
            if (worker != null) {
                PostThreadMessage(thread, 0x12, IntPtr.Zero, IntPtr.Zero);   // WM_QUIT ends the pump, which unhooks
                if (!worker.Join(1500) && hookHandle != IntPtr.Zero) { UnhookWindowsHookEx(hookHandle); hookHandle = IntPtr.Zero; }
            }
        }
    }
    static void Uninstall() {
        lock (HookGate) {
            UnhookOnly();
            ClearEdgeGesture();
            RestoreTouchpadGestures(false);
        }
    }
    // The hook runs on its own thread with its own pump so the stdin loop can never delay it.
    static bool Install(int mode) {
        lock (HookGate) {
            UnhookOnly();
            for (int i = 0; i < InputCounts.Length; i++) Interlocked.Exchange(ref InputCounts[i], 0);
            markerSeen = 0;
            hookMode = mode;
            var ready = new ManualResetEvent(false);
            bool installed = false;
            hookWorker = new Thread(delegate () {
                hookThread = GetCurrentThreadId();
                hookProc = HookCallback;
                using (Process me = Process.GetCurrentProcess())
                    hookHandle = SetWindowsHookEx(13, hookProc, GetModuleHandle(me.MainModule.ModuleName), 0);
                installed = hookHandle != IntPtr.Zero;
                ready.Set();
                if (!installed) return;
                Msg msg;
                while (GetMessage(out msg, IntPtr.Zero, 0, 0) > 0) { }
                UnhookWindowsHookEx(hookHandle); hookHandle = IntPtr.Zero;
            });
            hookWorker.IsBackground = true;
            hookWorker.Start();
            if (!ready.WaitOne(2000) || !installed) { Uninstall(); return false; }
            Interlocked.Exchange(ref lastPing, Environment.TickCount);
            return true;
        }
    }
    // Injects an unused key tagged with this process's marker; only a live hook swallows it.
    static bool SelfTest() {
        markerSeen = 0;
        var inputs = new Input[2];
        for (int i = 0; i < 2; i++) {
            inputs[i].Type = 1;
            inputs[i].Union.Key.Vk = 0x87;                           // VK_F24
            inputs[i].Union.Key.Flags = i == 0 ? 0u : 2u;
            inputs[i].Union.Key.Extra = Marker;
        }
        if (SendInput(2, inputs, Marshal.SizeOf(typeof(Input))) != 2) return false;
        for (int waited = 0; waited < 500; waited += 10) { if (markerSeen == 1) return true; Thread.Sleep(10); }
        return markerSeen == 1;
    }
    static void InputInstall(int n, string mode, IntPtr hwnd) {
        if (mode == "restore") {
            lock (HookGate) { RestoreTouchpadGestures(true); }
            Write("INPUTREADY " + n + " ok");
            return;
        }
        bool ok = Install(mode == "enforce" ? 2 : 1) && SelfTest();
        if (mode == "check" || !ok) Uninstall();
        else {
            lock (HookGate) {
                if (hwnd != IntPtr.Zero) { edgeHwnd = hwnd; SetEdgeGesture(hwnd, true); }
                DisableTouchpadGestures(hwnd);
            }
        }
        Write("INPUTREADY " + n + " " + (ok ? "ok" : "failed"));
    }
    static void InputProbe(int n) {
        Interlocked.Exchange(ref lastPing, Environment.TickCount);
        bool healthy = hookMode == 2 && hookHandle != IntPtr.Zero && SelfTest();
        for (int i = 0; i < InputKinds.Length; i++) {
            int count = Interlocked.Exchange(ref InputCounts[i], 0);
            if (count > 0) Write("INPUTEVENT " + n + " " + (i == 6 ? "observed" : "blocked") + " " + InputKinds[i] + " " + Math.Min(count, 999999));
        }
        Write("INPUTDONE " + n + " " + (healthy ? "healthy" : "unhealthy"));
    }
    static void Main() {
        // The lease: the companion ends by itself even if main never releases it.
        Timer lease = null, deadman = null;
        try {
            string[] init = ReadBounded().Split(' ');
            if (init.Length != 4 || init[0] != "ARM" || init[1].Length != 64) throw new Exception();
            foreach (char c in init[1]) if (!Uri.IsHexDigit(c)) throw new Exception();
            int mainPid = int.Parse(init[2]);
            long lifetime = long.Parse(init[3]);
            // Bounded by the restriction lease, which never exceeds the 6-hour ceiling (PRODUCTION_LEASE_MAX_MS).
            if (lifetime < 1000 || lifetime > 21600000) throw new Exception();
            using (Process me = Process.GetCurrentProcess()) {
                // Only the launching client may drive this process; a recycled or unrelated parent is rejected.
                if (Parent(me) != mainPid) throw new Exception();
                using (Process main = Process.GetProcessById(mainPid)) {
                    if (main.HasExited || main.StartTime.ToUniversalTime() > me.StartTime.ToUniversalTime()) throw new Exception();
                }
            }
            secret = init[1];
            ownerPid = mainPid;
            lease = new Timer(delegate { Uninstall(); Environment.Exit(71); }, null, (int)lifetime, Timeout.Infinite);
            // An enforcing hook must not outlive a main process that stopped probing (hung, or gone without closing the pipe).
            deadman = new Timer(delegate {
                if (hookMode == 2 && unchecked(Environment.TickCount - (int)Interlocked.Read(ref lastPing)) > 5000) { Uninstall(); Environment.Exit(72); }
            }, null, 1000, 1000);
            Write("READY " + secret);
            while (true) {
                string[] message = ReadBounded().Split(' ');
                if (message.Length < 3 || message[1] != secret) throw new Exception();
                if (message[0] == "RELEASE" && message.Length == 3 && message[2] == "0") return;
                int n = int.Parse(message[2]);
                if (n <= sequence) throw new Exception();
                sequence = n;
                if (message[0] == "FORBID" && message.Length == 4) {
                    if (!Name.IsMatch(message[3]) || (Names.Count >= MaxNames && !Names.Contains(message[3]))) throw new Exception();
                    Names.Add(message[3]);
                } else if (message[0] == "SCAN" && message.Length == 3) {
                    Scan(n);
                } else if (message[0] == "VM" && message.Length == 3) {
                    VmCheck(n);
                } else if (message[0] == "INPUT" && (message.Length == 4 || (message.Length == 5 && message[3] == "enforce")) && (message[3] == "check" || message[3] == "enforce" || message[3] == "restore")) {
                    IntPtr hwnd = IntPtr.Zero;
                    if (message.Length == 5) {
                        long rawHwnd = long.Parse(message[4]);
                        if (rawHwnd <= 0) throw new Exception();
                        hwnd = new IntPtr(rawHwnd);
                    }
                    InputInstall(n, message[3], hwnd);
                } else if (message[0] == "INPUTPROBE" && message.Length == 3) {
                    InputProbe(n);
                } else throw new Exception();
            }
        } catch { Environment.Exit(70); }
        finally { Uninstall(); if (deadman != null) deadman.Dispose(); if (lease != null) lease.Dispose(); }
    }
}
