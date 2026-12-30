using System;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("逐昼 · 离乡")]
[assembly: System.Reflection.AssemblyProduct("逐昼 Demo")]
[assembly: System.Reflection.AssemblyCompany("CobbWayne")]
[assembly: System.Reflection.AssemblyVersion("1.0.2.0")]

sealed class Flight : Form {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    readonly WebView2 view = new WebView2();
    const string Page = "https://flight.invalid/demo/departure/index.html";
    Rectangle previous;
    FormWindowState oldState;

    [STAThread]
    static void Main() {
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        Application.Run(new Flight());
    }

    Flight() {
        Text = "逐昼 · 离乡    |    Demo";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(9,19,29);
        var area = Screen.PrimaryScreen.WorkingArea;
        int width = Math.Min(1440, Math.Min(area.Width*9/10, (area.Height-80)*16/9));
        ClientSize = new Size(width, width*9/16);
        MinimumSize = new Size(640,400);
        StartPosition = FormStartPosition.CenterScreen;
        view.Dock = DockStyle.Fill;
        view.DefaultBackgroundColor = BackColor;
        Controls.Add(view);
        Shown += Launch;
        Deactivate += delegate {
            if (!view.IsDisposed && view.CoreWebView2 != null) view.CoreWebView2.PostWebMessageAsString("pause");
        };
    }

    void Fullscreen() {
        if (FormBorderStyle != FormBorderStyle.None) {
            oldState = WindowState;
            var monitor = Screen.FromControl(this);
            WindowState = FormWindowState.Normal;
            previous = Bounds;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = monitor.Bounds;
        } else {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = previous;
            WindowState = oldState;
        }
        view.Focus();
    }

    async void Launch(object sender, EventArgs args) {
        try {
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "CobbWayne", "Departure", "Profile");
            var options = new CoreWebView2EnvironmentOptions("--autoplay-policy=no-user-gesture-required");
            var env = await CoreWebView2Environment.CreateAsync(null, profile, options);
            await view.EnsureCoreWebView2Async(env);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsPinchZoomEnabled = false;
            core.SetVirtualHostNameToFolderMapping("flight.invalid",Path.Combine(Application.StartupPath,"content"),
                CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting += (s,e) => { e.Cancel = e.Uri != Page; };
            core.NewWindowRequested += (s,e) => { e.Handled = true; };
            core.WebMessageReceived += (s,e) => {
                if (e.Source == Page && e.TryGetWebMessageAsString() == "fullscreen") Fullscreen();
            };
            core.Navigate(Page);
            view.Focus();
        } catch (Exception error) {
            if (IsDisposed) return;
            MessageBox.Show(this, "无法启动游戏。请检查 Microsoft Edge WebView2 运行时是否已安装。\n" + error.Message,
                Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
            Close();
        }
    }
}
