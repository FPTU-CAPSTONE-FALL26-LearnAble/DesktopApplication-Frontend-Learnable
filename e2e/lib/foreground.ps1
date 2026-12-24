# Puts a window in front and prints True when Windows agrees. Windows refuses this to background programs unless a key
# was just pressed, so Alt is tapped first. Without it NVDA goes on reading whichever window was in front.
param([Parameter(Mandatory)][long]$Handle)
Add-Type -Namespace LA -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
'@
$h = [IntPtr]$Handle
for ($i = 0; $i -lt 5 -and [LA.Win]::GetForegroundWindow() -ne $h; $i++) {
    [LA.Win]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [void][LA.Win]::SetForegroundWindow($h); [LA.Win]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 300
}
[LA.Win]::GetForegroundWindow() -eq $h
