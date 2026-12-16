using System;
using System.IO;
using System.Diagnostics;
using System.Reflection;
using System.Windows.Forms;
[assembly: AssemblyTitle("DocPack")]
[assembly: AssemblyCompany("Aaditya Budakoti")]
[assembly: AssemblyProduct("DocPack")]
[assembly: AssemblyVersion("1.0.0.0")]

class DocPack {
    [STAThread]
    static int Main(string[] args) {
        bool test = args.Length == 1 && args[0] == "--self-test";
        if (args.Length == 1 && args[0] == "--version") return 0;
        try {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string python = Path.Combine(root, "runtime", "python.exe");
            if (!File.Exists(python) || !File.Exists(Path.Combine(root, "docpack", "static", "app.js")))
                throw new IOException("DocPack is incomplete. Run setup again or extract the entire portable archive.");
            string command = test ? "-B -m docpack.selftest" : "-B -m docpack ui";
            if (!test && args.Length > 0) {
                if (args.Length != 1 || !args[0].EndsWith(".pdf", StringComparison.OrdinalIgnoreCase) ||
                    args[0].Contains("\"") || !File.Exists(args[0]))
                    throw new IOException("Open one PDF at a time. For several files, use Add files in DocPack.");
                command += " --open \"" + Path.GetFullPath(args[0]) + "\"";
            }
            var start = new ProcessStartInfo(python, command) {
                WorkingDirectory = root, CreateNoWindow = true, UseShellExecute = false
            };
            start.EnvironmentVariables["PYTHONUTF8"] = "1";
            using (var p = Process.Start(start)) {
                p.WaitForExit();
                if (p.ExitCode != 0 && !test)
                    throw new IOException("DocPack closed unexpectedly. Try DocPack.bat for diagnostic output.");
                return p.ExitCode;
            }
        } catch (Exception e) {
            if (!test) MessageBox.Show(e.Message, "DocPack", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
