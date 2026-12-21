using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Map=System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class Company {
  internal sealed class CompanyProfile {
    public string Company="",Industry="",Type="Unspecified",Currency="INR",Language="English",Support="",Performance="Balanced",SigningPin="";
    public bool Guided=true;
  }
  static bool SensitiveRole(string role){return new[]{"Owner","Administrator","Manager","Accounting"}.Contains(role);}
  static bool ShortText(string text,int max){
    return text.Length<=max&&!Regex.IsMatch(text,@"[\p{Cc}\p{Cf}\p{Cs}]");
  }
  internal int LimitThreads(int requested){
    lock(gate){return state!=null&&state.ProfileInfo.Performance=="Low CPU"?Math.Min(requested,2):requested;}
  }
  static void ForgetRecovery(Account a){a.Recovery=null;a.RecoveryUntil=null;a.RecoverRetry=0;a.RecoverFailures=0;}
  void EndSessions(string name,string keep){
    foreach(var id in sessions.Where(p=>p.Value.Name==name&&p.Key!=keep).Select(p=>p.Key).ToArray()){Revoke(id);sessions.Remove(id);}
  }
  static bool EqualCode(string left,string right){
    if(left==null||right==null||left.Length!=right.Length)return false;
    int diff=0;for(int i=0;i<left.Length;i++)diff|=left[i]^right[i];return diff==0;
  }
  string RecoveryProof(Account a,string code){return HybridProvider.Hash("recovery-v1|"+state.Vault+"|"+a.Name+"|"+a.Salt+"|"+code);}
  object Recover(Map input,Account a,DateTime now){
    string code=Get(input,"code").Trim(),password=Get(input,"password");
    var invalid=Fail("Recovery unavailable. Check your current code or contact the owner.");
    if(!Shape(input,"name","password","code")||password.Trim().Length<14||password.Length>256||
       a==null||a.Disabled||a.Recovery==null||a.RecoverRetry>now.Ticks||code.Length>100||
       String.CompareOrdinal(a.RecoveryUntil,now.ToString("o"))<=0)return invalid;
    if(!EqualCode(RecoveryProof(a,code),a.Recovery)){
      if(++a.RecoverFailures>=5)a.RecoverRetry=now.AddMinutes(5).Ticks;
      Save("Recovery denied / "+a.Name);return invalid;
    }
    if(Matches(a,password))return Fail("Choose a different passphrase.");
    a.Salt=Convert.ToBase64String(Random(16));a.Hash=Convert.ToBase64String(Derive(password,a.Salt));
    ForgetRecovery(a);a.Failures=0;a.Retry=0;
    EndSessions(a.Name,null);Invalidate();state.AdminRevision++;
    Save("Account recovered / "+a.Name);return new {ok=true};
  }
  bool ConfirmPass(Account actor,string value){
    if(value.Length>256||actor.Retry>DateTime.UtcNow.Ticks)return false;
    if(Matches(actor,value)){actor.Failures=0;actor.Retry=0;return true;}
    if(++actor.Failures>=5){actor.Retry=DateTime.UtcNow.AddMinutes(5).Ticks;EndSessions(actor.Name,null);}
    Save("Failed sign-in / "+actor.Name+" / confirmation");return false;
  }
  object AccountCode(Account actor,Account target,Map input){
    if(target==null||target.Disabled||!Shape(input,"name","current")||!ConfirmPass(actor,Get(input,"current")))return Denied();
    bool own=actor==target;
    if(!own&&(actor.Role!="Owner"||SensitiveRole(target.Role)))return Denied();
    if(own&&actor.Role!="Owner"&&!actor.PersonalPassword)return Fail("Change your initial passphrase before creating a recovery code.");
    if(!own){
      EndSessions(target.Name,null);target.PersonalPassword=false;
      target.Salt=Convert.ToBase64String(Random(16));
      target.Hash=Convert.ToBase64String(Derive(Convert.ToBase64String(Random(32)),target.Salt));
    }
    var code=Convert.ToBase64String(Random(32));ForgetRecovery(target);
    target.Recovery=RecoveryProof(target,code);
    target.RecoveryUntil=(own?DateTime.UtcNow.AddYears(1):DateTime.UtcNow.AddMinutes(15)).ToString("o");
    state.AdminRevision++;Save(actor.Name+" / Issued recovery code / "+target.Name);
    return new {code,until=target.RecoveryUntil};
  }
  object ProfileChange(Map input,Account actor){
    if(!Shape(input,"revision","company","industry","type","currency","language","support","performance","guided")||
      Get(input,"revision")!=state.AdminRevision.ToString())return Fail("Refresh company settings before saving.");
    var p=new CompanyProfile{Company=Get(input,"company").Trim(),Industry=Get(input,"industry").Trim(),Type=Get(input,"type"),
      Currency=Get(input,"currency"),Language=Get(input,"language"),Support=Get(input,"support").Trim(),Performance=Get(input,"performance"),
      Guided=Get(input,"guided")=="yes",SigningPin=state.ProfileInfo.SigningPin};
    if(p.Company.Length<2||!ShortText(p.Company,100)||!ShortText(p.Industry,80)||!ShortText(p.Support,160)||
      !new[]{"Unspecified","Sole proprietor","Partnership","Company","Cooperative","Other"}.Contains(p.Type)||
      !new[]{"INR","USD","GBP","EUR"}.Contains(p.Currency)||!new[]{"English","Hindi","Gujarati"}.Contains(p.Language)||
      !new[]{"Balanced","Low CPU"}.Contains(p.Performance)||!new[]{"yes","no"}.Contains(Get(input,"guided"))||
      p.Support!=""&&!Regex.IsMatch(p.Support,@"\A[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,24}\z"))
      return Fail("Check company, preferences and optional support email.");
    var old=state.ProfileInfo;
    state.ConfigurationHistory.Insert(0,new Map{{"at",DateTime.UtcNow.ToString("o")},{"actor",actor.Name},{"revision",state.AdminRevision},
      {"company",old.Company},{"currency",old.Currency},{"industry",old.Industry},{"type",old.Type},{"language",old.Language},{"performance",old.Performance},
      {"supportConfigured",old.Support!=""},{"guided",old.Guided}});
    state.ConfigurationHistory=state.ConfigurationHistory.Take(100).ToList();
    state.ProfileInfo=p;state.AdminRevision++;Invalidate();
    Save(actor.Name+" / Profile revision "+state.AdminRevision+" / "+p.Currency+" / "+p.Performance);
    return new {ok=true};
  }
  static Map[] Tasks(Map file){
    var actions=Value(file,"actions") as Map;
    return actions==null?new Map[0]:actions.Values.OfType<Map>().ToArray();
  }
  static bool Pending(Map t){return !new[]{"Done","Completed","Closed","Cancelled"}.Contains(Get(t,"status"));}
  object Transfer(Map input,Account user,bool depart){
    if(!Shape(input,"name","to","revision","reason","slot")||Get(input,"revision")!=state.Revision.ToString())return Denied();
    var old=state.Accounts.FirstOrDefault(a=>a.Name==Get(input,"name"));
    var next=state.Accounts.FirstOrDefault(a=>a.Name==Get(input,"to")&&!a.Disabled);
    string note=Get(input,"reason").Trim();int slot;
    if(old==null||old.Role=="Owner"||next==old||note.Length<3||!ShortText(note,240)||
       !Int32.TryParse(Get(input,"slot"),out slot)||(depart?slot!=-1:slot<0))return Denied();
    var file=state.Data==null?new Map():json.DeserializeObject(state.Data) as Map;
    var tasks=Tasks(file);
    var from=tasks.Where((t,i)=>(depart||i==slot)&&Pending(t)&&String.Equals(Get(t,"assignee"),old.Name,StringComparison.OrdinalIgnoreCase)).ToArray();
    if(!depart&&from.Length!=1)return Denied();
    if(from.Length>0){
      if(next==null||new[]{"Administrator","Reviewer","Owner"}.Contains(next.Role))return Fail("Choose an active employee who can complete these tasks.");
      var visible=VisibleKeys(file,next.Role);
      if(from.Any(t=>!CurrentTask(t,file,visible)||!(Value(t,"revision") is int)))return Fail("Refresh changed evidence and confirm access to all tasks. You can still disable access immediately.");
      foreach(var t in from){
        var step=new Map{{"assignee",next.Name},{"status","To do"},{"due",Get(t,"due")},{"note",note},{"at",DateTime.UtcNow.ToString("o")},{"from",old.Name},{"by",user.Name}};
        t["history"]=Rows(t,"history").Concat(new[]{step}).ToArray();
        foreach(string k in new[]{"assignee","status","note","at"})t[k]=step[k];
        t["revision"]=checked((int)t["revision"]+1);
      }
      var raw=json.Serialize(file);if(raw.Length>20000000)return Fail("Workspace size limit reached.");
      state.Data=raw;state.Revision++;
    }
    if(depart){old.Disabled=true;ForgetRecovery(old);EndSessions(old.Name,null);}
    Invalidate();state.AdminRevision++;
    Save(user.Name+" / "+(depart?"Departure":"Reassignment")+" / "+old.Name+" / "+from.Length+" to "+(next==null?"none":next.Name));
    return new {ok=true,count=from.Length};
  }
  static long Bytes(string file){return File.Exists(file)?new FileInfo(file).Length:0;}
  static readonly string[] ModelParts={"models","Qwen_Qwen3.5-2B-Q4_K_M.gguf"};
  static string RootFolder {get{return AppDomain.CurrentDomain.BaseDirectory;}}
  string ModelStatus(){
    var file=Path.Combine(RootFolder,ModelParts[0],ModelParts[1]);
    if(!File.Exists(file))return "Missing";
    try{
      CompanyStorage.Plain(Path.GetDirectoryName(file));CompanyStorage.Plain(file);
      using(var stream=File.OpenRead(file))using(var sha=SHA256.Create()){
        return stream.Length==1396198496&&BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","")=="57A1085840F497D764A7FC5D346922DBDE961EFB54CC792EA81D694FD846A1D8"?"Verified":"Mismatch";
      }
    }catch{return "Unavailable";}
  }
  internal static Func<string> GmailHealth=()=>"Disconnected";
  object Diagnostics(bool verify){
    var gmail=GmailHealth();
    var drive=new DriveInfo(Path.GetPathRoot(dir));
    return new {product="Clarion",edition="Hybrid",version=typeof(Company).Assembly.GetName().Version.ToString(3),
      server="Local loopback",gmail,integrationError=gmail=="Review tray connection",model="Qwen3.5-2B Q4_K_M",runtime="llama.cpp b13171 CPU",
      installed=File.Exists(Path.Combine(RootFolder,"runtime","llama-server.exe"))&&File.Exists(Path.Combine(RootFolder,ModelParts[0],ModelParts[1])),
      modelIntegrity=verify?ModelStatus():"Not checked here. Verified before inference.",
      localAI=state.LocalAiEnabled,cloud=false,remoteUpdates=false,queue=state.QueueEnabled,watch=state.Watch,
      paused=state.Paused||state.FolderPaused||intakeState.StartsWith("paused"),waiting=state.Jobs.Count(j=>Get(j,"status")=="Ready for review"),
      failed=state.Jobs.Count(j=>Get(j,"status")=="Failed"||Get(j,"aiState")=="Failed"),scanError=!String.IsNullOrEmpty(state.Error),
      backup=state.LastBackup==null?"No verified export recorded":state.BackupRevision==state.Revision?"Exported at current record revision":"Newer records",
      memoryMiB=Environment.WorkingSet/1048576,freeMiB=drive.AvailableFreeSpace/1048576,companyMiB=(Bytes(path)+Bytes(path+".bak")+1048575)/1048576,
      processorCount=Environment.ProcessorCount,history=Intact()?"Verified":"Review required"};
  }
  object Admin(Map input,Account actor,string token){
    string op=Get(input,"op"),name=Get(input,"name");
    bool owner=actor.Role=="Owner",manager=owner||actor.Role=="Administrator";
    var target=state.Accounts.FirstOrDefault(a=>a.Name==name);
    bool canManage=target!=null&&target!=actor&&target.Role!="Owner"&&(owner||manager&&!SensitiveRole(target.Role));
    if(op=="admin-view"&&Shape(input)){
      var file=owner&&state.Data!=null?json.DeserializeObject(state.Data) as Map:new Map();
      return new {revision=state.AdminRevision,workspace=state.Revision,company=state.ProfileInfo.Company,support=state.ProfileInfo.Support,
        language=state.ProfileInfo.Language,version=typeof(Company).Assembly.GetName().Version.ToString(3),display=actor.Display,
        profile=owner?state.ProfileInfo:null,changes=owner?state.ConfigurationHistory.Take(20).ToArray():null,
        recovery=actor.RecoveryUntil,alerts=actor.Alerts,dismissed=actor.Dismissed,
        sessions=sessions.Values.Count(s=>s.Name==actor.Name),permissions=Permissions(actor.Role),
        storage=owner?dir:null,diagnostics=owner?Diagnostics(false):null,lastBackup=owner?state.LastBackup:null,
        audit=manager?state.Audit.Take(100).ToArray():null,
        people=manager?state.Accounts.Select(a=>new {name=a.Name,role=a.Role,disabled=a.Disabled,display=a.Display,permissions=Permissions(a.Role),
          active=sessions.Values.Count(s=>s.Name==a.Name),locked=a.Retry>DateTime.UtcNow.Ticks,recovery=a.RecoveryUntil!=null,personal=a.PersonalPassword}).ToArray():null,
        tasks=owner?Tasks(file).Select((t,i)=>new {slot=i,assignee=Get(t,"assignee"),title=Get(Value(t,"issue") as Map,"title"),due=Get(t,"due"),pending=Pending(t)}).Where(t=>t.pending).ToArray():null,
        pending=owner&&proposal!=null&&proposal.Until>DateTime.UtcNow,cash=Rows(file,"cashJournal").Count(x=>Get(x,"status")=="Pending"),
        signedPolicy=Value(file,"operatingRules")!=null,finance=Value(file,"invoicePolicy")!=null,
        watch=owner?new {paused=state.FinancialPaused,revision=state.MonitorRevision,at=state.MonitorAt,count=state.MonitorCount,
          buckets=state.MonitorBuckets,ms=state.MonitorElapsed,preview=state.LabPreview,history=state.WatchHistory}:null,
        updates=owner?UpdateSummary():null};
    }
    if(op=="admin-recovery")return AccountCode(actor,target,input);
    if(op=="admin-cancel-recovery"&&Shape(input,"name")&&(actor==target||canManage)){
      ForgetRecovery(target);Save(actor.Name+" / Revoked recovery / "+name);return new {ok=true};
    }
    if(op=="admin-sessions"&&Shape(input,"name")&&(actor==target||canManage)){
      EndSessions(name,actor==target?token:null);Save(actor.Name+" / Revoked sessions / "+name);return new {ok=true};
    }
    if(op=="admin-unlock"&&Shape(input,"name","current")&&canManage&&ConfirmPass(actor,Get(input,"current"))){
      target.Retry=0;target.Failures=0;Save(actor.Name+" / Unlocked sign-in / "+name);return new {ok=true};
    }
    if(op=="admin-person"&&Shape(input,"name","display","revision")&&(canManage||actor==target)&&
       Get(input,"revision")==state.AdminRevision.ToString()&&ShortText(Get(input,"display"),80)){
      target.Display=Get(input,"display").Trim();state.AdminRevision++;Save(actor.Name+" / Display name / "+name);return new {ok=true};
    }
    if(op=="admin-alerts"&&Shape(input,"level")&&new[]{"All","Important","Essential"}.Contains(Get(input,"level"))){
      actor.Alerts=Get(input,"level");Save(null);return new {ok=true};
    }
    if(op=="admin-dismiss"&&Shape(input,"key","stamp")&&Regex.IsMatch(Get(input,"key"),@"\A(?:task|evidence|financial|import|approval|integration|queue|backup|update|security)\z")&&Regex.IsMatch(Get(input,"stamp"),@"\A[0-9a-f]{8}\z")){
      actor.Dismissed[Get(input,"key")]=Get(input,"stamp");Save(null);return new {ok=true};
    }
    if(op=="admin-restore-alerts"&&Shape(input)){actor.Dismissed.Clear();Save(null);return new {ok=true};}
    if(!owner)return Denied();
    if(op=="admin-watch"){
      string mode=Get(input,"mode");
      if(!Shape(input,"mode","revision","current","reason")||Get(input,"revision")!=state.AdminRevision.ToString()||
         !new[]{"Pause","Resume","Enable sample scoring","Rollback to rules"}.Contains(mode)||
         Get(input,"reason").Trim().Length<8||Get(input,"reason").Length>200||!ConfirmPass(actor,Get(input,"current")))return Denied();
      if(mode=="Pause"||mode=="Resume"){state.FinancialPaused=mode=="Pause";state.MonitorRevision=-1;}
      else state.LabPreview=mode=="Enable sample scoring";
      state.AdminRevision++;
      state.WatchHistory.Insert(0,new Map{{"at",DateTime.UtcNow.ToString("o")},{"by",actor.Name},{"mode",mode},{"reason",Get(input,"reason")},{"version",state.LabPreview?"synthetic-logistic-v1 (example only)":"rules-v1"}});
      state.WatchHistory=state.WatchHistory.Take(40).ToList();
      Save(actor.Name+" / Payment Watch / "+mode);return new {ok=true};
    }
    if(op=="admin-profile")return ProfileChange(input,actor);
    if(op=="admin-health"&&Shape(input))return Diagnostics(true);
    if(op=="admin-reassign"||op=="admin-depart")return Transfer(input,actor,op=="admin-depart");
    if(op=="admin-clean"&&Shape(input,"confirm")&&Get(input,"confirm")=="expired"){
      MaintainSourceEvidence();Save(actor.Name+" / Expired evidence maintenance");return new {ok=true};
    }
    if(op=="admin-update")return CheckLocal(input,actor);
    if(op=="admin-signing")return SigningAuthority(input,actor);
    return Denied();
  }
}
