// Запускатель для Sloppy.exe: страница лежит внутри файла, показывает её Edge или Chrome.
// Собирается компилятором из .NET Framework, поэтому здесь только C# 5.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Sloppy")]
[assembly: AssemblyProduct("Sloppy")]
[assembly: AssemblyVersion("1.0.0.0")]

static class Launcher {
  [STAThread]
  static void Main(string[] args) {
    try {
      string page = Path.Combine(Unpack(), "index.html"), browser = FindBrowser();
      if (browser == null) { Process.Start(page); return; } // откроет браузер по умолчанию, но обычной вкладкой и без параметров
      string url = new Uri(page).AbsoluteUri;
      if (args.Length > 0) url += "?" + Uri.EscapeUriString(string.Join("&", args)); // Sloppy.exe only=mandelbrot fps=30
      Process.Start(new ProcessStartInfo(browser, "--app=\"" + url + "\"") { UseShellExecute = false });
    } catch (Exception e) {
      MessageBox.Show("Не удалось запустить: " + e.Message, "Sloppy", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
  }

  // Браузеру нужны настоящие файлы. Распаковываем один раз на каждую сборку, отметка пишется последней:
  // если распаковка прервётся, в следующий раз она начнётся заново.
  static string Unpack() {
    Assembly exe = Assembly.GetExecutingAssembly();
    // Папка и замок со старым названием программы: новая сборка обновляет прежнюю распаковку, а не заводит вторую
    string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FractalGenerator");
    string mark = Path.Combine(dir, "build.txt"), build = exe.ManifestModule.ModuleVersionId.ToString();
    using (Mutex one = new Mutex(false, "FractalGenerator.Unpack")) { // два быстрых запуска подряд не должны писать одни и те же файлы
      try { one.WaitOne(); } catch (AbandonedMutexException) { }
      try {
        if (File.Exists(mark) && File.ReadAllText(mark) == build && File.Exists(Path.Combine(dir, "index.html"))) return dir;
        foreach (string name in exe.GetManifestResourceNames()) {
          string file = Path.Combine(dir, name.Replace('/', '\\'));
          Directory.CreateDirectory(Path.GetDirectoryName(file));
          using (Stream from = exe.GetManifestResourceStream(name)) using (Stream to = File.Create(file)) from.CopyTo(to);
        }
        File.WriteAllText(mark, build);
        return dir;
      } finally { one.ReleaseMutex(); }
    }
  }

  static string FindBrowser() {
    foreach (string name in new[] { "msedge.exe", "chrome.exe" })
      foreach (string root in new[] { "HKEY_CURRENT_USER", "HKEY_LOCAL_MACHINE" }) {
        string path = Registry.GetValue(root + @"\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + name, "", null) as string;
        if (path != null && File.Exists(path = path.Trim('"'))) return path;
      }
    return null;
  }
}
