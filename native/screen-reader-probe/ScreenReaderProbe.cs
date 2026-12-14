using System;
using System.Runtime.InteropServices;
using System.Threading;

// Standard-user helper. Reports one bit: Windows' screen reader flag (SPI_GETSCREENREADER), which Narrator, NVDA and JAWS
// set while they run. Chromium's own accessibility flag also turns on for other tools that read the screen, so the app
// asks this one first. Prints ON, OFF or UNKNOWN once at start and again on each change, checking once a second.
// Reads nothing else, takes no arguments and accepts no commands: it exits when its stdin closes (the app is gone)
// or when it can no longer write.
class ScreenReaderProbe {
    [DllImport("user32.dll", SetLastError = true)] static extern bool SystemParametersInfo(uint action, uint param, out int value, uint winIni);
    const uint SpiGetScreenReader = 0x0046;

    static string Read() {
        int on;
        return SystemParametersInfo(SpiGetScreenReader, 0, out on, 0) ? (on != 0 ? "ON" : "OFF") : "UNKNOWN";
    }

    static void Main() {
        var parent = new Thread(() => {
            try { while (Console.In.Read() != -1) { } } catch { }
            Environment.Exit(0);
        });
        parent.IsBackground = true;
        parent.Start();
        string last = null;
        while (true) {
            string now = Read();
            if (now != last) {
                try { Console.Out.WriteLine(now); Console.Out.Flush(); } catch { Environment.Exit(0); }
                last = now;
            }
            Thread.Sleep(1000);
        }
    }
}
