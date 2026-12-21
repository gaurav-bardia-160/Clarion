using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// Native only. The browser reads selected files and never receives OAuth credentials.
internal sealed class Gmail : IDisposable
{
    internal class Settings
    {
        public string Client, Secret, Refresh, Sender, Label, Folder, Subject, Page;
        public bool Attachments, Paused, Pending;
        public string Recipient, Thread, Query, After, Before, Types;
        public bool IncludeCc;
        public int Minutes = 10;
        public List<string> Seen = new List<string>();
    }
    private const string Scope = "https://www.googleapis.com/auth/gmail.readonly";
    private const string Messages = "https://gmail.googleapis.com/gmail/v1/users/me/messages";
    private static readonly string DirectoryPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Clareon");
    private static readonly string Config = Path.Combine(DirectoryPath, "gmail.dat");
    private readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 24000000, RecursionLimit = 40 };
    private readonly HttpClient http = new HttpClient(new HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
        { Timeout = TimeSpan.FromSeconds(45), MaxResponseContentBufferSize = 24000000 };
    private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 600000 };
    private readonly ToolStripMenuItem status, connect, sync, pause, disconnect;
    internal string Health {
      get{
        var value=status==null?"":status.Text??"";
        if(value.StartsWith("Access denied")||value.StartsWith("Check ")||value.StartsWith("Reconnect")||value.StartsWith("Unable")||value.StartsWith("Could not")||value.StartsWith("No network"))return "Review tray connection";
        if(settings==null)return "Disconnected";
        return settings.Paused?"Paused":settings.Pending?"Queued":"Configured locally";
      }
    }
    private Settings settings;
    private CancellationTokenSource job;
    private readonly System.Windows.Forms.Timer networkTimer = new System.Windows.Forms.Timer { Interval=30000 };
    private static bool Link(){
        try{return System.Net.NetworkInformation.NetworkInterface.GetIsNetworkAvailable();}catch{return false;}
    }
    internal static string LinkStatus(Settings config,bool available){
        if(config==null)return "Disconnected";
        if(config.Paused)return "Paused";
        if(!available)return config.Pending?"No network interface · check queued":"No network interface · scheduled";
        return config.Pending?"Network available · check queued":"Network available · Gmail unverified";
    }
    internal static bool Due(Settings config,bool available,bool busy){
        return config!=null && !config.Paused && config.Pending && available && !busy;
    }
    internal static void QueueState(Settings config,bool pending,Action<Settings> store){
        bool before=config.Pending;
        if(before==pending)return;
        config.Pending=pending;
        try{store(config);}catch{config.Pending=before;throw;}
    }
    bool desktopPaused;
    internal void SetDesktopPause(bool value){
        desktopPaused=value;
        if(value&&job!=null)job.Cancel();
        Update();
    }
    private bool lastLink;
    private DateTime retryAfter;


    internal Gmail(ContextMenuStrip menu, bool quiet)
    {
        var group = new ToolStripMenuItem("Gmail intake");
        menu.Items.Add(group);
        status = new ToolStripMenuItem("Disconnected") { Enabled = false };
        connect = new ToolStripMenuItem("Connect or change filters…", null, async (sender, args) => await Start(true));
        sync = new ToolStripMenuItem("Check now", null, async (sender, args) => await Start(false));
        pause = new ToolStripMenuItem("Pause", null, (sender, args) => Toggle());
        disconnect = new ToolStripMenuItem("Disconnect locally", null, (sender, args) => Disconnect());
        group.DropDownItems.AddRange(new ToolStripItem[] { status, connect, sync, pause, disconnect });
        if (quiet) return;
        try
        {
            if (File.Exists(Config))
            {
                byte[] data = ProtectedData.Unprotect(File.ReadAllBytes(Config), null, DataProtectionScope.CurrentUser);
                settings = json.Deserialize<Settings>(Encoding.UTF8.GetString(data));
                status.Text = settings.Paused ? "Paused" : Schedule();
            }
        }
        catch { settings = null; status.Text = "Reconnect to restore access"; }
        lastLink=Link();
        if(settings!=null&&!settings.Paused)status.Text=LinkStatus(settings,lastLink)+" · "+Schedule();
        networkTimer.Tick+=async (sender,args)=>{
            bool available=Link();
            if(settings!=null&&job==null&&!settings.Paused){
                if(available!=lastLink)status.Text=LinkStatus(settings,available);
                if(Due(settings,available,false)&&(!lastLink||DateTime.UtcNow>=retryAfter))await Start(false);
            }
            lastLink=available;
        };
        networkTimer.Start();
        timer.Tick += async (sender, args) => await Start(false);
        Update();
    }

    internal static int Cadence(int minutes){return Math.Max(5,Math.Min(1440,minutes));}
    internal class GrantExpired:Exception{}
    internal static void CheckGrant(int code,bool refresh){
        if(code==401||code==403||refresh&&code==400)throw new GrantExpired();
    }
    private string Schedule() { return "Scheduled every " + settings.Minutes + " minutes"; }
    private void Update()
    {
        bool ready = settings != null && !settings.Paused;
        connect.Enabled = job == null && !desktopPaused;
        sync.Enabled = job == null && ready && !desktopPaused;
        pause.Enabled = settings != null || job != null;
        pause.Text = job != null ? "Cancel and pause" : ready ? "Pause" : "Resume";
        disconnect.Enabled = job == null && File.Exists(Config);
        if (ready) timer.Interval = Cadence(settings.Minutes) * 60000;
        timer.Enabled = job == null && ready && !desktopPaused;
    }

    private void Store(Settings next)
    {
        Directory.CreateDirectory(DirectoryPath);
        byte[] data = Encoding.UTF8.GetBytes(json.Serialize(next));
        string temporary = Config + ".tmp";
        File.WriteAllBytes(temporary, ProtectedData.Protect(data, null, DataProtectionScope.CurrentUser));
        if (File.Exists(Config)) File.Replace(temporary, Config, null);
        else File.Move(temporary, Config);
        settings = next;
    }

    private void Toggle()
    {
        if (job != null) job.Cancel();
        if (settings == null) return;
        settings.Paused = job != null || !settings.Paused;
        try { Store(settings); status.Text = settings.Paused ? "Paused" : Schedule(); }
        catch { settings.Paused = true; status.Text = "Could not save pause setting"; }
        Update();
    }

    private void Disconnect()
    {
        if (MessageBox.Show("Remove saved Gmail access from this PC? Imported files remain. Revoke the app in your Google account to end the grant.", "Clarion", MessageBoxButtons.OKCancel) != DialogResult.OK) return;
        try { File.Delete(Config); settings = null; status.Text = "Disconnected"; }
        catch { status.Text = "Unable to remove local settings"; }
        Update();
    }

    private async Task Start(bool configure)
    {
        if (desktopPaused || job != null || (!configure && (settings == null || settings.Paused))) return;
        job = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        var token = job.Token;
        Update();
        try
        {
            if (configure)
            {
                var next = Configure();
                if (next == null) return;
                status.Text = "Waiting for Google sign-in";
                await Authorise(next, token);
                token.ThrowIfCancellationRequested();
                Store(next);
            }
            QueueState(settings,true,Store);
            if(!Link()){status.Text=LinkStatus(settings,false);return;}
            retryAfter=DateTime.UtcNow.AddMinutes(Cadence(settings.Minutes));
            status.Text = "Checking selected messages…";
            int count = await Collect(settings, token);
            token.ThrowIfCancellationRequested();
            QueueState(settings,false,Store);
            status.Text = "Last successful check " + DateTime.Now.ToShortTimeString() + " · " + count + " new messages";
        }
        catch (GrantExpired) {
            status.Text="Access denied. Reconnect Gmail to resume.";
            if(!configure && settings!=null){
                settings.Paused=true;
                try{Store(settings);}catch{status.Text="Access denied. Unable to save pause.";}
            }
        }
        catch (OperationCanceledException) { status.Text = settings != null && settings.Paused ? "Paused" : "Check cancelled or timed out"; }
        catch (Exception error)
        {
            status.Text = error is IOException ? "Check folder access and available storage" :
                error is HttpRequestException ? "Check connection and Google permissions" : "Check desktop credentials and filters";
            if (configure) MessageBox.Show(status.Text + ". No credentials are shown in the log.", "Clarion");
        }
        finally { job.Dispose(); job = null; Update(); }
    }

    private Settings Configure()
    {
        using (var picker = new OpenFileDialog { Title = "Select Google Desktop OAuth client JSON", Filter = "Desktop client|*.json" })
        using (var folder = new FolderBrowserDialog { Description = "Select a dedicated local folder for authorised Gmail imports" })
        using (var form = new Form { Text = "Clarion · Gmail intake", Width = 550, Height = 740, StartPosition = FormStartPosition.CenterScreen,
            FormBorderStyle = FormBorderStyle.FixedDialog, MaximizeBox = false, MinimizeBox = false })
        {
            if (picker.ShowDialog() != DialogResult.OK || folder.ShowDialog() != DialogResult.OK) return null;
            if (new FileInfo(picker.FileName).Length > 64000 || folder.SelectedPath.StartsWith(@"\\")) throw new InvalidDataException();
            var client = (Dictionary<string,object>)json.DeserializeObject(File.ReadAllText(picker.FileName));
            var installed = (Dictionary<string,object>)client["installed"];
            var next = new Settings { Client = (string)installed["client_id"], Secret = (string)installed["client_secret"], Folder = folder.SelectedPath };
            if (!next.Client.EndsWith(".apps.googleusercontent.com", StringComparison.Ordinal)) throw new InvalidDataException();
            var layout = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, Padding = new Padding(16), AutoScroll = true };
            form.Controls.Add(layout);
            layout.Controls.Add(new Label { Width = 470, Height = 72, Text = "Google grants mailbox-wide read access. Clarion filters to the sender below and optional criteria. Matching text is saved locally while Clarion runs. Choose this same folder in Automation." });
            var boxes = new List<TextBox>();
            foreach (var label in new[] { "Senders or @domains, separated by commas (required)", "Gmail label ID (optional)", "Subject contains (optional)",
                "Approved To addresses (comma-separated)", "Selected thread IDs (comma-separated)", "Start date UTC, inclusive (YYYY-MM-DD)", "End date UTC, inclusive (YYYY-MM-DD)",
                "Additional Gmail search (optional)", "Check every 5–1440 minutes", "Attachment types (pdf, png, jpg)" })
            {
                layout.Controls.Add(new Label { Text = label, Width = 460 });
                var box = new TextBox { Width = 460, MaxLength = 150 };
                layout.Controls.Add(box);
                boxes.Add(box);
            }
            boxes[8].Text = "10";
            boxes[9].Text = "pdf,png,jpg";
            var copies=new CheckBox { Text="Include Cc for approved recipient matching", Width=460 };
            layout.Controls.Add(copies);
            var attachments = new CheckBox { Text = "Include PDF, PNG and JPEG attachments up to 6 MB per message", Width = 470 };
            layout.Controls.Add(attachments);
            layout.Controls.Add(new Button { Text = "Continue to Google", Width = 180, Height = 32, DialogResult = DialogResult.OK });
            if (form.ShowDialog() != DialogResult.OK) return null;
            next.Sender = boxes[0].Text.Trim().ToLowerInvariant();
            next.Label = boxes[1].Text.Trim();
            next.Subject = boxes[2].Text.Trim();
            next.Attachments = attachments.Checked;
            next.Recipient = boxes[3].Text.Trim();
            next.Thread = boxes[4].Text.Trim();
            next.After = boxes[5].Text.Trim();
            next.Before = boxes[6].Text.Trim();
            next.Query = boxes[7].Text.Trim();
            next.IncludeCc=copies.Checked;
            next.Types=boxes[9].Text.ToLowerInvariant().Trim();
            if(next.Attachments && next.Types.Split(',').Any(x=>!new[]{"pdf","png","jpg"}.Contains(x.Trim())))throw new InvalidDataException();
            if(next.Thread!="" && next.Thread.Split(',').Any(x=>!Regex.IsMatch(x.Trim(),"^[a-zA-Z0-9_-]{1,100}$")))throw new InvalidDataException();
            if(next.Recipient!="" && next.Recipient.Split(',').Any(x=>!Regex.IsMatch(x.Trim(),@"^[^@\s<>,]+@[^@\s<>,]+$")))throw new InvalidDataException();
            if(Directory.EnumerateFiles(next.Folder,"gmail-*.clareon-mail.json").Any())throw new InvalidDataException("Use a dedicated empty mail directory.");
            foreach (string sender in next.Sender.Split(','))
                if (!Regex.IsMatch(sender.Trim(), @"^[a-z0-9._%+-]*@[a-z0-9.-]+\.[a-z]+$")) throw new InvalidDataException();
            if (!Int32.TryParse(boxes[8].Text, out next.Minutes) || next.Minutes < 5 || next.Minutes > 1440) throw new InvalidDataException();
            if (Boundary(next.After,false) >= Boundary(next.Before,true)) throw new InvalidDataException();
            return next;
        }
    }

    private static string Encode(byte[] bytes) { return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+','-').Replace('/','_'); }
    private static string RandomValue()
    {
        var bytes = new byte[32];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(bytes);
        return Encode(bytes);
    }
    private async Task<string> Exchange(Settings config, Dictionary<string,string> fields, string key, CancellationToken token)
    {
        fields["client_id"] = config.Client;
        fields["client_secret"] = config.Secret;
        using (var response = await http.PostAsync("https://oauth2.googleapis.com/token", new FormUrlEncodedContent(fields), token))
        {
            CheckGrant((int)response.StatusCode,key=="access_token");
            response.EnsureSuccessStatusCode();
            var data = json.Deserialize<Dictionary<string,string>>(await response.Content.ReadAsStringAsync());
            if (!data.ContainsKey(key) || String.IsNullOrWhiteSpace(data[key])) throw new InvalidDataException();
            return data[key];
        }
    }
    private async Task Authorise(Settings config, CancellationToken token)
    {
        string state = RandomValue(), verifier = RandomValue(), challenge;
        using (var sha = SHA256.Create()) challenge = Encode(sha.ComputeHash(Encoding.ASCII.GetBytes(verifier)));
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        try
        {
            string redirect = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port + "/";
            string url = "https://accounts.google.com/o/oauth2/v2/auth?response_type=code&access_type=offline&prompt=consent&code_challenge_method=S256&state=" + state +
                "&code_challenge=" + challenge + "&client_id=" + Uri.EscapeDataString(config.Client) + "&scope=" + Uri.EscapeDataString(Scope) + "&redirect_uri=" + Uri.EscapeDataString(redirect);
            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
            string code;
            using (token.Register(listener.Stop))
            using (var socket = await listener.AcceptTcpClientAsync())
            using (token.Register(socket.Close))
            using (var stream = socket.GetStream())
            {
                var buffer = new byte[8192];
                int length = 0;
                string request;
                do {
                    int received = await stream.ReadAsync(buffer, length, buffer.Length - length, token);
                    if (received == 0) throw new InvalidDataException();
                    length += received;
                    request = Encoding.ASCII.GetString(buffer, 0, length);
                } while (!request.Contains("\r\n\r\n"));
                if (!request.StartsWith("GET /?", StringComparison.Ordinal)) throw new InvalidDataException();
                var query = HttpUtility.ParseQueryString(request.Split(' ')[1].Substring(2));
                code = query["code"];
                if (query["state"] != state || String.IsNullOrEmpty(code)) throw new InvalidDataException();
                byte[] reply = Encoding.ASCII.GetBytes("HTTP/1.1 200 OK\r\nCache-Control: no-store\r\nContent-Type: text/plain\r\nConnection: close\r\n\r\nReturn to the Clarion tray menu to check connection status.");
                await stream.WriteAsync(reply, 0, reply.Length, token);
            }
            config.Refresh = await Exchange(config, new Dictionary<string,string> { {"code",code},{"code_verifier",verifier},{"redirect_uri",redirect},{"grant_type","authorization_code"} }, "refresh_token", token);
        }
        finally { listener.Stop(); }
    }

    internal class Part
    {
        public string mimeType { get; set; } public string filename { get; set; }
        public Body body { get; set; }
        public Header[] headers { get; set; }
        public Part[] parts { get; set; }
    }
    internal class Header { public string name { get; set; } public string value { get; set; } }
    internal class Body { public string data { get; set; } public string attachmentId { get; set; } public int size { get; set; } }
    internal class Message { public string id { get; set; } public string threadId { get; set; } public string internalDate { get; set; } public string[] labelIds { get; set; } public Part payload { get; set; } }
    internal class Page { public Message[] messages { get; set; } public string nextPageToken { get; set; } }

    private static long Boundary(string date, bool end)
    {
        if (String.IsNullOrEmpty(date)) return end ? Int64.MaxValue : 0;
        var day = DateTime.ParseExact(date, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture);
        return (day.AddDays(end ? 1 : 0).Ticks - new DateTime(1970,1,1).Ticks) / TimeSpan.TicksPerMillisecond;
    }
    private static bool RecipientMatches(Header[] headers, string recipient,bool copies)
    {
        if (String.IsNullOrEmpty(recipient)) return true;
        var recipients = new System.Net.Mail.MailAddressCollection();
        try
        {
            foreach (var h in headers.Where(h=>String.Equals(h.name,"To",StringComparison.OrdinalIgnoreCase)||copies&&String.Equals(h.name,"Cc",StringComparison.OrdinalIgnoreCase)))
                recipients.Add(h.value);
        }
        catch { return false; }
        return recipients.Any(item=>recipient.Split(',').Any(x=>item.Address.Equals(x.Trim(),StringComparison.OrdinalIgnoreCase)));
    }
    internal static bool Matches(Settings filter, Message message)
    {
        if (message.payload == null || message.payload.headers == null || String.IsNullOrWhiteSpace(filter.Sender)) return false;
        var headers = message.payload.headers;
        var senders = headers.Where(h => String.Equals(h.name,"From",StringComparison.OrdinalIgnoreCase)).ToArray();
        if (senders.Length != 1) return false;
        string raw = (senders[0].value ?? "").Trim();
        var match = Regex.Match(raw, @"^[^<>,]*<([^<>]+)>$");
        string address = match.Success ? match.Groups[1].Value : raw;
        if (!Regex.IsMatch(address, @"^[^@\s<>,]+@[^@\s<>,]+$")) return false;
        if (!String.IsNullOrEmpty(filter.Thread) && !filter.Thread.Split(',').Any(x=>x.Trim()==message.threadId)) return false;
        if (!String.IsNullOrEmpty(filter.After) || !String.IsNullOrEmpty(filter.Before)) {
            long time;
            if (!Int64.TryParse(message.internalDate, out time) || time < Boundary(filter.After,false) || time >= Boundary(filter.Before,true)) return false;
        }
        return filter.Sender.Split(',').Select(x=>x.Trim()).Any(x=>x.StartsWith("@") ?
            address.EndsWith(x,StringComparison.OrdinalIgnoreCase) : address.Equals(x,StringComparison.OrdinalIgnoreCase)) &&
            RecipientMatches(headers,filter.Recipient,filter.IncludeCc) &&
            (String.IsNullOrEmpty(filter.Label) || (message.labelIds ?? new string[0]).Contains(filter.Label)) &&
            (String.IsNullOrEmpty(filter.Subject) || headers.Any(h => String.Equals(h.name,"Subject",StringComparison.OrdinalIgnoreCase) &&
                (h.value ?? "").IndexOf(filter.Subject,StringComparison.OrdinalIgnoreCase) >= 0));
    }
    internal static bool AcceptAttachment(Settings config,Part part){
        var extension=part.mimeType=="application/pdf"?"pdf":part.mimeType=="image/png"?"png":part.mimeType=="image/jpeg"?"jpg":"";
        return config.Attachments && extension!="" && (config.Types??"pdf,png,jpg").Split(',').Any(t=>t.Trim()==extension);
    }
    internal static string Query(Settings config)
    {
        string search = "{" + String.Join(" ", config.Sender.Split(',').Select(x=>"from:" + x.Trim())) + "}";
        if (!String.IsNullOrEmpty(config.After)) search += " after:" + (Boundary(config.After,false)/1000 - 1);
        if (!String.IsNullOrEmpty(config.Before)) search += " before:" + Boundary(config.Before,true)/1000;
        if (!String.IsNullOrEmpty(config.Query)) search += " (" + config.Query + ")";
        string query = "?maxResults=50&q=" + Uri.EscapeDataString(search);
        if (!String.IsNullOrEmpty(config.Label)) query += "&labelIds=" + Uri.EscapeDataString(config.Label);
        if (!String.IsNullOrEmpty(config.Page)) query += "&pageToken=" + Uri.EscapeDataString(config.Page);
        return query;
    }
    internal class ExpiredPage:Exception{}
    internal static async Task<Page> Next(Settings config,Func<string,Task<Page>> request,Action<Settings> persist){
        try{return await request(Query(config));}
        catch(ExpiredPage){
            if(String.IsNullOrEmpty(config.Page))throw;
            var stale=config.Page;
            config.Page=null;
            try{persist(config);}catch{config.Page=stale;throw;}
        }
        return await request(Query(config));
    }
    private async Task<T> Get<T>(string path, string access, CancellationToken token)
    {
        using (var request = new HttpRequestMessage(HttpMethod.Get, Messages + path))
        {
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access);
            using (var response = await http.SendAsync(request, token))
            {
                if(typeof(T)==typeof(Page)&&response.StatusCode==HttpStatusCode.BadRequest&&path.Contains("&pageToken="))throw new ExpiredPage();
                CheckGrant((int)response.StatusCode,false);
                response.EnsureSuccessStatusCode();
                return json.Deserialize<T>(await response.Content.ReadAsStringAsync());
            }
        }
    }
    internal static IEnumerable<Part> Leaves(Part part)
    {
        if (!String.IsNullOrEmpty(part.filename) || part.parts == null) yield return part;
        else foreach (var child in part.parts) foreach (var leaf in Leaves(child)) yield return leaf;
    }
    private async Task<int> Collect(Settings config, CancellationToken token)
    {
        if (!Directory.Exists(config.Folder)) throw new DirectoryNotFoundException();
        string access = await Exchange(config, new Dictionary<string,string> { {"refresh_token",config.Refresh},{"grant_type","refresh_token"} }, "access_token", token);
        return await CollectPage(config,token,q=>Get<Page>(q,access,token),q=>Get<Message>(q,access,token),q=>Get<Body>(q,access,token),Store);
    }
    internal static async Task<int> CollectPage(Settings config,CancellationToken token,
        Func<string,Task<Page>> list,Func<string,Task<Message>> read,Func<string,Task<Body>> attachment,Action<Settings> persist)
    {
        if(config.Paused)return 0;
        token.ThrowIfCancellationRequested();
        var json=new JavaScriptSerializer{MaxJsonLength=24000000,RecursionLimit=40};
        var page = await Next(config,list,persist);
        var known = new HashSet<string>(config.Seen);
        int count = 0;
        foreach (var stub in page.messages ?? new Message[0])
        {
            token.ThrowIfCancellationRequested();
            if(stub==null || String.IsNullOrEmpty(stub.id) || known.Contains(stub.id) || !Regex.IsMatch(stub.id, "^[a-zA-Z0-9_-]{1,100}$")) continue;
            string path = "/" + stub.id;
            var meta = await read(path + "?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=To&metadataHeaders=Cc");
            if (meta==null || meta.id!=stub.id || !Matches(config, meta)) continue;
            token.ThrowIfCancellationRequested();
            if(config.Paused)throw new OperationCanceledException();
            var message = await read(path + "?format=full");
            if (!Matches(config, message) || message.id != stub.id) continue;
            int remaining = 6000000;
            var selected = new List<Part>();
            var originalHeaders = message.payload.headers;
            foreach (var part in Leaves(message.payload))
            {
                if (part.body == null || part.body.size < 1 || part.body.size > remaining) continue;
                if (String.IsNullOrEmpty(part.filename)) {
                    if (part.mimeType != "text/plain" || part.body.size > 300000) continue;
                } else if (!AcceptAttachment(config,part)) continue;
                token.ThrowIfCancellationRequested();
                if(config.Paused)throw new OperationCanceledException();
                if (!String.IsNullOrEmpty(part.body.attachmentId))
                    part.body = await attachment(path + "/attachments/" + Uri.EscapeDataString(part.body.attachmentId));
                if (part.body == null || String.IsNullOrEmpty(part.body.data) || part.body.size > remaining) continue;
                var body=part.body;
                if(body.size<1 || body.data.Length>4*((body.size+2)/3))throw new InvalidDataException();
                var base64=body.data.Replace('-','+').Replace('_','/');
                var bytes=Convert.FromBase64String(base64.PadRight((base64.Length+3)/4*4,'='));
                if(bytes.Length!=body.size || (String.IsNullOrEmpty(part.filename)&&bytes.Length>300000))throw new InvalidDataException();
                remaining -= part.body.size;
                part.body.attachmentId = null;
                part.headers = null;
                part.parts = null;
                selected.Add(part);
            }
            var allowed = new HashSet<string>(new[] {"From","To","Cc","Subject","Date"},StringComparer.OrdinalIgnoreCase);
            message.payload = new Part { headers = originalHeaders.Where(h=>allowed.Contains(h.name)).ToArray(), parts = selected.ToArray() };
            token.ThrowIfCancellationRequested();if(config.Paused)throw new OperationCanceledException();
            string target = Path.Combine(config.Folder, "gmail-" + stub.id + ".clareon-mail.json");
            string temporary = target + "." + Guid.NewGuid().ToString("N") + ".part";
            var content=json.Serialize(message);
            if(File.Exists(target) && (new FileInfo(target).Length>24000000 || File.ReadAllText(target)!=content))
                throw new IOException("A different Gmail package already uses this reference.");
            if (!File.Exists(target))
            {
                try{
                using(var stream=new FileStream(temporary,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                    var data=Encoding.UTF8.GetBytes(content);
                    stream.Write(data,0,data.Length);
                    stream.Flush(true);
                }
                token.ThrowIfCancellationRequested();
                File.Move(temporary,target);
                }finally{if(File.Exists(temporary))File.Delete(temporary);}
                count++;
            }
            known.Add(stub.id);
            config.Seen.Add(stub.id);
            try{persist(config);}catch{config.Seen.Remove(stub.id);throw;}
        }
        token.ThrowIfCancellationRequested();
        if(config.Paused)throw new OperationCanceledException();
        var oldPage=config.Page;
        config.Page = page.nextPageToken;
        try{persist(config);}catch{config.Page=oldPage;throw;}
        return count;
    }
    public void Dispose()
    {
        networkTimer.Dispose();timer.Dispose();
        if (job != null) job.Cancel();
        http.Dispose();
    }
}
