using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using System.Threading;

// Standard-user companion. It only answers "is one of these policy-listed executables running?" and "are documented VM markers present?".
// No hooks, terminate/kill, command lines, window titles, file or network access, shell changes or arbitrary commands.
// Protocol (ASCII lines on inherited pipes, each <= 256 chars, authenticated by a per-launch secret):
//   ARM <secret> <mainPid> <lifetimeMs>   FORBID <secret> <n> <name.exe>   SCAN <secret> <n>   RELEASE <secret> 0
//   VM <secret> <n>
// Replies: READY <secret> | MATCH <n> <name.exe> <verified|unverified> | DONE <n>
//          VMSIGNAL <n> <firmware-vendor|system-model|guest-driver> | VMDONE <n> <complete|incomplete>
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

    const uint QueryLimited = 0x1000;
    const int MaxNames = 64;
    static readonly Regex Name = new Regex("^[A-Za-z0-9][A-Za-z0-9._-]{0,62}\\.exe$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static readonly object Gate = new object();
    static readonly HashSet<string> Names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    static readonly Stopwatch Clock = Stopwatch.StartNew();
    static string secret;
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
    static void Main() {
        // The lease: the companion ends by itself even if main never releases it.
        Timer lease = null;
        try {
            string[] init = ReadBounded().Split(' ');
            if (init.Length != 4 || init[0] != "ARM" || init[1].Length != 64) throw new Exception();
            foreach (char c in init[1]) if (!Uri.IsHexDigit(c)) throw new Exception();
            int mainPid = int.Parse(init[2]);
            long lifetime = long.Parse(init[3]);
            if (lifetime < 1000 || lifetime > 300000) throw new Exception();
            using (Process me = Process.GetCurrentProcess()) {
                // Only the launching client may drive this process; a recycled or unrelated parent is rejected.
                if (Parent(me) != mainPid) throw new Exception();
                using (Process main = Process.GetProcessById(mainPid)) {
                    if (main.HasExited || main.StartTime.ToUniversalTime() > me.StartTime.ToUniversalTime()) throw new Exception();
                }
            }
            secret = init[1];
            lease = new Timer(delegate { Environment.Exit(71); }, null, (int)lifetime, Timeout.Infinite);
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
                } else throw new Exception();
            }
        } catch { Environment.Exit(70); }
        finally { if (lease != null) lease.Dispose(); }
    }
}
