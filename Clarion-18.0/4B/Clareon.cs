using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Clarion")]
[assembly: AssemblyProduct("Clarion Hybrid")]
[assembly: AssemblyCompany("Clarion")]
[assembly: AssemblyDescription("From Documents to Decisions")]
[assembly: AssemblyVersion("18.0.0.0")]

internal static class Clareon
{
    private const int DefaultPort = 47864;
    private static int port = DefaultPort;
    private static string Host { get { return "127.0.0.1:" + port.ToString(CultureInfo.InvariantCulture); } }
    private static string Address { get { return "http://" + Host + "/"; } }

    [STAThread]
    private static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        bool quiet = Array.IndexOf(args, "--no-browser") >= 0;
        int selectedPort;
        int flag = Array.IndexOf(args, "--workspace-port");
        if (quiet && flag >= 0 && flag + 1 < args.Length && int.TryParse(args[flag + 1], out selectedPort) && selectedPort >= 1024 && selectedPort <= 65535) port = selectedPort;
        bool firstInstance;
        using (var mutex = new Mutex(true, @"Local\RelayOperationsOffline" + (port == DefaultPort ? "" : port.ToString(CultureInfo.InvariantCulture)), out firstInstance))
        {
            if (!firstInstance)
            {
                if (!quiet) OpenWorkspace();
                return 0;
            }

            try
            {
                if(!quiet && Array.IndexOf(args,"--choose-company-folder")>=0){
                    using(var form=new Form{Text="Clarion company storage",Width=550,Height=245,StartPosition=FormStartPosition.CenterScreen}){
                        var current=CompanyStorage.Resolve(CompanyStorage.Root);
                        var label=new Label{Left=16,Top=12,Width=490,Height=95,Text="Current folder\r\n"+current+"\r\n\r\nMove the protected company and Incoming folder together. Choose a new name under the same private local directory. Leave blank for the default."};
                        var box=new TextBox{Left=16,Top=110,Width=490,MaxLength=40,AccessibleName="Company folder suffix"};
                        var ok=new Button{Left=210,Top=150,Width=180,Text="Confirm folder change",DialogResult=DialogResult.OK};
                        var cancel=new Button{Left=404,Top=150,Width=100,Text="Cancel",DialogResult=DialogResult.Cancel};
                        form.CancelButton=cancel;
                        form.Controls.AddRange(new Control[]{label,box,ok,cancel});
                        if(form.ShowDialog()!=DialogResult.OK)return 0;
                        var selected=CompanyStorage.Select(CompanyStorage.Root,box.Text.Trim(),delegate{});
                        MessageBox.Show("Company folder selected. Use its Incoming subfolder for future files.\r\n"+selected,"Clarion");
                    }
                }
                using (var site = new LocalWorkspace())
                using (var appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
                using (var tray = new NotifyIcon())
                using (var menu = new ContextMenuStrip())
                using (var gmail = new Gmail(menu, quiet))
                {
                    Company.GmailHealth=()=>gmail.Health;
                    if(!quiet){
                        var master=new ToolStripMenuItem();
                        Action update=delegate{
                            bool paused=site.Intake.StartsWith("paused");
                            gmail.SetDesktopPause(paused);
                            master.Text=paused?"Resume desktop automation":"Pause desktop automation";
                        };
                        master.Click+=(sender,actionEvent)=>{
                            try{site.ToggleIntake();update();}
                            catch(Exception e){MessageBox.Show(e.Message,"Intake setting unchanged");}
                        };
                        update();menu.Items.Add(master);
                    }
                    menu.Items.Add("Open Clarion", null, (sender, eventArgs) => OpenWorkspace());
                    menu.Items.Add("Company sign-in", null, (sender, eventArgs) => Process.Start(new ProcessStartInfo(Address+"?company"){UseShellExecute=true}));
                    menu.Items.Add("Add Clarion Hybrid to Start…", null, (sender, eventArgs) => AddStartShortcut());
                    menu.Items.Add("Quit Clarion", null, (sender, eventArgs) => Application.ExitThread());
                    tray.ContextMenuStrip = menu;
                    tray.Icon = appIcon ?? SystemIcons.Application;
                    tray.Text = "Clarion — From Documents to Decisions";
                    tray.DoubleClick += (sender, eventArgs) => OpenWorkspace();
                    tray.Visible = !quiet;
                    if (!quiet) OpenWorkspace();
                    Application.Run();
                    tray.Visible = false;
                }
                return 0;
            }
            catch (SocketException)
            {
                if (!quiet) MessageBox.Show("Clarion could not start its local workspace. Close any app using port " + port + " and reopen Clarion.", "Clarion", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return 1;
            }
            catch (Exception ex)
            {
                if (!quiet) MessageBox.Show(ex.Message, "Clarion", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            finally { mutex.ReleaseMutex(); }
        }
    }

    private static void AddStartShortcut()
    {
        string target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "Clarion Hybrid.lnk");
        string title = Application.ProductName + " " + Application.ProductVersion;
        if (MessageBox.Show("Create a Start menu shortcut to this Clarion Hybrid folder?", title, MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK) return;
        string staged = Path.Combine(Path.GetDirectoryName(target), Guid.NewGuid().ToString("N") + ".lnk");
        object shell = null, shortcut = null;
        try
        {
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
            shortcut = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[]{staged});
            shortcut.GetType().InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[]{Application.ExecutablePath});
            shortcut.GetType().InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[]{AppDomain.CurrentDomain.BaseDirectory});
            shortcut.GetType().InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
            System.Runtime.InteropServices.Marshal.ReleaseComObject(shortcut);
            shortcut = null;
            shortcut = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[]{staged});
            string path = (string)shortcut.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, shortcut, null);
            if (!File.Exists(staged) || !String.Equals(path, Application.ExecutablePath, StringComparison.OrdinalIgnoreCase))
                throw new IOException("Could not verify the new shortcut.");
            if (File.Exists(target)) File.Replace(staged,target,null);
            else File.Move(staged,target);
            MessageBox.Show("Clarion Hybrid is available from your Start menu.", title);
        }
        catch (Exception error) { MessageBox.Show(error.Message, title, MessageBoxButtons.OK, MessageBoxIcon.Warning); }
        finally
        {
            if(shortcut!=null) System.Runtime.InteropServices.Marshal.ReleaseComObject(shortcut);
            if(shell!=null) System.Runtime.InteropServices.Marshal.ReleaseComObject(shell);
            try { if(File.Exists(staged))File.Delete(staged); } catch(IOException){} catch(UnauthorizedAccessException){}
        }
    }

    private static void OpenWorkspace()
    {
        try { Process.Start(new ProcessStartInfo(Address) { UseShellExecute = true }); }
        catch { MessageBox.Show("Open " + Address + " in your browser to use Clarion.", "Clarion", MessageBoxButtons.OK, MessageBoxIcon.Information); }
    }

    private sealed class LocalWorkspace : IDisposable
    {
        private const string ContentPolicy = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; img-src 'self' data: blob:; media-src 'self' data: blob:; font-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
        private static readonly Dictionary<string, string> Mime = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            { ".html", "text/html; charset=utf-8" }, { ".css", "text/css; charset=utf-8" },
            { ".png", "image/png" }, { ".svg", "image/svg+xml" }, { ".ico", "image/x-icon" },
            { ".js", "text/javascript; charset=utf-8" }, { ".mjs", "text/javascript; charset=utf-8" },
            { ".wasm", "application/wasm" }, { ".json", "application/json" }, { ".txt", "text/plain; charset=utf-8" },
            { ".woff2", "font/woff2" }, { ".ttf", "font/ttf" }
        };
        private static readonly byte[] Missing = Encoding.UTF8.GetBytes("Page not found.");
        private readonly Dictionary<string, byte[]> assets;
        private readonly TcpListener listener;
        private readonly Company company=new Company(port);
        internal string Intake { get {return company.IntakeState;} }
        internal void ToggleIntake(){company.ToggleIntake();}
        private readonly LocalAi ai;

        public LocalWorkspace()
        {
            ai = new LocalAi(company);
            assets = ReadAssets();
            listener = new TcpListener(IPAddress.Loopback, port);
            listener.Start(32);
            new Thread(Listen) { IsBackground = true, Name = "Clareon loopback listener" }.Start();
        }

        private static Dictionary<string, byte[]> ReadAssets()
        {
            var result = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            using (var resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("ClareonAssets.zip"))
            {
                if (resource == null) throw new InvalidDataException("Clarion’s workspace files are missing from this copy.");
                using (var archive = new ZipArchive(resource, ZipArchiveMode.Read))
                {
                    foreach (var entry in archive.Entries)
                    {
                        if (entry.Name.Length == 0) continue;
                        using (var source = entry.Open())
                        using (var contents = new MemoryStream((int)entry.Length))
                        {
                            source.CopyTo(contents);
                            result.Add(entry.FullName.Replace('\\', '/'), contents.ToArray());
                        }
                    }
                }
            }
            return result;
        }

        private void Listen()
        {
            while (true)
            {
                try
                {
                    var client = listener.AcceptTcpClient();
                    ThreadPool.QueueUserWorkItem(ignored => Serve(client));
                }
                catch (SocketException) { return; }
                catch (ObjectDisposedException) { return; }
            }
        }

        private void Serve(TcpClient client)
        {
            using (client)
            {
                try
                {
                    client.ReceiveTimeout = 3500;
                    client.SendTimeout = 10000;
                    client.NoDelay = true;
                    using (var stream = client.GetStream())
                    {
                        byte[] prefix;
                        var request = ReadHeaders(stream,out prefix);
                        if (request == null) return;
                        var lines = request.Split(new[] { "\r\n" }, StringSplitOptions.None);
                        var first = lines[0].Split(' ');
                        if (first.Length != 3 || (first[0] != "GET" && first[0] != "HEAD" && first[0] != "POST")) return;
                        var host = Array.Find(lines, line => line.StartsWith("Host:", StringComparison.OrdinalIgnoreCase));
                        if (host == null || !String.Equals(host.Substring(5).Trim(), Host, StringComparison.OrdinalIgnoreCase)) return;

                        if(first[0]=="POST"){
                            Func<string,string> field=name=>{
                                var matches=Array.FindAll(lines,x=>x.StartsWith(name+":",StringComparison.OrdinalIgnoreCase));
                                return matches.Length==1?matches[0].Substring(name.Length+1).Trim():"";
                            };
                            int size;
                            bool inference=first[1]=="/local-ai";
                            if((!inference && first[1]!="/company") || field("Origin")!="http://"+Host || field("Content-Type")!="application/json" ||
                              field("X-Clareon")!="1" || !int.TryParse(field("Content-Length"),out size) || size<2 || size>(inference?16000:32000000) || size<prefix.Length)return;
                            var payload=new byte[size];
                            prefix.CopyTo(payload,0);
                            int offset=prefix.Length;
                            while(offset<size){int n=stream.Read(payload,offset,size-offset); if(n==0)return;offset+=n;}
                            var requestBody=Encoding.UTF8.GetString(payload);
                            var token=field("X-Session");
                            var answer=Encoding.UTF8.GetBytes(inference?ai.Handle(requestBody,token):company.Handle(requestBody,token));
                            var head=Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: "+answer.Length+"\r\n\r\n");
                            stream.Write(head,0,head.Length);stream.Write(answer,0,answer.Length);return;
                        }
                        var path = Uri.UnescapeDataString(first[1].Split('?')[0]);
                        var key = path == "/" ? "index.html" : path.TrimStart('/');
                        byte[] body;
                        bool found = assets.TryGetValue(key, out body);
                        if(key=="intake-state.txt"){body=Encoding.ASCII.GetBytes(Intake);found=true;}
                        if (!found) body = Missing;
                        string type;
                        if (!found) type = "text/plain; charset=utf-8";
                        else if (!Mime.TryGetValue(Path.GetExtension(key), out type)) type = "application/octet-stream";
                        var header = Encoding.ASCII.GetBytes("HTTP/1.1 " + (found ? "200 OK" : "404 Not Found") + "\r\nContent-Type: " + type +
                            "\r\nContent-Length: " + body.Length.ToString(CultureInfo.InvariantCulture) + "\r\nConnection: close\r\nCache-Control: no-store" +
                            "\r\nX-Content-Type-Options: nosniff\r\nCross-Origin-Resource-Policy: same-origin\r\nContent-Security-Policy: " + ContentPolicy + "\r\n\r\n");
                        stream.Write(header, 0, header.Length);
                        if (first[0] == "GET") stream.Write(body, 0, body.Length);
                    }
                }
                catch (IOException) { }
                catch (ArgumentException) { }
                catch (UriFormatException) { }
            }
        }

        private static string ReadHeaders(Stream stream,out byte[] prefix)
        {
            prefix=null;
            var buffer = new byte[16384];
            int total = 0;
            while (total < buffer.Length)
            {
                int count = stream.Read(buffer, total, buffer.Length - total);
                if (count == 0) break;
                int start = Math.Max(0, total - 3);
                total += count;
                for (int i = start; i + 3 < total; i++)
                {
                    if (buffer[i] == 13 && buffer[i + 1] == 10 && buffer[i + 2] == 13 && buffer[i + 3] == 10)
                    {
                        prefix=new byte[total-i-4]; Array.Copy(buffer,i+4,prefix,0,prefix.Length);
                        return Encoding.ASCII.GetString(buffer, 0, i);
                    }
                }
            }
            return null;
        }

        public void Dispose()
        {
            listener.Stop();ai.Dispose();company.Dispose();
        }
    }
}
