using System;
using System.Globalization;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Threading;
using Map=System.Collections.Generic.Dictionary<string,object>;

// Separate from the original browser profile. The native host controls the only persisted company copy.
internal sealed partial class Company : IDisposable {
  internal sealed class Account {
    public string Name, Role, Hash, Salt;
    public string Display="",Recovery,RecoveryUntil;
    public long RecoverRetry;
    public int RecoverFailures;
    public string Alerts="All";
    public Dictionary<string,string> Dismissed=new Dictionary<string,string>();
    public bool Disabled,PersonalPassword;
    public long Retry;
    public Dictionary<string,string> LastVisit=new Dictionary<string,string>();
    public Dictionary<string,string> Reviewed=new Dictionary<string,string>();
    public int Failures;
  }
  internal sealed class State {
    public int Revision, PolicyVersion, Retention=30;
    public int HistoryVersion;
    public bool FinancialPaused,LabPreview;
    public int MonitorRevision=-1,MonitorCount,MonitorBuckets,MonitorElapsed;
    public string MonitorDay,MonitorAt;
    public List<Map> WatchHistory=new List<Map>();
    public CompanyProfile ProfileInfo=new CompanyProfile();
    public int AdminRevision;
    public string LastBackup;
    public int BackupRevision=-1;
    public List<Map> ConfigurationHistory=new List<Map>();
    public string Privacy="Strict Local", Vault=Guid.NewGuid().ToString("N"), HistoryDigest;
    public bool Stopped;
    public List<Map> Interactions=new List<Map>();
    public string Profile="offline-fixture",Model="simulated-v1";
    public bool Rehearsal=true,SampleConsent,QueueEnabled;
    public int QueueGeneration,QueueCount;
    public string QueueDay;
    public HybridProvider.Meter Usage=new HybridProvider.Meter();
    public List<Account> Accounts=new List<Account>();
    public List<string> Audit=new List<string>();
    public List<Map> AiEvents=new List<Map>();
    public string Data,RecoveryHistory,ActivationReport;
    public bool RecoveryHold;
    public List<Map> Observations=new List<Map>();
    public bool Watch,Paused,LocalAiEnabled,FolderPaused;
    public List<Map> Jobs=new List<Map>();
    public string LastScan,Error;
    public List<Map> DailyReports=new List<Map>();
    public List<string> Deadlines=new List<string>();
  }
  sealed class Session {
    public string Name;
    public DateTime Started,Last;
    public Dictionary<string,string> PriorVisit;
  }
  static readonly string[] Roles={"Administrator","Manager","Accounting","Procurement","Operations","Reviewer"};
  readonly object gate=new object();
  readonly string dir,path,pausePath;
  string intakeState="active";
  internal string IntakeState { get {lock(gate)return intakeState;} }
  internal void ToggleIntake(){
    lock(gate){
      var folder=Path.GetDirectoryName(pausePath);
      if(!Directory.Exists(folder))CompanyStorage.Private(folder);
      CompanyStorage.Plain(folder);
      var next=(intakeState.StartsWith("paused")?"active":"paused")+"-"+Guid.NewGuid().ToString("N");
      var staging=pausePath+".tmp";
      foreach(var key in new[]{staging,pausePath})if(File.Exists(key))CompanyStorage.Plain(key);
      File.WriteAllBytes(staging,ProtectedData.Protect(Encoding.UTF8.GetBytes(next),null,DataProtectionScope.CurrentUser));
      if(File.Exists(pausePath))File.Replace(staging,pausePath,null);else File.Move(staging,pausePath);
      intakeState=next;
    }
  }
  readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength=64000000, RecursionLimit=96 };
  readonly Dictionary<string,Session> sessions=new Dictionary<string,Session>();
  State state;
  readonly Timer timer;
  internal Company(int port,bool background=true) {
    dir=port==47864?CompanyStorage.Resolve(CompanyStorage.Root):
      Path.Combine(Path.GetTempPath(),"ClareonTest-"+port);
    path=Path.Combine(dir,"team.bin");
    pausePath=Path.Combine(port==47864?CompanyStorage.Root:dir,"intake.state");
    if(File.Exists(pausePath)){
      CompanyStorage.Plain(pausePath);
      intakeState=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(pausePath),null,DataProtectionScope.CurrentUser));
      if(!Regex.IsMatch(intakeState,@"\A(active|paused)-[a-f0-9]{32}\z"))throw new InvalidDataException("Check the desktop intake setting.");
    }
    if(port==47864&&Directory.Exists(dir))CompanyStorage.Private(dir);
    timer=new Timer(Scan,null,background?4000:Timeout.Infinite,60000);
  }
  void Load() {
    if(state!=null)return;
    if(!File.Exists(path)){
      if(File.Exists(path+".bak")||File.Exists(path+".retention"))throw new IOException();
      var stageFile=path+".new";
      if(!File.Exists(stageFile)){state=new State();return;}
      // Only finish a complete first registration. Never promote a later or partial vault.
      CompanyStorage.Plain(dir);CompanyStorage.Plain(stageFile);
      if(new FileInfo(stageFile).Length>65536)throw new IOException();
      using(var input=new FileStream(stageFile,FileMode.Open,FileAccess.Read,FileShare.Delete)){
        var buffer=new BinaryReader(input).ReadBytes((int)input.Length);
        var raw=new UTF8Encoding(false,true).GetString(ProtectedData.Unprotect(buffer,null,DataProtectionScope.CurrentUser));
        var pending=json.Deserialize<State>(raw);
        if(!SameState(json.Serialize(pending),raw)||pending.Data!=null||pending.Revision!=0||pending.AdminRevision!=1||
           pending.Accounts.Count!=1||pending.Audit.Count!=1||pending.RecoveryHold||pending.RecoveryHistory!=null)throw new IOException();
        var initial=pending.Accounts[0];
        if(initial.Role!="Owner"||initial.Disabled||!pending.Audit[0].EndsWith(" / "+initial.Name+" / setup / "+initial.Name+" / Owner",StringComparison.Ordinal)||
           Convert.FromBase64String(initial.Hash).Length!=32||Convert.FromBase64String(initial.Salt).Length!=16)throw new IOException();
        File.Move(stageFile,path);
      }
    }
    CompanyStorage.Plain(dir);CompanyStorage.Plain(path);
    byte[] bytes=ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser);
    state=json.Deserialize<State>(Encoding.UTF8.GetString(bytes));
    if(state==null || !state.Accounts.Any(a=>a.Role=="Owner")){state=null;throw new IOException();}
    if(state.AiEvents.Any(r=>Get(r,"status")=="Running")&&Intact()){
      foreach(var r in state.AiEvents.Where(r=>Get(r,"status")=="Running")){
        r["status"]="Interrupted";r["durationKnown"]=false;
      }
      TrimHistory();Save(null);
    }
    foreach(var stage in new[]{path+".new",path+".retention"}){
      if(File.Exists(stage)){CompanyStorage.Plain(stage);File.Delete(stage);}
    }
  }
  // Validate the encrypted staging file before replacing a committed company.
  // Reflection can enumerate CLR fields in a different order after a GC.
  // Preserve all keys, value types, strings and array order on the round trip.
  static bool SameTree(object a,object b){
    if(a==null||b==null)return a==b;
    if(a.GetType()!=b.GetType())return false;
    var map=a as Map;
    if(map!=null){
      var other=(Map)b;
      return map.Count==other.Count&&map.All(p=>other.ContainsKey(p.Key)&&SameTree(p.Value,other[p.Key]));
    }
    var list=a as object[];
    if(list!=null){
      var other=(object[])b;
      return list.Length==other.Length&&list.Select((v,i)=>SameTree(v,other[i])).All(ok=>ok);
    }
    return a.Equals(b);
  }
  bool SameState(string a,string b){
    return a==b||SameTree(json.DeserializeObject(a),json.DeserializeObject(b));
  }
  void VerifyWrite(string temp,byte[] expected,string original){
    var stored=File.ReadAllBytes(temp);
    if(!stored.SequenceEqual(expected))throw new IOException();
    var decoded=ProtectedData.Unprotect(stored,null,DataProtectionScope.CurrentUser);
    var plain=new UTF8Encoding(false,true).GetString(decoded);
    if(plain!=original)throw new IOException();
    var restored=json.Deserialize<State>(plain);
    if(restored==null || !SameState(json.Serialize(restored),original) || restored.Vault!=state.Vault || restored.Revision!=state.Revision ||
       restored.Data!=state.Data || !restored.Accounts.Any(a=>a.Role=="Owner" && !a.Disabled))
      throw new IOException();
  }
  void Save(string audit) {
    if(audit!=null) {
      state.Audit.Insert(0,DateTime.UtcNow.ToString("s")+"Z / "+audit);
      if(state.Audit.Count>500)state.Audit.RemoveAt(500);
    }
    if(!Directory.Exists(dir))CompanyStorage.Private(dir);
    CompanyStorage.Plain(dir);
    foreach(var p in new[]{path,path+".bak",path+".new"})if(File.Exists(p))CompanyStorage.Plain(p);
    var original=json.Serialize(state);
    var ciphertext=ProtectedData.Protect(Encoding.UTF8.GetBytes(original),null,DataProtectionScope.CurrentUser);
    var temp=path+".new";
    try{
      using(var stream=new FileStream(temp,FileMode.Create,FileAccess.Write,FileShare.None)){
        stream.Write(ciphertext,0,ciphertext.Length); stream.Flush(true);
      }
      VerifyWrite(temp,ciphertext,original);
      if(File.Exists(path)) File.Replace(temp,path,path+".bak"); else File.Move(temp,path);
    }finally{if(File.Exists(path)&&File.Exists(temp))File.Delete(temp);}
  }
  static byte[] Random(int count) {
    var buf=new byte[count]; using(var rng=RandomNumberGenerator.Create())rng.GetBytes(buf); return buf;
  }
  [DllImport("bcrypt.dll",CharSet=CharSet.Unicode)] static extern int BCryptOpenAlgorithmProvider(out IntPtr handle,string algorithm,string provider,uint flags);
  [DllImport("bcrypt.dll")] static extern int BCryptDeriveKeyPBKDF2(IntPtr handle,byte[] password,int n,byte[] salt,int m,ulong rounds,byte[] output,int k,int flags);
  [DllImport("bcrypt.dll")] static extern int BCryptCloseAlgorithmProvider(IntPtr handle,int flags);
  static byte[] Derive(string pass,string salt,int length=32) {
    byte[] key=Encoding.UTF8.GetBytes(pass),s=Convert.FromBase64String(salt),output=new byte[length];
    IntPtr h;
    if(BCryptOpenAlgorithmProvider(out h,"SHA256",null,8)!=0)throw new CryptographicException();
    try {
      if(BCryptDeriveKeyPBKDF2(h,key,key.Length,s,s.Length,600000,output,output.Length,0)!=0)throw new CryptographicException();
      return output;
    } finally {Array.Clear(key,0,key.Length); BCryptCloseAlgorithmProvider(h,0);}
  }
  static bool Matches(Account a,string pass) {
    byte[] actual=Derive(pass,a==null?Convert.ToBase64String(Random(16)):a.Salt);
    byte[] expected=a==null?new byte[32]:Convert.FromBase64String(a.Hash);
    int diff=0; for(int i=0;i<actual.Length;i++)diff|=actual[i]^expected[i];
    return a!=null && diff==0;
  }
  static string Get(Map m,string key) { object v; return m!=null && m.TryGetValue(key,out v) && v!=null?v.ToString():""; }
  static IEnumerable<Map> Rows(Map m,string key) { object v; return m!=null && m.TryGetValue(key,out v) && v is object[]?((object[])v).OfType<Map>():Enumerable.Empty<Map>(); }
  static object Fail(string why){return new {error=why};}
  static object Denied(){return Fail("Your role cannot perform this operation.");}
  static readonly string[] common={"find","trace","timeline","evidence","investigate"};
  static string[] Permissions(string role) {
    if(role=="Owner") return new[]{"*"};
    if(role=="Administrator") return new string[0];
    if(role=="Manager")return common.Concat(new[]{"verify","compare","simulate","position","decisions","commitments","policies","risk","missing","knowledge","resolution"}).ToArray();
    if(role=="Accounting")return common.Concat(new[]{"verify","risk","position","simulate"}).ToArray();
    if(role=="Procurement")return common.Concat(new[]{"compare","position"}).ToArray();
    if(role=="Operations")return common.Concat(new[]{"position"}).ToArray();
    return new[]{"find","trace","evidence"};
  }
  // No original IDs (which may encode supplier or bank references), free text or history on limited seats.
  static List<object> Projection(Map file,string role) {
    string types=(role=="Owner" || role=="Manager")?"order quote invoice receipt payment spec packaging listing":
      role=="Accounting"?"order quote invoice receipt payment":role=="Procurement"?"order quote receipt spec":
      role=="Operations"?"order receipt spec packaging listing":"order receipt";
    var keys="orderId sku quantity accepted rejected due date status".Split(' ').ToList();
    if(role=="Manager" || role=="Accounting")keys.AddRange("supplier quoteId invoiceId paymentId receiptId subtotal tax total currency amount unitPrice fees available".Split(' '));
    if(role=="Manager") keys.Add("customer");
    var rows=new List<object>();
    int i=0;
    foreach(var row in Rows(file,"records")){
      string type=Get(row,"type"); i++;
      if(!types.Split(' ').Contains(type))continue;
      var f=(Map)row["fields"];
      var fields=new Map();
      foreach(string key in keys) if(f.ContainsKey(key) && f[key] is string) fields[key]=f[key];
      if(role=="Procurement" && type!="order")foreach(var key in "supplier quoteId receiptId currency unitPrice fees available minQuantity leadDays validThrough".Split(' '))
        if(f.ContainsKey(key) && f[key] is string)fields[key]=f[key];
      string label=Get(fields,type+"Id"); if(label=="")label=Get(fields,"orderId");
      rows.Add(new {id="row-"+i,type=type,revision=row["revision"],fields=fields,label=label!=""?label:type+" "+i});
    }
    return rows;
  }
  static bool CurrentTask(Map task,Map file,HashSet<string> visible){
    var ids=Value(Value(task,"issue") as Map,"ids") as object[];
    var refs=Rows(task,"refs").ToArray();
    return ids!=null&&ids.Length>0&&refs.Length==ids.Length&&ids.All(id=>id is string&&visible.Contains((string)id)&&
      refs.Any(r=>Get(r,"id")==id.ToString()&&Rows(file,"records").Any(rec=>Get(rec,"id")==id.ToString()&&Get(rec,"revision")==Get(r,"revision"))))&&
      Get(task,"policy")== (file.ContainsKey("operatingRules")?Get(Value(file,"operatingRules") as Map,"revision"):"0");
  }
  HashSet<string> VisibleKeys(Map file,string role){
    var original=Rows(file,"records").ToArray();
    return new HashSet<string>(Projection(file,role).Select(item=>{
      var row=(Map)json.DeserializeObject(json.Serialize(item));
      return Get(original[int.Parse(Get(row,"id").Substring(4))-1],"id");
    }));
  }
  // Count only this employee's completed In progress spans. Waiting and reassignment stop a span.
  static long? WorkSeconds(Map task,string who){
    DateTime? start=null;long total=0;bool measured=false;
    foreach(var row in Rows(task,"history")){
      if(!String.Equals(Get(row,"assignee"),who,StringComparison.OrdinalIgnoreCase)){start=null;total=0;measured=false;continue;}
      DateTime at;
      if(!DateTime.TryParseExact(Get(row,"at"),"o",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.RoundtripKind,out at)||at.Kind!=DateTimeKind.Utc)return null;
      if(start.HasValue){
        if(at<start.Value)return null;
        total+=(long)(at-start.Value).TotalSeconds;measured=true;
      }
      start=Get(row,"status")=="In progress"?(DateTime?)at:null;
    }
    return measured?(long?)total:null;
  }
  object WorkStep(Map input,Account user){
    int slot;
    if(!Shape(input,"revision","slot","status","note")||state.Data==null||Get(input,"revision")!=state.Revision.ToString()||
       !int.TryParse(Get(input,"slot"),out slot)||slot<0||user.Role=="Reviewer"||user.Role=="Administrator")return Denied();
    var file=(Map)json.DeserializeObject(state.Data);
    var actions=Value(file,"actions") as Map;
    var task=actions==null?null:actions.Values.OfType<Map>().ElementAtOrDefault(slot);
    var note=Get(input,"note").Trim();
    var status=Get(input,"status");
    if(task==null||!String.Equals(user.Name,Get(task,"assignee"),StringComparison.OrdinalIgnoreCase)||
       !CurrentTask(task,file,VisibleKeys(file,user.Role))||Get(task,"status")=="Done"||
       !(Value(task,"revision") is int)||note.Length<3||note.Length>400||
       !new[]{"Waiting","In progress","Done"}.Contains(status)||status=="Done"&&Get(task,"status")!="In progress")
       return Fail("Review the current assignment, evidence and prerequisites. Begin work before completing it.");
    var change=new Map{{"assignee",user.Name},{"status",status},{"due",Get(task,"due")},{"note",note},{"at",DateTime.UtcNow.ToString("o")}};
    task["history"]=Rows(task,"history").Concat(new[]{change}).ToArray();
    foreach(var pair in change)task[pair.Key]=pair.Value;
    task["revision"]=checked((int)task["revision"]+1);
    var raw=json.Serialize(file);
    if(raw.Length>20000000)return Fail("Company record limit reached.");
    state.Data=raw;state.Revision++;Invalidate();
    Save(user.Name+" / Task "+slot+" / "+status+" / revision "+state.Revision);
    return new {ok=true};
  }
  internal string AiOwner(string token) {
    lock(gate){
      try {
        Load();
        Session session;
        var now=DateTime.UtcNow;
        if(!sessions.TryGetValue(token,out session) || session.Last.AddMinutes(15)<=now || session.Started.AddHours(8)<=now)return null;
        return state.Accounts.Any(a=>a.Name==session.Name && a.Role=="Owner" && !a.Disabled)?session.Name:null;
      } catch { return null; }
    }
  }
  internal bool AiEnabled(string token) {
    lock(gate) { return AiOwner(token)!=null && state.LocalAiEnabled; }
  }
  internal Map[] AiHistory(string token) {
    lock(gate){
      if(AiOwner(token)==null)return new Map[0];
      if(!Intact())return new Map[0];
      TrimHistory();
      return state.AiEvents.OrderByDescending(e=>Get(e,"at")).Take(100).ToArray();
    }
  }
  internal void AiAudit(string user,string task,string status,int duration,int tokens,int inputTokens,string jobId=null) {
    lock(gate){
      Load();
      if(!Intact())throw new InvalidDataException();
      if(jobId!=null && status!="Running")state.AiEvents.RemoveAll(r=>Get(r,"id")==jobId&&Get(r,"status")=="Running");
      state.AiEvents.Insert(0,new Map{{"id",jobId??Guid.NewGuid().ToString("N")},{"inputTokens",inputTokens},{"at",DateTime.UtcNow.ToString("o")},{"user",user},{"task",task},
        {"status",status},{"duration",duration},{"tokens",tokens},{"model","Qwen3.5-4B"},{"routing","On-device inference"}});
      TrimHistory();
      Save(null);
    }
  }
  internal string Handle(string text,string token) {
    lock(gate) {
      try {
        Load();
        var input=json.DeserializeObject(text) as Map;
        return json.Serialize(Route(input,token));
      } catch { Invalidate();state=null; sessions.Clear(); return "{\"error\":\"Local company store unavailable. Check storage and reopen Clarion.\"}"; }
    }
  }
  object Route(Map input,string token) {
    var op=Get(input,"op");
    var now=DateTime.UtcNow;
    foreach(string id in sessions.Where(k=>k.Value.Last.AddMinutes(15)<=now || k.Value.Started.AddHours(8)<=now).Select(k=>k.Key).ToList()){Revoke(id);sessions.Remove(id);}
    if(op=="status")return new {setup=state.Accounts.Count==0};
    var name=Get(input,"name").Trim().ToLowerInvariant();
    var password=Get(input,"password");
    if(password.Length>256)return Fail("Password too long.");
    var target=state.Accounts.FirstOrDefault(a=>a.Name==name);
    if(op=="recover")return Recover(input,target,now);
    if(op=="login"){
      if(target!=null && target.Retry>now.Ticks)return Fail("Login unavailable. Wait before trying again.");
      if(!Matches(target,password) || target.Disabled){
        if(target!=null && !target.Disabled){
          if(++target.Failures>=5)target.Retry=now.AddMinutes(5).Ticks;
          Save("Failed sign-in / "+name);
        }
        return Fail("Check your login or contact the owner.");
      }
      target.Failures=0;target.Retry=0;
      token=Convert.ToBase64String(Random(32));
      sessions[token]=new Session{Name=name,Started=now,Last=now};
      Save("Sign-in / "+name);
      return new {token=token,role=target.Role,name=name,permissions=Permissions(target.Role)};
    }
    bool setup=op=="setup" && state.Accounts.Count==0;
    Session s;
    if(!sessions.TryGetValue(token,out s) && !setup)return new {expired=true,error="Sign in again."};
    var user=setup?null:state.Accounts.FirstOrDefault(a=>a.Name==s.Name && !a.Disabled);
    if(!setup && user==null)return Denied();
    string role=setup?"Owner":user.Role;
    bool owner=role=="Owner",admin=owner || role=="Administrator";
    if(s!=null && op!="alive")s.Last=now;
    if(op.StartsWith("activation-",StringComparison.Ordinal))return Activate(input,user,token);
    if(state.RecoveryHold){
      if(op=="logout"||op=="alive"||op=="password"){}
      else if(owner && new[]{"create","role","enable","disable","people","load","jobs","vault-history","vault-view","view","hybrid-settings","govern-view"}.Contains(op)){}
      else if(owner&&op=="ai-setting"&&Shape(input))return new {enabled=false};
      else if(role=="Manager"&&new[]{"vault-view","govern-view","cash-list","restore-list"}.Contains(op)){}
      else return Fail("Recovery review required. Only account setup and authorised inspection are available.");
    }
    if(op.StartsWith("admin-",StringComparison.Ordinal))return Admin(input,user,token);
    if(op.StartsWith("vault-",StringComparison.Ordinal))return VaultOperation(input,user,token);
    if(op.StartsWith("hybrid-",StringComparison.Ordinal))return Hybrid(input,user,token);
    if(op=="logout"){Revoke(token);sessions.Remove(token);return new {ok=true};}
    if(op=="alive")return new {ok=true};
    if(op=="setup" || op=="create" || op=="password" || op=="disable" || op=="enable" || op=="role"){
      if(setup&&!input.ContainsKey("company")&&!Shape(input,"name","password"))return Denied();
      if(setup&&input.ContainsKey("company")){
        var company=Get(input,"company").Trim();
        if(!Shape(input,"name","password","company")||!ShortText(company,100)||company.Length<2)return Fail("Enter a company name between 2 and 100 characters.");
      }
      if(!setup&&op!="password"&&!owner&&(SensitiveRole(Get(input,"role"))||target!=null&&SensitiveRole(target.Role)))return Denied();
      if(op=="password"){
        if(target!=user || !ConfirmPass(user,Get(input,"current")))return Denied();
      }else if(!admin || (op=="setup" && !setup) || (target!=null && (target.Role=="Owner" || (!owner && target.Role=="Administrator"))))return Denied();
      string assigned=setup?"Owner":Get(input,"role");
      if(!Regex.IsMatch(name,@"^[a-z0-9][a-z0-9._-]{2,47}$"))return Fail("Use 3 to 48 letters, digits, dots, dashes or underscores.");
      if((op=="create" || op=="role") && (!Roles.Contains(assigned) || !owner && assigned=="Administrator"))return Denied();
      if((op=="setup" || op=="create")!=(target==null))return Fail("Check the employee name and refresh.");
      if(op=="create" || op=="setup" || op=="password"){
        if(password.Trim().Length<14)return Fail("Use a passphrase of at least 14 characters.");
        if(target==null){
          target=new Account{Name=name,Role=assigned};state.Accounts.Add(target);
          if(setup&&input.ContainsKey("company"))state.ProfileInfo.Company=Get(input,"company").Trim();
        }
        if(op=="password"){
          if(password==Get(input,"current"))return Fail("Choose a new passphrase.");
          target.PersonalPassword=true;ForgetRecovery(target);target.Failures=0;target.Retry=0;
        }
        target.Salt=Convert.ToBase64String(Random(16));
        target.Hash=Convert.ToBase64String(Derive(password,target.Salt));
      }else if(op=="role"){ForgetRecovery(target);target.Role=assigned;target.Reviewed.Clear();target.LastVisit.Clear();}
      else {target.Disabled=op=="disable";if(target.Disabled)ForgetRecovery(target);}
      state.AdminRevision++;
      activation=null;vaultPlan=null;
      foreach(string k in sessions.Where(k=>k.Value.Name==name).Select(k=>k.Key).ToList()){Revoke(k);sessions.Remove(k);}
      Save((setup?name:user.Name)+" / "+op+" / "+name+" / "+target.Role);
      return new {ok=true};
    }
    if(op.StartsWith("govern-",StringComparison.Ordinal))return Governance(input,user,token);
    if(op=="restore-stage" || op=="restore-list" || op=="restore-sign")return RestoreReview(input,user,token);
    if(op=="cash-list" || op=="cash-sign")return CashReview(input,user,token);
    if(op=="people" && admin)return new {people=state.Accounts.Select(a=>new {name=a.Name,role=a.Role,disabled=a.Disabled}).ToArray(),audit=state.Audit.Take(20).ToArray()};
    if(op=="ai-setting" && owner){
      string setting=Get(input,"enabled");
      if(setting=="yes" || setting=="no"){
        state.LocalAiEnabled=setting=="yes";state.QueueGeneration++;
        if(!state.LocalAiEnabled){
          state.QueueEnabled=false;
          foreach(var j in state.Jobs.Where(PlainJob)){ClearSuggestion(j);j["aiState"]="Cancelled";}
        }
        Save(user.Name+" / Local AI "+(state.LocalAiEnabled?"enabled":"disabled"));
      }
      return new {enabled=state.LocalAiEnabled};
    }
    if(op=="export-check"){
      if(!owner || !Shape(input,"format","revision"))return Denied();
      var format=Get(input,"format");
      if(!new[]{"csv","document","document-copy","document-print","backup","tool"}.Contains(format))return Denied();
      if(Get(input,"revision")!=state.Revision.ToString())return Fail("Company records changed. Refresh before exporting.");
      Save(user.Name+" / Authorised local export / "+format+" / revision "+state.Revision);
      return new {ok=true};
    }
    if(op=="check-step" && owner){
      if(!Shape(input,"action","revision") || Get(input,"revision")!=state.Revision.ToString())return Fail("Workspace changed. Reload the records.");
      if(!new[]{"trace","verify","knowledge","policies","revisions","risk","commitments","missing","investigate","find","resolution","evidence","position","compare","payments","ledger","decisions","correspondence","invoice","purchase","convert","adjustment","quotation","promiseLetter","followUp","statement"}.Contains(Get(input,"action")))return Denied();
      return new {ok=true};
    }
    if(op=="load" && owner){MaintainSourceEvidence();return new {revision=state.Revision,workspace=state.Data};}
    if(op=="save" && owner){
      if(Get(input,"revision")!=state.Revision.ToString())return Fail("Another session updated the company. Refresh before saving.");
      var raw=Get(input,"workspace");
      if(raw.Length>20000000)return Fail("Company record limit reached. Back up before continuing.");
      Map file;
      try{file=json.DeserializeObject(raw) as Map;}catch{return Fail("Invalid workspace payload.");}
      if(file==null || !file.ContainsKey("records"))return Fail("Missing company records.");
      if(Get(file,"schema")!="6" || !(file["records"] is object[]) || ((object[])file["records"]).Length>3000 || Rows(file,"records").Count()!=((object[])file["records"]).Length ||
          Rows(file,"records").Any(r=>Fields(r)==null || Get(r,"id")=="" || !(Value(r,"revision") is int) || (int)r["revision"]<1) ||
          Rows(file,"records").Select(r=>Get(r,"id")).Distinct().Count()!=Rows(file,"records").Count())return Fail("Unsupported company data.");
      foreach(var key in new[]{"events","reviewHistory","documents","purchaseExports","invoiceReviews","relationships","cashJournal","sourceEvidence","riskReviews"}){
        if(file.ContainsKey(key)&&(!(file[key] is object[])||Rows(file,key).Count()!=((object[])file[key]).Length))return Fail("Malformed workspace history.");
      }
      if(Rows(file,"records").Any(r=>!new[]{"order","invoice","receipt","quote","spec","payment","listing","packaging"}.Contains(Get(r,"type"))||
        Fields(r).Values.Any(v=>!(v is string))))return Fail("Malformed business record fields.");
      if(!NestedHistory(file))return Fail("Malformed workspace detail.");
      if(!ValidFinancialReview(file,user.Name)&&!SignedRestore(raw,token))return Fail("Use the current owner identity and append one review at a time.");
      if(!ValidCashChange(file) && !SignedRestore(raw,token))return Fail("Protected cash changes require an unchanged pending entry and a current independent Accounting or Manager signature. Review the cash journal.");
      var changeError=CheckChanges(file);
      if(changeError!=null)return Fail(changeError);
      if(!SignedRestore(raw,token)){
        var issue=CheckIssuedInvoices(file);
        if(issue!=null)return Fail(issue);
      }
      Map inbound=null;
      if(input.ContainsKey("desktopJob")){
        string jobId=Get(input,"desktopJob");
        inbound=state.Jobs.FirstOrDefault(j=>Get(j,"id")==jobId&&Get(j,"status")=="Ready for review");
        var prior=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
        var before=Value(prior,"automation") as Map;
        var after=Value(file,"automation") as Map;
        var saved=Rows(before,"inbox").ToArray();
        var proposed=Rows(after,"inbox").ToArray();
        var added=proposed.Skip(saved.Length).ToArray();
        if(intakeState.StartsWith("paused")||state.Paused||state.FolderPaused||inbound==null||after==null||added.Length==0||proposed.Length>10000||
          json.Serialize(proposed.Take(saved.Length).ToArray())!=json.Serialize(saved)||
          saved.Any(r=>Get(r,"id").StartsWith(jobId+":",StringComparison.Ordinal))||
          added.Any(r=>!Get(r,"id").StartsWith(jobId+":",StringComparison.Ordinal)||Get(r,"status")!="Open"||
            Get(Value(Value(r,"input") as Map,"origin") as Map,"reference")!=jobId)||
          prior.Keys.Union(file.Keys).Except(new[]{"automation"}).Any(k=>!(state.Data==null&&new[]{"schema","version","records","events","decisions","reviewHistory"}.Contains(k))&&FieldJson(prior,k)!=FieldJson(file,k)))
          return Fail("Refresh the company inbox. Queue each pending source exactly once.");
      }
      var gateResult=StageGovernance(file,raw,token);
      if(gateResult!=null)return gateResult;
      if(inbound!=null){
        ClearSuggestion(inbound);inbound["status"]="Reviewed";inbound.Remove("text");inbound.Remove("binary");
        inbound["kind"]="Transferred to business inbox";
      }
      state.Data=PruneSourceEvidence(file)?json.Serialize(file):raw;state.Revision++;Invalidate();
      Save(user.Name+" / Saved workspace revision "+state.Revision);
      return new {revision=state.Revision};
    }
    if(op=="task-step")return WorkStep(input,user);
    if((op=="view"||op=="bookmark") && role!="Administrator"){
      string action=Get(input,"action");
      if(!owner && !Permissions(role).Contains(action))return Denied();
      var file=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
      var projected=Projection(file,role);
      var marks=new Dictionary<string,string>();
      var changed=new List<string>();var sinceVisit=new List<string>();
      var mine=new List<object>();
      var visible=VisibleKeys(file,role);
      if(s.PriorVisit==null)s.PriorVisit=new Dictionary<string,string>(user.LastVisit);
      var actions=Value(file,"actions") as Map;
      var original=Rows(file,"records").ToArray();
      using(var sha=SHA256.Create()){
        foreach(var item in projected){
          var row=(Map)json.DeserializeObject(json.Serialize(item));
          string index=Get(row,"id");
          var record=original[int.Parse(index.Substring(4))-1];
          string key=Get(record,"id");
          var tasks=new List<object>();
          int slot=-1;
          if(actions!=null)foreach(var task in actions.Values.OfType<Map>()){
            slot++;
            var ids=Value(Value(task,"issue") as Map,"ids") as object[];
            if(ids==null||!ids.Contains(key)||!String.Equals(Get(task,"assignee"),user.Name,StringComparison.OrdinalIgnoreCase))continue;
            string due=Get(task,"due"),status=Get(task,"status");
            var related=original.Select((r,n)=>new {r,n}).Where(x=>visible.Contains(Get(x.r,"id"))&&ids.Contains(Get(x.r,"id")))
              .Select(x=>"row-"+(x.n+1)).ToArray();
            var priorSteps=Rows(task,"history").Select(h=>Get(h,"status")).Where(v=>new[]{"To do","In progress","Waiting","Done"}.Contains(v)).ToArray();
            var documents=Rows(file,"documents").Where(d=>Rows(d,"sources").Any()&&Rows(d,"sources").All(r=>visible.Contains(Get(r,"id")))&&
              Rows(d,"sources").Any(r=>ids.Contains(Get(r,"id")))&&
              (role=="Manager"||role=="Accounting"||role=="Procurement"&&Get(d,"kind")=="Purchase order")&&
              new[]{"Sales invoice","Customer quotation","Purchase order"}.Contains(Get(d,"kind"))&&
              new[]{"Draft","Approved","Cancelled"}.Contains(Get(d,"status"))&&Value(d,"revision") is int)
              .Select(d=>Get(d,"kind")+" v"+Get(d,"revision")+" / "+Get(d,"status")).ToArray();
            tasks.Add(new {row=index,slot,related,priorSteps,documents,progressSeconds=WorkSeconds(task,user.Name),ready=CurrentTask(task,file,visible),due=Regex.IsMatch(due,@"^\d{4}-\d\d-\d\d$")?due:"",
              status=new[]{"To do","Done","In progress","Waiting","Open","Completed"}.Contains(status)?status:"Check evidence"});
          }
          mine.AddRange(tasks);
          string digest=Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(json.Serialize(new {item,tasks}))));
          marks[key]=digest;
          string lastDigest;
          if(!s.PriorVisit.TryGetValue(key,out lastDigest)||digest!=lastDigest)sinceVisit.Add(index);
          string prior;
          if(!user.Reviewed.TryGetValue(key,out prior)||digest!=prior)changed.Add(index);
        }
      }
      if(op=="bookmark"){
        if(action!="find"||Get(input,"revision")!=state.Revision.ToString())return Fail("Refresh before marking this snapshot reviewed.");
        user.Reviewed=marks;Save(null);return new {ok=true};
      }
      bool firstVisit=s.PriorVisit.Count==0;
      if(!owner&&action=="find"&&json.Serialize(user.LastVisit)!=json.Serialize(marks)){
        user.LastVisit=marks;Save(null);
      }
      return new {revision=state.Revision,records=projected,changed,sinceVisit,firstVisit,assigned=mine,notes=state.Observations.Where(r=>owner || role=="Manager" || Get(r,"author")==user.Name).Take(50).ToArray()};
    }
    if(op=="observe" && role!="Reviewer" && role!="Administrator"){
      if(Get(input,"revision")!=state.Revision.ToString())return Fail("Refresh the record before leaving evidence.");
      int i;
      var note=Get(input,"note").Trim();
      if(!int.TryParse(Get(input,"row"),out i) || i<1 || note.Length<2 || note.Length>400 || state.Data==null)return Fail("Choose a record and enter evidence.");
      var data=(Map)json.DeserializeObject(state.Data);
      var record=Rows(data,"records").ElementAtOrDefault(i-1);
      if(record==null || !json.Serialize(Projection(data,role)).Contains("\"id\":\"row-"+i+"\""))return Denied();
      state.Observations.Insert(0,new Map{{"row",i},{"version",state.Revision},{"author",user.Name},{"at",now.ToString("s")+"Z"},{"note",note}});
      Save(user.Name+" / Added review evidence");
      return new {ok=true};
    }
    if(owner)return Jobs(input,user);
    return Denied();
  }
  public void Dispose(){stopper.Cancel();timer.Dispose();}
}

// A portable snapshot never includes login secrets or live capabilities.
internal sealed partial class Company {
  string VoucherKey(string supplier,string invoice){
    if(String.IsNullOrWhiteSpace(supplier)||String.IsNullOrWhiteSpace(invoice))return null;
    return json.Serialize(new[]{PaymentReference(supplier).ToLowerInvariant(),PaymentReference(invoice).ToLowerInvariant()});
  }
  string CanonicalVoucherKey(Map item){
    try{
      var key=json.DeserializeObject(Get(item,"key")) as object[];
      return key!=null&&key.Length==2&&key[0] is string&&key[1] is string?VoucherKey((string)key[0],(string)key[1]):null;
    }catch{return null;}
  }
  bool ValidExportKey(Map item,Map invoice){
    var key=CanonicalVoucherKey(item);
    return key!=null&&key==VoucherKey(Get(item,"ledger"),Get(Fields(invoice),"invoiceId"));
  }
  bool ValidFinancialReview(Map file,string name){
    var old=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
    var a=Rows(old,"financialReviews").ToArray();
    var b=Rows(file,"financialReviews").ToArray();
    if(b.Length<a.Length||b.Length>a.Length+1)return false;
    for(int i=0;i<a.Length;i++)if(ReviewHash(a[i])!=ReviewHash(b[i]))return false;
    return b.Length==a.Length||Get(b.Last(),"author")==name;
  }
  static bool NestedHistory(Map file){
    if(file.ContainsKey("watchStatement")){
      var lines=Value(file,"watchStatement") as object[];
      if(lines==null||lines.Length>250)return false;
      foreach(var raw in lines){
        var row=raw as Map;
        if(row==null||row.Count!=3||row.Values.Any(v=>!(v is string))||Get(row,"reference").Trim().Length<1||Get(row,"reference").Length>100||
          Get(row,"reference").Any(ch=>Char.IsControl(ch)||ch==',')||!new[]{"USD","INR","EUR","GBP"}.Contains(Get(row,"currency"))||
          !System.Text.RegularExpressions.Regex.IsMatch(Get(row,"signed"),@"\A-?[0-9]{1,12}(\.[0-9]{1,2})?\z")||
          decimal.Parse(Get(row,"signed"),System.Globalization.CultureInfo.InvariantCulture)==0)return false;
      }
    }
    if(file.ContainsKey("financialReviews")){
      var array=Value(file,"financialReviews") as object[];
      if(array==null||array.Length>1000)return false;
      foreach(var value in array){
        var r=value as Map;DateTime at;
        if(r==null||r.Count!=7||new[]{"title","id","signature","author","note","status","at"}.Any(k=>!(Value(r,k) is string)||Get(r,k).Trim().Length==0)||
          Get(r,"note").Trim().Length<5||Get(r,"note").Length>500||Get(r,"author").Length>80||!DateTime.TryParse(Get(r,"at"),out at)||
          !new[]{"Investigating","False positive","Verified discrepancy","Resolved"}.Contains(Get(r,"status")))return false;
      }
    }
    var auto=Value(file,"automation") as Map;
    if(file.ContainsKey("automation")&&auto==null)return false;
    if(auto!=null)foreach(var k in new[]{"inbox","runs","planReviews"})
      if(auto.ContainsKey(k)&&(!(auto[k] is object[])||Rows(auto,k).Count()!=((object[])auto[k]).Length))return false;
    foreach(var row in Rows(file,"documents").Concat(Rows(file,"cashJournal"))){
      foreach(var k in new[]{"lines","sources"}){
        if(row.ContainsKey(k)&&(!(row[k] is object[])||Rows(row,k).Count()!=((object[])row[k]).Length))return false;
      }
      if(Value(row,"totals")!=null&&!(row["totals"] is Map))return false;
    }
    return true;
  }
  bool PruneSourceEvidence(Map workspace){
    var reviews=Rows(workspace,"riskReviews").ToArray();
    var remaining=reviews.Where(row=>{
      DateTime until;
      return DateTime.TryParseExact(Get(row,"expires"),"yyyy-MM-ddTHH:mm:ss.fffZ",System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.AssumeUniversal|System.Globalization.DateTimeStyles.AdjustToUniversal,out until)&&until>DateTime.UtcNow;
    }).ToArray();
    bool changed=remaining.Length!=reviews.Length;
    if(changed)workspace["riskReviews"]=remaining;
    var stored=Value(workspace,"sourceEvidence") as object[];
    if(stored==null)return changed;
    var current=Rows(workspace,"sourceEvidence").Where(row=>!ExpiredDate(Get(row,"expires"))).ToArray();
    if(current.Length==stored.Length)return changed;
    workspace["sourceEvidence"]=current;
    return true;
  }
  static bool ExpireJobs(State item){
    bool changed=false;
    foreach(var job in item.Jobs.Where(j=>j.ContainsKey("text")||j.ContainsKey("binary"))){
      DateTime when;
      if(DateTime.TryParse(Get(job,"at"),System.Globalization.CultureInfo.InvariantCulture,
        System.Globalization.DateTimeStyles.AssumeUniversal|System.Globalization.DateTimeStyles.AdjustToUniversal,out when)
        &&when>DateTime.UtcNow.AddDays(-90)&&when<=DateTime.UtcNow.AddMinutes(5))continue;
      ClearSuggestion(job);job.Remove("text");job.Remove("binary");job["status"]="Expired";changed=true;
    }
    return changed;
  }
  bool PruneRetainedHistory(State item,int depth){
    if(depth>5)throw new InvalidDataException("Recovery history depth exceeded.");
    bool changed=ExpireJobs(item);
    foreach(var j in item.Jobs.Where(j=>j.ContainsKey("aiResult")&&String.CompareOrdinal(Get(j,"aiAt"),DateTime.UtcNow.AddDays(-1).ToString("o"))<0)){
      ClearSuggestion(j);j["aiState"]="Expired";changed=true;
    }
    var cutoff=DateTime.UtcNow.AddDays(-item.Retention).ToString("o");
    if(item.AiEvents.Concat(item.Interactions).Any(r=>String.CompareOrdinal(Get(r,"at"),cutoff)<0)){
      if(item.Vault!=null&&(item.HistoryDigest==null?item.Interactions.Count!=0:item.HistoryDigest!=HistoryHash(item)))throw new InvalidDataException();
      item.AiEvents.RemoveAll(r=>String.CompareOrdinal(Get(r,"at"),cutoff)<0);
      item.Interactions.RemoveAll(r=>String.CompareOrdinal(Get(r,"at"),cutoff)<0);
      if(item.Vault!=null)item.HistoryDigest=HistoryHash(item);
      changed=true;
    }
    if(item.Data!=null){
      var workspace=json.DeserializeObject(item.Data) as Map;
      if(PruneSourceEvidence(workspace)){item.Data=json.Serialize(workspace);changed=true;}
    }
    if(item.RecoveryHistory!=null){
      var historical=json.Deserialize<State>(item.RecoveryHistory);
      if(PruneRetainedHistory(historical,depth+1)){
        item.RecoveryHistory=json.Serialize(historical);
        changed=true;
      }
    }
    return changed;
  }
  DateTime fallbackChecked=DateTime.MinValue;
  DateTime fallbackWrite=DateTime.MinValue;
  void MaintainLocalFallback(){
    var backup=path+".bak";
    if(!File.Exists(backup))return;
    var stamp=File.GetLastWriteTimeUtc(backup);
    if(fallbackChecked==DateTime.Today&&fallbackWrite==stamp)return;
    CompanyStorage.Plain(backup);
    var raw=ProtectedData.Unprotect(File.ReadAllBytes(backup),null,DataProtectionScope.CurrentUser);
    var previous=json.Deserialize<State>(Encoding.UTF8.GetString(raw));
    if(PruneRetainedHistory(previous,0)){
      var temp=path+".retention";
      if(File.Exists(temp))CompanyStorage.Plain(temp);
      try{
      var clean=json.Serialize(previous);
      var bytes=ProtectedData.Protect(Encoding.UTF8.GetBytes(clean),null,DataProtectionScope.CurrentUser);
      using(var stream=new FileStream(temp,FileMode.Create,FileAccess.Write,FileShare.None)){
        stream.Write(bytes,0,bytes.Length);
        stream.Flush(true);
      }
      var checkedBytes=ProtectedData.Unprotect(File.ReadAllBytes(temp),null,DataProtectionScope.CurrentUser);
      if(Encoding.UTF8.GetString(checkedBytes)!=clean)throw new IOException("Backup retention write verification failed.");
      File.Replace(temp,backup,null);
      }finally{if(File.Exists(temp))File.Delete(temp);}
    }
    fallbackChecked=DateTime.Today;
    fallbackWrite=File.GetLastWriteTimeUtc(backup);
  }
  DateTime historyChecked=DateTime.MinValue;
  bool MaintainSourceEvidence(){
    var workspace=state.Data==null?null:json.DeserializeObject(state.Data) as Map;
    bool expired=workspace!=null&&PruneSourceEvidence(workspace);
    if(!expired&&historyChecked==DateTime.Today)return false;
    var previous=state;
    var next=json.Deserialize<State>(json.Serialize(state));
    if(!PruneRetainedHistory(next,0)){historyChecked=DateTime.Today;return false;}
    next.Revision++;
    try{state=next;Save(null);}catch{state=previous;throw;}
    Invalidate();
    historyChecked=DateTime.Today;
    fallbackChecked=DateTime.MinValue;
    return true;
  }
  static bool ValidTaxId(string raw){
    var id=raw.Trim().ToUpperInvariant();
    if(id=="")return true;
    if(!Regex.IsMatch(id,@"\A[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}\z"))return false;
    const string alphabet="0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    int sum=0;
    for(int i=0;i<14;i++){var n=alphabet.IndexOf(id[i])*(1+i%2);sum+=n/36+n%36;}
    return alphabet[(36-sum%36)%36]==id[14];
  }
  bool BillingReady(Map file,Map order,long billed,int ordered){
    var policy=Value(file,"operatingRules") as Map;
    string mode=Get(policy,"billingEvidence"),today=DateTime.Today.ToString("yyyy-MM-dd",System.Globalization.CultureInfo.InvariantCulture);
    if(mode==""||mode=="optional"||String.CompareOrdinal(Get(policy,"reviewStart"),today)>0||
      Get(policy,"reviewEnd")!=""&&String.CompareOrdinal(Get(policy,"reviewEnd"),today)<0)return true;
    if(!Rows(file,"confirmations").Any(c=>Get(c,"order")==Get(order,"id")&&Get(c,"version")==Get(order,"revision")&&Get(c,"reference").Trim()!=""))return false;
    if(mode=="confirmed")return true;
    var fields=Fields(order);
    var matches=Rows(file,"records").Where(r=>Get(Fields(r),"orderId")==Get(fields,"orderId")&&Get(Fields(r),"sku")==Get(fields,"sku")).ToArray();
    if(mode!="received"||Get(fields,"sku")==""||Get(fields,"orderId")==""||matches.Count(r=>Get(r,"type")=="order")!=1)return false;
    var receipts=matches.Where(r=>Get(r,"type")=="receipt").ToArray();
    long count=0;
    foreach(var receipt in receipts){
      var f=Fields(receipt);
      DateTime date;int n;
      if(Get(f,"supplier").Trim()==""||Get(f,"receiptId").Trim()==""||!Int32.TryParse(Get(f,"accepted"),out n)||n<0||
         !DateTime.TryParseExact(Get(f,"date"),new[]{"yyyy-MM-dd","d/M/yyyy","d-M-yyyy","d.M.yyyy"},System.Globalization.CultureInfo.InvariantCulture,
            System.Globalization.DateTimeStyles.None,out date)||date>DateTime.Today)return false;
      count+=n;
    }
    if(count<billed)return false;
    if(count>=ordered||!Equals(Value(policy,"plans"),true))return true;
    foreach(var plan in Rows(file,"deliveryPlans").Reverse().Where(x=>Get(x,"order")==Get(order,"id"))){
      object[] basis;
      try{basis=json.DeserializeObject(Get(plan,"basis")) as object[];}catch{return false;}
      if(basis==null||basis.Length!=2||!Equals(basis[0],order["revision"]))continue;
      var refs=basis[1] as object[];
      if(refs==null||refs.Length!=receipts.Length||receipts.Any(r=>!refs.OfType<object[]>().Any(v=>v.Length==2&&Equals(v[0],r["id"])&&Equals(v[1],r["revision"]))))continue;
      return Get(plan,"reference").Trim()!=""&&!ExpiredDate(Get(plan,"due"));
    }
    return false;
  }
  string CheckIssuedInvoices(Map next){
    var old=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
    var saved=Rows(old,"documents").ToArray();
    var incoming=Rows(next,"documents").ToArray();
    if(next.ContainsKey("documents")&&(!(next["documents"] is object[])||incoming.Length!=((object[])next["documents"]).Length))
      return "Invalid document list.";
    if(saved.Length>incoming.Length||!saved.Select(d=>json.Serialize(d)).SequenceEqual(incoming.Take(saved.Length).Select(d=>json.Serialize(d))))
      return "Keep the complete original document history.";
    foreach(var doc in incoming.Skip(saved.Length)){
      string id=Get(doc,"id");
      var draft=saved.LastOrDefault(d=>Get(d,"id")==id);
      if(draft!=null&&Get(draft,"kind")!=Get(doc,"kind"))return "Document kind changed.";
      if(Get(doc,"kind")!="Sales invoice")continue;
      int rev=0;
      if(id==""||draft!=null&&(!Int32.TryParse(Get(draft,"revision"),out rev)||Get(draft,"status")=="Cancelled")||
         !Whole(doc,"revision",rev+1,rev+1)||incoming.Skip(saved.Length).Count(d=>Get(d,"id")==id)!=1)
        return "Review the document revision.";
      if(Get(doc,"status")=="Cancelled"){
        if(draft==null||Get(doc,"reason").Trim()==""||Get(doc,"reviewer").Trim()==""||
          Rows(old,"cashJournal").Any(m=>Get(m,"status")!="Rejected"&&Rows(m,"lines").Any(l=>Get(l,"id")==id)))
          return "Resolve evidence before cancelling this invoice.";
        continue;
      }
      if(draft!=null&&Get(draft,"status")!="Draft")return "Issued invoices cannot be edited.";
      if(Get(doc,"status")=="Draft")continue;
      var check=Value(doc,"taxCheck") as Map;
      if(draft==null||Get(doc,"status")!="Approved"||Get(doc,"reviewer").Trim()==""||!Equals(Value(check,"confirmed"),true)||
        Get(check,"draft")!=Get(draft,"revision")||Get(check,"reviewer")!=Get(doc,"reviewer")||
        !ValidTaxId(Get(doc,"buyerTax"))||!ValidTaxId(Get(doc,"sellerTax"))||
        draft.Keys.Union(doc.Keys).Except(new[]{"at","revision","status","reviewer","taxCheck","rule"}).Any(k=>FieldJson(draft,k)!=FieldJson(doc,k)))
        return "Approve an unchanged draft with verified tax evidence.";
      var lines=Rows(doc,"lines").ToArray();
      if(lines.Length==0||lines.Length>100||lines.Select(l=>Get(l,"id")).Distinct().Count()!=lines.Length||
        !(doc["lines"] is object[])||lines.Length!=((object[])doc["lines"]).Length)return "Invalid invoice lines.";
      if(Rows(doc,"sources").Any(s=>!Rows(next,"records").Any(r=>Get(r,"id")==Get(s,"id")&&Get(r,"revision")==Get(s,"revision")))||
         Rows(doc,"directoryRefs").Any(s=>!Rows(Value(next,"directory") as Map,"entries").Any(r=>Get(r,"id")==Get(s,"id")&&Get(r,"revision")==Get(s,"revision"))))
        return "Source or directory revision changed.";
      var quote=Value(doc,"quoteSource") as Map;
      if(quote!=null){
        var q=incoming.LastOrDefault(x=>Get(x,"id")==Get(quote,"id"));
        if(Get(q,"kind")!="Customer quotation"||Get(q,"status")!="Approved"||Get(q,"revision")!=Get(quote,"revision")||
          ExpiredDate(Get(q,"validThrough"))||FieldJson(q,"totals")!=FieldJson(doc,"totals"))return "Review the approved quotation.";
      }
      var current=incoming.GroupBy(item=>Get(item,"id")).Select(g=>g.Last()).Where(item=>Get(item,"kind")=="Sales invoice"&&Get(item,"status")!="Cancelled");
      decimal expected=0,subtotal=0,reductions=0,taxes=0;
      var currency=Get(doc,"currency");var totals=Value(doc,"totals") as Map;
      if(!new[]{"INR","USD","GBP","EUR"}.Contains(currency)||totals==null||Get(doc,"customer").Trim()==""||
         Get(doc,"seller").Trim()==""||PaymentReference(Get(doc,"number"))=="")return "Check invoice details.";
      if(current.Any(x=>Get(x,"id")!=id&&PaymentReference(Get(x,"number"))==PaymentReference(Get(doc,"number"))))return "Duplicate invoice number.";
      foreach(var line in lines){
        var key=Get(line,"id");
        var order=Rows(next,"records").FirstOrDefault(r=>Get(r,"id")==key&&Get(r,"type")=="order");
        int ordered;
        if(order==null||!Rows(doc,"sources").Any(s=>Get(s,"id")==key&&Get(s,"revision")==Get(order,"revision"))||
          Get(Fields(order),"sku")!=Get(line,"sku")||!Int32.TryParse(Get(Fields(order),"quantity"),out ordered)||
          !Regex.IsMatch(Get(line,"rate"),@"\A(?:100(?:\.0{1,2})?|[0-9]{1,2}(?:\.[0-9]{1,2})?)\z"))return "Review order, quantity and tax evidence.";
        var f=Fields(order);
        long price,agreed,discount,rate;int quantity;
        if((Get(f,"customer")!=""&&Get(f,"customer").Trim()!=Get(doc,"customer").Trim())||
          (Get(f,"currency")!=""&&Get(f,"currency").Trim().ToUpperInvariant()!=currency)||
          !Int32.TryParse(Get(line,"quantity"),out quantity)||quantity<=0||Get(line,"price")==""||
          !AmountOrZero(Get(line,"price"),currency,out price)||!AmountOrZero(Get(line,"discount"),currency,out discount)||
          !AmountOrZero(Get(line,"rate"),null,out rate)||rate>10000||
          (Get(f,"unitPrice")!=""&&(!AmountOrZero(Get(f,"unitPrice"),currency,out agreed)||price!=agreed)))return "Check price and customer evidence.";
        var gross=(decimal)quantity*price;
        if(gross<discount)return "Check invoice discount.";
        subtotal+=gross;reductions+=discount;
        taxes+=Decimal.Round((gross-discount)*rate/10000m,0,MidpointRounding.AwayFromZero);
        long billed=Rows(next,"openingPositions").SelectMany(p=>Rows(p,"lines")).Where(l=>Get(l,"id")==key).Sum(l=>Int64.Parse(Get(l,"quantity")));
        foreach(var l in current.SelectMany(x=>Rows(x,"lines")).Where(l=>Get(l,"id")==key)){
          int n;
          if(!Int32.TryParse(Get(l,"quantity"),out n)||n<=0||(billed+=n)>ordered)return "Excess invoice quantity.";
        }
        if(!BillingReady(next,order,billed,ordered))return "Review confirmation, accepted units and the current partial delivery plan.";
      }
      long charges,freight;
      if(!AmountOrZero(Get(doc,"charges"),currency,out charges)||!AmountOrZero(Get(doc,"freight"),currency,out freight))return "Check charges.";
      expected=subtotal-reductions+taxes+charges+freight;
      if(expected>100000000000000m||!Whole(totals,"total",(long)expected,(long)expected))return "Check invoice total.";
      foreach(var field in new Dictionary<string,decimal>{{"subtotal",subtotal},{"discount",reductions},{"tax",taxes},{"charges",charges},{"freight",freight}})
        if(totals.ContainsKey(field.Key)&&!Whole(totals,field.Key,(long)field.Value,(long)field.Value))return "Check invoice breakdown.";
    }
    return null;
  }
  string CheckChanges(Map next){
    var old=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
    if(FieldJson(old,"deliveryProofs")!=FieldJson(next,"deliveryProofs")){
      var existing=Rows(old,"deliveryProofs").ToArray();var proofs=Rows(next,"deliveryProofs").ToArray();
      var list=Value(next,"deliveryProofs") as object[];
      if(list==null||list.Length!=proofs.Length||proofs.Length!=existing.Length+1||
        json.Serialize(existing)!=json.Serialize(proofs.Take(existing.Length).ToArray())||
        old.Keys.Union(next.Keys).Except(new[]{"deliveryProofs"}).Any(k=>FieldJson(old,k)!=FieldJson(next,k)))return "Add one independent delivery receipt at a time.";
      var proof=proofs.Last();DateTime date;int n,ordered;
      var order=Rows(old,"records").SingleOrDefault(r=>Get(r,"type")=="order"&&Get(r,"id")==Get(proof,"order"));
      var f=Fields(order);
      if(new[]{"order","customer","reference","recipient","date"}.Any(k=>!(Value(proof,k) is string))||Private(order)||Get(proof,"revision")!=Get(order,"revision")||!Whole(proof,"revision",1,Int32.MaxValue)||
         Get(f,"customer").Trim()==""||Get(f,"sku")==""||Get(f,"orderId")==""||Get(f,"customer")!=Get(proof,"customer")||
         Regex.IsMatch(Get(f,"status"),"cancel|void|reject",RegexOptions.IgnoreCase)||
         proof.Keys.Except(new[]{"order","revision","customer","units","date","reference","recipient"}).Any()||
         !DateTime.TryParseExact(Get(proof,"date"),"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out date)||date>DateTime.Today||
         Get(proof,"recipient").Trim()==""||Get(proof,"recipient").Length>120||Get(proof,"reference").Length>120||
         PaymentReference(Get(proof,"reference"))==""||existing.Any(r=>PaymentReference(Get(r,"reference"))==PaymentReference(Get(proof,"reference")))||
         !Int32.TryParse(Get(f,"quantity"),out ordered)||!Int32.TryParse(Get(proof,"units"),out n)||!Whole(proof,"units",1,9999999)||
         proofs.Where(r=>Get(r,"order")==Get(order,"id")&&Get(r,"revision")==Get(order,"revision")).Sum(r=>Convert.ToInt64(r["units"]))>ordered)
         return "Verify a unique customer receipt, current revision, date and undelivered units.";
    }
    if(FieldJson(old,"openingPositions")!=FieldJson(next,"openingPositions"))return "Opening positions require independent recovery approval.";
    if(Rows(old,"openingPositions").Any(o=>Rows(next,"documents").Any(d=>Get(d,"id")==Get(o,"id")||
       String.Equals(PaymentReference(Get(d,"number")),Get(o,"number"),StringComparison.OrdinalIgnoreCase))))return "Recovered invoice already reserved.";
    if(next.ContainsKey("riskReviews")){
      var list=Value(next,"riskReviews") as object[];
      if(list==null||list.Length>300||Rows(next,"riskReviews").Count()!=list.Length)return "Invalid evaluation list.";
      foreach(var r in Rows(next,"riskReviews")){
        DateTime at,until;
        var basis=Value(r,"basis") as object[];
        if(!DateTime.TryParse(Get(r,"at"),out at)||!DateTime.TryParse(Get(r,"expires"),out until)||at.ToUniversalTime()>DateTime.UtcNow.AddSeconds(5)||
           (until.ToUniversalTime()-at.ToUniversalTime()).TotalDays>90||basis==null||basis.Length<20||basis.Length>48||
           Get(r,"consent")!="Local evaluation only"||!new[]{"Expected","Unusual"}.Contains(Get(r,"outcome"))||
           Get(r,"provider")!="log-distance-3"||Get(r,"version")!="1"||Get(r,"reviewer").Length>80||
           FieldJson(r,"features")!="[\"day\",\"total\",\"priorTotals\",\"currency\"]"||
           r.Keys.Except("id revision provider version day total currency basis reviewer outcome at expires features consent".Split(' ')).Any())
          return "Invalid local evaluation evidence.";
      }
    }
    if(next.ContainsKey("sourceEvidence")){
      var evidence=Value(next,"sourceEvidence") as object[];
      if(evidence==null||Rows(next,"sourceEvidence").Count()!=evidence.Length||
         Rows(next,"sourceEvidence").Any(row=>!(Value(row,"text") is string)||Get(row,"text").Length>65000)||
         Rows(next,"sourceEvidence").Sum(row=>(long)Get(row,"text").Length)>2000000)return "Invalid retained evidence.";
    }
    var retained=new HashSet<string>(Rows(next,"sourceEvidence").Select(row=>json.Serialize(row)));
    if(Rows(old,"sourceEvidence").Any(row=>!ExpiredDate(Get(row,"expires"))&&!retained.Contains(json.Serialize(row))))
      return "Preserve unexpired source evidence linked to saved records.";
    var priorPayments=new HashSet<string>(Rows(old,"records").Where(r=>Get(r,"type")=="payment")
      .Select(r=>Get(r,"id")+"|"+PaymentReference(Get(Fields(r),"paymentId"))),StringComparer.OrdinalIgnoreCase);
    var newPaymentReferences=Rows(next,"records").Where(r=>Get(r,"type")=="payment"&&
      !priorPayments.Contains(Get(r,"id")+"|"+PaymentReference(Get(Fields(r),"paymentId"))))
      .Select(r=>PaymentReference(Get(Fields(r),"paymentId"))).Where(reference=>reference!="").ToArray();
    var journalReferences=new HashSet<string>(Rows(next,"cashJournal").Where(r=>Get(r,"status")!="Rejected")
      .Select(r=>PaymentReference(Get(r,"reference"))),StringComparer.OrdinalIgnoreCase);
    if(newPaymentReferences.Any(journalReferences.Contains))return "This payment already has a cash journal entry.";
    if(state.RecoveryHistory!=null){
      var history=json.Deserialize<State>(state.RecoveryHistory);
      var blocked=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
      while(history!=null){
        var source=(Map)json.DeserializeObject(history.Data);
        foreach(var movement in Rows(source,"cashJournal").Where(m=>Get(m,"status")!="Rejected"))
          blocked.Add(Get(movement,"reference").Normalize(NormalizationForm.FormKC).Trim());
        history=history.RecoveryHistory==null?null:json.Deserialize<State>(history.RecoveryHistory);
      }
      if(newPaymentReferences.Any(blocked.Contains)||Rows(next,"cashJournal").Skip(Rows(old,"cashJournal").Count()).Any(m=>blocked.Contains(PaymentReference(Get(m,"reference")))))
        return "Historical movement reference already exists. Reconcile the original entry.";
    }
    var index=Rows(next,"records").ToDictionary(r=>Get(r,"id"));
    foreach(var before in Rows(old,"records")){
      Map after;
      if(!index.TryGetValue(Get(before,"id"),out after))return "Preserve saved business records and their revision history.";
      int previous;
      if(!Int32.TryParse(Get(before,"revision"),out previous)||Get(after,"type")!=Get(before,"type")||
         (int)after["revision"]<previous || (int)after["revision"]==previous && FieldJson(after,"fields")!=FieldJson(before,"fields"))
        return "Changed evidence requires a new record revision.";
      if(Equals(Value(before,"restricted"),true)&&!Equals(Value(after,"restricted"),true))return "Keep the protected classification on revised evidence.";
    }
    var earlier=Rows(old,"purchaseExports").ToArray();
    var current=Rows(next,"purchaseExports").ToArray();
    if(Value(next,"purchaseExports")!=null&&(!(next["purchaseExports"] is object[])||current.Length!=((object[])next["purchaseExports"]).Length))
      return "Invalid purchase export log.";
    if(current.Length<earlier.Length||json.Serialize(current.Take(earlier.Length).ToArray())!=json.Serialize(earlier)||
       current.Select(e=>Get(e,"key")).Distinct(StringComparer.OrdinalIgnoreCase).Count()!=current.Length||
       current.Select(e=>Get(e,"id")).Distinct().Count()!=current.Length)return "Preserve previous purchase exports. Duplicate voucher references are blocked.";
    var voucherKeys=new HashSet<string>(earlier.Select(CanonicalVoucherKey),StringComparer.Ordinal);
    foreach(var added in current.Skip(earlier.Length)){
      var key=CanonicalVoucherKey(added);
      if(key==null||!voucherKeys.Add(key))return "A matching supplier voucher is already logged or invalid.";
    }
    if(state.Data!=null && current.Length>earlier.Length+1)return "Export one checked invoice at a time.";
    if(state.Data!=null)foreach(var item in current.Skip(earlier.Length)){
      Map invoice;
      if(!index.TryGetValue(Get(item,"id"),out invoice)||Get(invoice,"type")!="invoice"||Get(invoice,"revision")!=Get(item,"revision")||
         Get(item,"ledger")!=Get(Fields(invoice),"supplier")||String.IsNullOrWhiteSpace(Get(item,"author"))||
         !ValidExportKey(item,invoice)||
         !Rows(old,"invoiceReviews").Any(r=>Get(r,"id")==Get(item,"id")&&Get(r,"status")=="Approved"&&Get(r,"at")==Get(item,"approved")&&Get(r,"signature")!="")||
         old.Keys.Union(next.Keys).Except(new[]{"purchaseExports","sourceEvidence"}).Any(k=>FieldJson(old,k)!=FieldJson(next,k)))
        return "Prepare an export separately against the current approved supplier invoice.";
    }
    return null;
  }
  Map[] ReconciledEvidence(Map workspace,Map[] movements){
    if(movements.Length>200)return new Map[0];
    var accepted=new List<Map>();
    var balances=new Dictionary<string,long>();
    var ids=new HashSet<string>();
    foreach(var row in movements){
      string id=Get(row,"id"),type=Get(row,"type");
      if(Get(row,"status")!="Approved"||id==""||movements.Count(m=>Get(m,"id")==id)!=1||
         !NewCashEvidence(row,workspace,movements,true,true))continue;
      if(type=="Reversal"&&!ids.Contains(Get(row,"original")))continue;
      var allocations=Rows(row,"lines").Select(line=>new {
        invoice=json.Serialize(new[]{Get(line,"id"),Get(line,"revision")}), number=Get(line,"number"),
        revision=Get(line,"revision"), cents=Convert.ToInt64(Value(line,"cents"))
      }).ToArray();
      if(allocations.Any(a=>a.cents<0&&(!balances.ContainsKey(a.invoice)||balances[a.invoice]+a.cents<0)))continue;
      foreach(var a in allocations){
        long prior;
        balances.TryGetValue(a.invoice,out prior);
        balances[a.invoice]=prior+a.cents;
      }
      ids.Add(id);
      accepted.Add(new Map{{"id",id},{"reference",Get(row,"reference")},{"currency",Get(row,"currency")},
        {"type",type},{"amount",Get(row,"amount")},{"allocations",allocations}});
    }
    return accepted.ToArray();
  }
  // Never replay archived cash. An independently signed opening position reserves the original billed units.
  static bool AmountOrZero(string value,string currency,out long cents){
    cents=0;
    return value==""||Regex.IsMatch(value,@"\A0(?:\.0{1,2})?\z")||MoneyCents(value,out cents,currency);
  }
  Map[] OpeningPositions(Map file,Map[] entries,Map[] verified){
    var none=new Map[0];
    if(entries.Any(e=>Get(e,"reviewer").Trim()==""||Get(e,"author").Trim()==""||
      String.Equals(Get(e,"reviewer").Trim(),Get(e,"author").Trim(),StringComparison.OrdinalIgnoreCase)))return none;
    if(entries.Length==0||verified.Length!=entries.Length||Rows(file,"records").Any(r=>Get(r,"type")=="payment")||
      new[]{"openingPositions","collections","advances","returns","adjustments"}.Any(k=>Rows(file,k).Any()))return none;
    var docs=Rows(file,"documents").ToArray();
    var invoices=docs.GroupBy(d=>Get(d,"id")).Select(g=>g.Last()).Where(d=>Get(d,"kind")=="Sales invoice"&&Get(d,"status")!="Cancelled").ToArray();
    var positions=new List<Map>();
    var quantities=new Dictionary<string,long>();
    var numbers=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    var allocations=entries.SelectMany(e=>Rows(e,"lines")).ToList();
    foreach(var invoice in invoices){
      var key=Get(invoice,"id");var number=PaymentReference(Get(invoice,"number"));
      var currency=Get(invoice,"currency");var rev=Get(invoice,"revision");
      var totals=Value(invoice,"totals") as Map;
      var tax=Value(invoice,"taxCheck") as Map;
      var lines=Rows(invoice,"lines").ToArray();
      var matched=allocations.Where(l=>Get(l,"id")==key&&Get(l,"revision")==rev).ToArray();
      if(key==""||number==""||!numbers.Add(number)||Get(invoice,"status")!="Approved"||!matched.Any()||
         !Whole(invoice,"revision",2,Int32.MaxValue)||Get(invoice,"reviewer").Trim()==""||
         !Equals(Value(tax,"confirmed"),true)||Get(tax,"reviewer")!=Get(invoice,"reviewer")||
         !Whole(tax,"draft",(int)invoice["revision"]-1,(int)invoice["revision"]-1)||
         !ValidTaxId(Get(invoice,"sellerTax"))||!ValidTaxId(Get(invoice,"buyerTax"))||
         Get(invoice,"seller").Trim()==""||Get(invoice,"customer").Trim()==""||
         Get(invoice,"advanceId")!=""||lines.Length==0||lines.Length>100||!Whole(totals,"total",1,100000000000000L)||
         lines.Select(l=>Get(l,"id")).Distinct().Count()!=lines.Length||
         !docs.Any(d=>Get(d,"id")==key&&Get(d,"status")=="Draft"&&Get(d,"revision")==Get(tax,"draft")&&
           new[]{"number","customer","seller","currency","lines","sources","totals","buyerTax","sellerTax"}.All(k=>FieldJson(invoice,k)==FieldJson(d,k))))return none;
      decimal expected=0;
      foreach(var line in lines){
        string id=Get(line,"id");
        var row=Rows(file,"records").FirstOrDefault(r=>Get(r,"id")==id&&Get(r,"type")=="order");
        var fields=Value(row,"fields") as Map;
        int n,ordered;long price,discount,rate,prior,agreed;
        if(row==null||!Rows(invoice,"sources").Any(s=>Get(s,"id")==id&&Get(s,"revision")==Get(row,"revision"))||
          Get(fields,"customer")!=Get(invoice,"customer")||Get(fields,"currency")!=currency||Get(fields,"sku")!=Get(line,"sku")||
          !Int32.TryParse(Get(fields,"quantity"),out ordered)||!Int32.TryParse(Get(line,"quantity"),out n)||n<=0||
          !MoneyCents(Get(line,"price"),out price,currency)||!MoneyCents(Get(fields,"unitPrice"),out agreed,currency)||price!=agreed||
          !AmountOrZero(Get(line,"discount"),currency,out discount)||
          Get(line,"rate")==""||!AmountOrZero(Get(line,"rate"),null,out rate)||rate>10000)return none;
        quantities.TryGetValue(id,out prior);
        if((quantities[id]=prior+n)>ordered)return none;
        decimal net=(decimal)n*price-discount;
        if(net<0)return none;
        expected+=net+Decimal.Round(net*rate/10000m,0,MidpointRounding.AwayFromZero);
      }
      long fees,freight;
      if(!AmountOrZero(Get(invoice,"charges"),currency,out fees)||!AmountOrZero(Get(invoice,"freight"),currency,out freight))return none;
      var total=Convert.ToInt64(totals["total"]);
      var paid=matched.Sum(l=>Convert.ToDecimal(l["cents"]));
      if(expected+fees+freight!=total||paid<0||paid>total)return none;
      foreach(var l in matched)allocations.Remove(l);
      positions.Add(new Map{{"id",key},{"number",number},{"revision",invoice["revision"]},{"party",invoice["customer"]},
        {"issuer",invoice["seller"]},{"currency",currency},{"total",total},{"received",(long)paid},{"net",total-(long)paid},
        {"sources",invoice["sources"]},{"lines",lines.Select(l=>new {id=l["id"],quantity=l["quantity"]}).ToArray()}});
    }
    return allocations.Count==0?positions.ToArray():none;
  }
  VaultPlan activation;
  object Activate(Map input,Account actor,string token){
    bool owner=actor.Role=="Owner";
    var op=Get(input,"op");
    if(op=="activation-view"&&Shape(input)&&(!state.RecoveryHold||!owner&&(actor.Role!="Manager"||!actor.PersonalPassword)))
      return new {held=state.RecoveryHold,report=owner?state.ActivationReport:null};
    if(!state.RecoveryHold||state.RecoveryHistory==null||!owner&&(actor.Role!="Manager"||!actor.PersonalPassword))return Denied();
    var past=CleanSnapshot(json.Deserialize<State>(state.RecoveryHistory),0);
    var file=(Map)json.DeserializeObject(past.Data);
    var entries=Rows(file,"cashJournal").ToArray();
    var reconciled=ReconciledEvidence(file,entries);
    var opening=new Map[0];
    if(past.RecoveryHistory==null){
      try{opening=OpeningPositions(file,entries,reconciled);}
      catch(Exception){opening=new Map[0];} // Unsupported legacy detail stays quarantined.
    }
    var queue=past.Jobs.Where(j=>Get(j,"status")=="Ready for review"&&j.ContainsKey("binary")).ToList();
    var active=state.Accounts.Where(a=>!a.Disabled).ToList();
    bool ready=active.All(a=>a.Role=="Owner"||a.PersonalPassword)&&active.Any(a=>a.Role=="Manager");
    var identity=ReviewHash(new object[]{Destination(),past,state.Data,state.RecoveryHistory==null?null:HybridProvider.Hash(state.RecoveryHistory)});
    var p=activation;
    if(p!=null&&(p.Destination!=identity||!sessions.ContainsKey(p.Owner)||p.Until<=DateTime.UtcNow||
      p.Reviewer!=null&&!sessions.ContainsKey(p.Reviewer)))activation=p=null;
    var summary=json.Serialize(new {historicalMovements=entries.Length,pending=entries.Count(e=>Get(e,"status")=="Pending"),
      historicalDocuments=Rows(file,"documents").Count(),links=Rows(file,"relationships").Count(),
      previousRoles=past.Accounts.Select(a=>a.Name+" / "+a.Role+(a.Disabled?" / disabled":"")).ToArray(),
      activeRoles=active.Select(a=>a.Name+" / "+a.Role).ToArray(),binaryJobs=queue.Count,
      reconciliation=entries.Take(200).Select(row=>new {reference=Get(row,"reference"),type=Get(row,"type"),
        status=Get(row,"status"),currency=Get(row,"currency"),amount=Get(row,"amount"),allocations=Rows(row,"lines").Count()}).ToArray(),
      eligibleOpeningPositions=opening,verifiedEvidence=reconciled,unresolvedMovements=entries.Length-reconciled.Length,
      moreMovements=Math.Max(0,entries.Length-200),
      settings="Strict Local, paused, previous policies and approvals inactive"});
    if(op=="activation-view"&&Shape(input))return new {held=true,ready=ready,summary=summary,basis=identity,
      digest=p==null?null:p.Digest,signed=p!=null&&p.Reviewer!=null,note=p==null?null:p.Summary};
    if(!ready)return Fail("Change initial employee passphrases or disable unused accounts first.");
    if(op=="activation-request"&&owner&&(Shape(input,"basis","note","jobs","confirm","previous")||Shape(input,"basis","note","jobs","confirm","previous","finance"))){
      if(Get(input,"basis")!=identity || Get(input,"previous")!=(p==null?"":p.Digest))return Fail("Recovery review changed. Refresh the company before requesting approval.");
      if(p!=null&&p.Owner!=token)return Fail("An owner session already has a recovery request. Use that session or sign it out.");
      if(Get(input,"confirm")!="reviewed"||!new[]{"hold","review"}.Contains(Get(input,"jobs")))return Denied();
      string note=Get(input,"note").Trim();
      if(note.Length<12||note.Length>300)return Fail("Provide a reconciliation reference of 12 to 300 characters.");
      string finance=Get(input,"finance");
      if(finance!=""&&finance!="hold"&&finance!="record"&&finance!="opening")return Denied();
      if(finance=="opening"&&opening.Length==0)return Fail("Keep these balances quarantined. Complete current invoice, order, tax and movement evidence is required.");
      if(finance=="record"&&reconciled.Length==0)return Fail("No movements have complete approved source evidence.");
      var request=json.Serialize(new {reference=note,jobs=Get(input,"jobs"),
        openingPositions=finance=="opening"?opening:new Map[0],
        reconciled=finance=="record"||finance=="opening"?reconciled:new Map[0],
        review=finance=="opening"?"Approve checked opening positions for operational balances. No archived payments are posted.":"Reconciliation records evidence only. Financial history remains quarantined."});
      activation=new VaultPlan{Owner=token,Until=DateTime.UtcNow.AddMinutes(10),Destination=identity,Summary=request,
        Digest=HybridProvider.Hash(identity+Guid.NewGuid().ToString("N")+request)};
      Save(actor.Name+" / Requested operational recovery / "+activation.Digest);return new {ok=true};
    }
    if(p==null||!Shape(input,"digest")||Get(input,"digest")!=p.Digest)return Denied();
    if(op=="activation-sign"&&!owner&&p.Reviewer==null){
      p.Reviewer=token;Save(actor.Name+" / Reviewed operational recovery / "+p.Digest);return new {ok=true};
    }
    if(op!="activation-apply"||!owner||p.Owner!=token||p.Reviewer==null||
       !active.Any(a=>a.Name==sessions[p.Reviewer].Name&&a.Role=="Manager"&&a.PersonalPassword))return Denied();
    var previous=state;
    var next=json.Deserialize<State>(json.Serialize(state));
    var choice=(Map)json.DeserializeObject(p.Summary);
    if(Get(choice,"jobs")=="review"){
      var seen=new HashSet<string>();
      foreach(var job in queue){
        string ext=Path.GetExtension(Get(job,"name")).ToLowerInvariant();
        if(!new[]{".pdf",".png",".jpg",".jpeg",".xlsx"}.Contains(ext)||!seen.Add(Get(job,"hash")))continue;
        var id=Guid.NewGuid().ToString("N");
        next.Jobs.Add(new Map{{"id",id},{"key","recovered-"+id},{"status","Ready for review"},{"name","Recovered-"+id+ext},
          {"kind","Restored attachment / manual review"},{"attempt","0"},{"at",DateTime.UtcNow.ToString("o")},{"binary",Get(job,"binary")},{"hash",Get(job,"hash")}});
      }
    }
    if(Rows(choice,"openingPositions").Any()){
      if(opening.Length==0||json.Serialize(opening)!=FieldJson(choice,"openingPositions"))return Denied();
      var live=(Map)json.DeserializeObject(next.Data);
      live["openingPositions"]=opening;
      next.Data=json.Serialize(live);
    }
    next.RecoveryHold=false;next.Revision++;next.Paused=true;next.FolderPaused=true;
    next.ActivationReport=json.Serialize(new {at=DateTime.UtcNow.ToString("o"),owner=actor.Name,manager=sessions[p.Reviewer].Name,
      request=choice,digest=p.Digest,scope=json.DeserializeObject(summary),jobsForReview=next.Jobs.Count,financialEntriesPosted=0});
    try{state=next;Save(actor.Name+" / Activated review workspace / "+p.Digest);}catch{state=previous;throw;}
    Invalidate();sessions.Clear();return new {ok=true};
  }
  sealed class VaultPlan {
    internal string Owner, Reviewer, Digest, Summary, History, Destination;
    internal DateTime Until;
  }
  VaultPlan vaultPlan;
  const int VaultMax=22000000;
  static readonly byte[] Magic=Encoding.ASCII.GetBytes("CLAREON-COMPANY-01");
  static byte[] Portable(byte[] input,string secret,bool seal){
    // PBKDF2 yields independent AES-256 and HMAC-SHA256 keys. Authenticate the
    // version, salt, IV and ciphertext before attempting to decrypt anything.
    int offset=Magic.Length+32;
    if(input.Length>VaultMax || (!seal && (input.Length<offset+48 || !input.Take(Magic.Length).SequenceEqual(Magic))))throw new InvalidDataException();
    byte[] salt=seal?Random(16):input.Skip(Magic.Length).Take(16).ToArray();
    byte[] iv=seal?Random(16):input.Skip(Magic.Length+16).Take(16).ToArray();
    byte[] keys=Derive(secret,Convert.ToBase64String(salt),64);
    try{
      using(var mac=new HMACSHA256(keys.Skip(32).ToArray()))
      using(var aes=Aes.Create()){
        aes.Key=keys.Take(32).ToArray();aes.IV=iv;aes.Mode=CipherMode.CBC;aes.Padding=PaddingMode.PKCS7;
        if(!seal){
          int n=input.Length-32;
          byte[] expected=mac.ComputeHash(input,0,n);
          int bad=0;for(int i=0;i<32;i++)bad|=expected[i]^input[n+i];
          if(bad!=0)throw new CryptographicException();
          using(var dec=aes.CreateDecryptor())return dec.TransformFinalBlock(input,offset,n-offset);
        }
        using(var enc=aes.CreateEncryptor()){
          var encrypted=enc.TransformFinalBlock(input,0,input.Length);
          var header=Magic.Concat(salt).Concat(iv).Concat(encrypted).ToArray();
          return header.Concat(mac.ComputeHash(header)).ToArray();
        }
      }
    }finally{Array.Clear(keys,0,keys.Length);}
  }
  State CleanSnapshot(State original,int depth){
    if(depth>5)throw new InvalidDataException();
    var snapshot=json.Deserialize<State>(json.Serialize(original));
    snapshot.ProfileInfo.SigningPin="";
    snapshot.SampleConsent=false;snapshot.QueueEnabled=false;
    foreach(var job in snapshot.Jobs){job.Remove("aiResult");job.Remove("aiState");job.Remove("aiRun");}
    snapshot.Vault=null;snapshot.HistoryDigest=null;
    snapshot.Accounts=snapshot.Accounts.Select(a=>new Account{Name=a.Name,Role=a.Role,Disabled=a.Disabled}).ToList();
    if(snapshot.Accounts.Count(a=>a.Role=="Owner"&&!a.Disabled)!=1 ||
       snapshot.Accounts.Any(a=>!Regex.IsMatch(a.Name,"^[a-z0-9][a-z0-9._-]{2,47}$") || a.Role!="Owner"&&!Roles.Contains(a.Role)) ||
       snapshot.Accounts.Select(a=>a.Name).Distinct().Count()!=snapshot.Accounts.Count ||
       !new[]{1,7,30,90}.Contains(snapshot.Retention))throw new InvalidDataException();
    // Validate retained payloads independently of the outer archive envelope.
    if(snapshot.Jobs.Count>500)throw new InvalidDataException();
    using(var sha=SHA256.Create()){
      foreach(var job in snapshot.Jobs.Where(j=>j.ContainsKey("binary"))){
        if(Get(job,"status")!="Ready for review" || job.ContainsKey("text"))throw new InvalidDataException();
        var content=Convert.FromBase64String(Get(job,"binary"));
        if(content.Length<1 || content.Length>2000000 ||
           Convert.ToBase64String(sha.ComputeHash(content))!=Get(job,"hash"))throw new InvalidDataException();
      }
    }
    if(snapshot.Jobs.Any(j=>Get(j,"status")=="Ready for review" && !j.ContainsKey("binary") && String.IsNullOrWhiteSpace(Get(j,"text"))))throw new InvalidDataException();
    ExpireJobs(snapshot);
    var cutoff=DateTime.UtcNow.AddDays(-snapshot.Retention).ToString("o");
    snapshot.AiEvents.RemoveAll(r=>String.CompareOrdinal(Get(r,"at"),cutoff)<0);
    snapshot.Interactions.RemoveAll(r=>String.CompareOrdinal(Get(r,"at"),cutoff)<0);
    if(snapshot.RecoveryHistory!=null)snapshot.RecoveryHistory=json.Serialize(CleanSnapshot(json.Deserialize<State>(snapshot.RecoveryHistory),depth+1));
    var f=json.DeserializeObject(snapshot.Data) as Map;
    if(Get(f,"schema")!="6"||!(Value(f,"records") is object[])||!(Value(f,"events") is object[])||
       !(Value(f,"reviewHistory") is object[])||!(Value(f,"decisions") is Map))throw new InvalidDataException();
    var records=Rows(f,"records").ToArray();
    if(records.Length>3000||records.Length!=((object[])f["records"]).Length||
       records.Select(r=>Get(r,"id")).Distinct().Count()!=records.Length ||
       records.Any(r=>String.IsNullOrWhiteSpace(Get(r,"id"))||!Whole(r,"revision",1,Int32.MaxValue)||
         !new[]{"order","invoice","receipt","quote","spec","payment","listing","packaging"}.Contains(Get(r,"type"))||
         Fields(r)==null||Fields(r).Values.Any(v=>!(v is string))))throw new InvalidDataException();
    foreach(var key in new[]{"events","reviewHistory","resolutions","operatingHistory","invoicePolicyHistory","sourceEvidence","documents","cashJournal","relationships"})
      if(f.ContainsKey(key)&&(!(f[key] is object[])||Rows(f,key).Count()!=((object[])f[key]).Length))throw new InvalidDataException();
    if(!NestedHistory(f))throw new InvalidDataException();
    PruneSourceEvidence(f);
    snapshot.Data=json.Serialize(f);
    return snapshot;
  }
  // Historical financial ledgers, policies and staff remain available for reconciliation.
  // Only non-authorising business inputs enter the new operating workspace.
  string WorkingCopy(State source){
    var file=(Map)json.DeserializeObject(source.Data);
    var clean=new Map{{"schema",6},{"version",1},{"decisions",new Map()},{"reviewHistory",new object[0]}};
    foreach(var key in new[]{"events","sourceEvidence","seller","directory","documentSettings","purchaseExports"})
      if(file.ContainsKey(key))clean[key]=file[key];
    var records=Rows(file,"records").ToArray();
    foreach(var row in records){
      foreach(var key in row.Keys.Except(new[]{"id","type","revision","fields","identity","origin","source","label","updated","restricted"}).ToArray())row.Remove(key);
      row["approved"]=false;
    }
    var ids=new HashSet<string>(records.Select(r=>Get(r,"id")));
    clean["recoveredLinks"]=Rows(file,"relationships").Where(r=>ids.Contains(Get(r,"a"))&&ids.Contains(Get(r,"b"))&&Get(r,"a")!=Get(r,"b"))
      .Select(r=>new {a=Get(r,"a"),b=Get(r,"b"),prior=Get(r,"status")}).ToArray();
    clean["records"]=records;
    var raw=json.Serialize(clean);
    if(raw.Length>20000000)throw new InvalidDataException();
    return raw;
  }
  // Reflection field order is not stable across collections. Keep array order, all keys and typed values.
  string ReviewTree(object v){
    var obj=v as Map;
    if(obj!=null)return "{"+String.Join(",",obj.OrderBy(k=>k.Key,StringComparer.Ordinal).Select(k=>json.Serialize(k.Key)+":"+ReviewTree(k.Value)))+"}";
    var items=v as object[];
    if(items!=null)return "["+String.Join(",",items.Select(ReviewTree))+"]";
    return json.Serialize(v);
  }
  string ReviewHash(object v){return HybridProvider.Hash(ReviewTree(json.DeserializeObject(json.Serialize(v))));}
  string Destination(){
    return ReviewHash(new object[]{state.Vault,state.Revision,state.PolicyVersion,state.Privacy,state.Retention,
      state.Watch,state.Paused,state.FolderPaused,state.FinancialPaused,state.LabPreview,state.WatchHistory,state.LocalAiEnabled,state.Stopped,state.Jobs,state.Observations,state.AiEvents,state.Interactions,
      state.Accounts.Select(a=>new object[]{a.Name,a.Role,a.Disabled,a.PersonalPassword}).ToArray()});
  }
  bool EmptyDestination(){
    return state.Data==null && state.Revision==0 && state.RecoveryHistory==null && !state.Watch && !state.Jobs.Any() &&
      !state.Observations.Any()&&!state.AiEvents.Any()&&!state.Interactions.Any();
  }
  object VaultOperation(Map input,Account user,string token){
    string op=Get(input,"op"),secret=Get(input,"secret");
    bool owner=user.Role=="Owner";
    if(!owner && (user.Role!="Manager"||!user.PersonalPassword))return Denied();
    if(op=="vault-export"||op=="vault-stage"){
      if(!owner||secret.Trim().Length<16||secret.Length>256)return Denied();
      if(op=="vault-export"){
        if(!Shape(input,"secret","revision")||Get(input,"revision")!=state.Revision.ToString()||state.Data==null||!Intact())return Denied();
        byte[] bytes;
        try{
          var raw=Encoding.UTF8.GetBytes(json.Serialize(CleanSnapshot(state,0)));
          if(raw.Length>VaultMax-128)return Fail("Company backup exceeds the 22 MB portable limit.");
          bytes=Portable(raw,secret,true);
          if(!Portable(bytes,secret,false).SequenceEqual(raw))throw new InvalidDataException();
        }catch{return Fail("Company backup verification failed. Check the workspace and size.");}
        state.LastBackup=DateTime.UtcNow.ToString("o");state.BackupRevision=state.Revision;
        Save(user.Name+" / Verified portable company export / "+state.Revision);
        return new {archive=Convert.ToBase64String(bytes)};
      }
      if(!Shape(input,"secret","archive")||!EmptyDestination())return Denied();
      vaultPlan=null;
      try{
        var bytes=Portable(Convert.FromBase64String(Get(input,"archive")),secret,false);
        var snap=CleanSnapshot(json.Deserialize<State>(new UTF8Encoding(false,true).GetString(bytes)),0);
        var f=(Map)json.DeserializeObject(snap.Data);
        WorkingCopy(snap);
        var plan=new VaultPlan{Owner=token,Until=DateTime.UtcNow.AddMinutes(10),Destination=Destination(),History=json.Serialize(snap)};
        plan.Digest=HybridProvider.Hash(plan.Destination+Guid.NewGuid().ToString("N")+plan.History);
        plan.Summary=json.Serialize(new {revision=snap.Revision,staff=snap.Accounts.Count,records=Rows(f,"records").Count(),documents=Rows(f,"documents").Count(),
          movements=Rows(f,"cashJournal").Count(),investigations=Rows(f,"resolutions").Count(),jobs=snap.Jobs.Count,audit=snap.Audit.Count,ai=snap.AiEvents.Count});
        vaultPlan=plan;
      }catch{return Fail("Wrong passphrase, damaged archive or unsupported company data.");}
      Save(user.Name+" / Staged recovery / "+vaultPlan.Digest);
      return new {ok=true};
    }
    if(op=="vault-history"){
      if(!owner||!Shape(input)||state.RecoveryHistory==null)return Denied();
      var historical=CleanSnapshot(json.Deserialize<State>(state.RecoveryHistory),0);
      Save(user.Name+" / Inspected recovery history");
      return new {history=json.Serialize(historical)};
    }
    var p=vaultPlan;
    if(p!=null && (!EmptyDestination()||p.Destination!=Destination()||!sessions.ContainsKey(p.Owner)||p.Until<=DateTime.UtcNow||
        (p.Reviewer!=null&&!sessions.ContainsKey(p.Reviewer))))vaultPlan=p=null;
    if(op=="vault-view"&&Shape(input)){
      if(p==null||owner&&token!=p.Owner)return new {pending=false,history=owner&&state.RecoveryHistory!=null,empty=owner&&EmptyDestination(),revision=state.Revision};
      return new {pending=true,digest=p.Digest,summary=p.Summary,signed=p.Reviewer!=null,expires=p.Until.ToString("o")};
    }
    if(p==null||!Shape(input,"digest")||p.Digest!=Get(input,"digest")||owner&&token!=p.Owner)return Denied();
    if(op=="vault-reject"){vaultPlan=null;Save(user.Name+" / Discarded recovery / "+p.Digest);return new {ok=true};}
    if(!owner&&op=="vault-sign"&&p.Reviewer==null){
      p.Reviewer=token;Save(user.Name+" / Approved recovery / "+p.Digest);return new {ok=true};
    }
    if(!owner||op!="vault-apply"||p.Reviewer==null||!state.Accounts.Any(a=>a.Name==sessions[p.Reviewer].Name&&a.Role=="Manager"&&!a.Disabled&&a.PersonalPassword))return Denied();
    var prior=state;
    var snap2=CleanSnapshot(json.Deserialize<State>(p.History),0);
    if(!SameState(json.Serialize(snap2),p.History)){vaultPlan=null;return Fail("Retention changed. Preview the backup again.");}
    var next=json.Deserialize<State>(json.Serialize(state));
    next.RecoveryHold=true;next.Data=WorkingCopy(snap2);next.RecoveryHistory=p.History;next.Revision=1;
    next.Privacy="Strict Local";next.Paused=true;next.LocalAiEnabled=false;next.Stopped=true;next.Retention=snap2.Retention;
    next.Vault=Guid.NewGuid().ToString("N");next.PolicyVersion++;next.HistoryDigest=null;
    var reviewer=sessions[p.Reviewer].Name;
    try{
      state=next;
      Save(user.Name+" / Restored historical company with "+reviewer+" / "+p.Digest);
    }catch{state=prior;throw;}
    Invalidate();sessions.Clear();
    return new {ok=true};
  }
}
