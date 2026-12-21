using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Globalization;
using System.Threading;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Map=System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class Company {
  HybridProvider.Profile Selected(){return HybridProvider.Select(state.Profile,state.Model);}
  object ConfigureProvider(Map input,Account actor){
    if(!Shape(input,"profile","model","policy","day","month","tokens","enabled","sample")||
        Get(input,"policy")!=state.PolicyVersion.ToString())return Denied();
    int day,month,tokens;
    var profile=HybridProvider.Select(Get(input,"profile"),Get(input,"model"));
    if(!HybridProvider.Fixture(profile)||!Int32.TryParse(Get(input,"day"),out day)||day<1||day>50||
       !Int32.TryParse(Get(input,"month"),out month)||month<day||month>500||
       !Int32.TryParse(Get(input,"tokens"),out tokens)||tokens<560||tokens>50000||
       !new[]{"yes","no"}.Contains(Get(input,"enabled"))||!new[]{"yes","no"}.Contains(Get(input,"sample")))return Denied();
    state.Rehearsal=Get(input,"enabled")=="yes";state.Profile=profile.Id;state.Model=profile.Model;
    state.Usage.MaxDay=day;state.Usage.MaxMonth=month;state.Usage.MaxTokens=tokens;
    state.SampleConsent=state.Rehearsal&&!state.Stopped&&state.Privacy=="Controlled Hybrid"&&Get(input,"sample")=="yes";
    state.PolicyVersion++;Invalidate();
    var row=LogEvent(actor.Name,"Provider configuration",state.Rehearsal?"Offline adapter selected":"Revoked","Live processing disabled");
    row["provider"]=profile.Id;row["model"]=profile.Model;row["sampleOnly"]=state.SampleConsent;
    TrimHistory();Save(actor.Name+" / Provider policy "+state.PolicyVersion);
    return new {ok=true};
  }
  readonly Dictionary<string,CancellationTokenSource> flights=new Dictionary<string,CancellationTokenSource>();
  object SubmitRestricted(Ticket ticket,HybridProvider.Envelope env,Account user,string token){
    if(!HybridProvider.Fixture(env.Provider)||flights.ContainsKey(token)||flights.Count>=1)return Block(user.Name,"A check is active or the destination is unavailable.");
    if(!state.Usage.Reserve(env.Provider,DateTime.UtcNow))return Block(user.Name,"Rehearsal allowance exhausted. Continue locally.");
    var watch=System.Diagnostics.Stopwatch.StartNew();
    var pending=LogEvent(user.Name,"Invoice review","Reserved","Rehearsal only. A failed or interrupted attempt retains its allowance.");
    pending["reservation"]=state.Usage.Pending;pending["case"]=ticket.Id;pending["digest"]=ticket.Hash;pending["provider"]=env.Provider.Id;pending["model"]=env.Provider.Model;
    pending["bytes"]=Encoding.UTF8.GetByteCount(env.Body);pending["reservedTokens"]=512+env.Provider.Limit;
    TrimHistory();Save(null);
    string answer=null,error=null,check=null;
    using(var cancel=CancellationTokenSource.CreateLinkedTokenSource(stopper.Token)){
      flights.Add(token,cancel);
      Monitor.Exit(gate);
      try{
        answer=HybridProvider.Exchange(HybridProvider.Adapter(env.Provider),env,cancel.Token,env.Provider.Timeout);
        check=env.Validate(answer);
      }catch(OperationCanceledException){error="Cancelled";}
       catch(HybridProvider.Failure failure){error=failure.Label;}
       catch{error="Malformed response or unavailable provider";}
      finally{Monitor.Enter(gate);flights.Remove(token);}
      Load();
      if(!Intact())return Fail("Protected history integrity check failed.");
      if(cancel.IsCancellationRequested||ticket.Policy!=state.PolicyVersion||ticket.Revision!=state.Revision||
         state.Stopped||!state.Rehearsal||ticket.Until<=DateTime.UtcNow||AiOwner(token)!=user.Name||
         Selected()!=env.Provider||Bind(ticket,Build(ticket))!=ticket.Hash)error="Evidence or permission changed";
    }
    var finding=Investigate(ticket.Record);
    if(error==null&&(finding==null||!finding.Candidate))error="Unsupported conclusion";
    // Estimates are disclosed as simulation units and never reconciled as provider billing.
    int estimatedInput=(Encoding.UTF8.GetByteCount(env.Body)+3)/4;
    int estimatedOutput=(Encoding.UTF8.GetByteCount(answer??"")+3)/4;
    if(error==null&&!state.Usage.Reconcile(Get(pending,"reservation"),estimatedInput,estimatedOutput,0m))error="Usage receipt invalid";
    state.Usage.Pending=null;
    var row=LogEvent(user.Name,"Invoice review",error??"Simulation",error??"Local rehearsal. Review suggestions are not financial instructions.");
    row["case"]=ticket.Id;row["digest"]=ticket.Hash;row["reservation"]=pending["reservation"];row["duration"]=watch.ElapsedMilliseconds;
    row["provider"]=env.Provider.Id;row["model"]=env.Provider.Model;row["route"]="Offline simulation";
    row["bytes"]=Encoding.UTF8.GetByteCount(env.Body);
    if(error!=null){
      if(error=="Rate limited")state.Usage.RetryAt=DateTime.UtcNow.AddMinutes(1).ToString("o");
      row["validation"]="Rejected. No action applied.";TrimHistory();Save(null);return Fail(error+". Continue with the local evidence.");
    }
    reviews[ticket.Id]=ticket;
    row["estimatedInput"]=estimatedInput;row["estimatedOutput"]=estimatedOutput;row["usageBasis"]="Offline estimate, UTF-8 bytes divided by four";
    row["response"]=answer;row["evidence"]=finding.Evidence;
    row["validation"]="Canonical schema, local alias, current revision, billed and ordered units verified";
    row["fact"]="Billed units exceed the matching order";
    row["recommendation"]=check=="check-receipt"?"Review customer delivery proof. A supplier receipt alone cannot establish delivery.":"Compare the signed order and latest authorised revision before requesting a correction.";
    TrimHistory();Save(null);
    return new {item=row,check,units=finding.Billed-finding.Ordered,estimate=finding.Estimate};
  }

  internal sealed class Extraction {
    internal string Id,Run,Owner,Text,Basis;
  }
  string AiBasis(){
    return HybridProvider.Hash(json.Serialize(new object[]{state.Vault,state.Revision,state.PolicyVersion,state.QueueGeneration,state.LocalAiEnabled,state.RecoveryHold,
      intakeState,state.Paused,state.FolderPaused,state.Accounts.Select(a=>new {a.Name,a.Role,a.Disabled,a.Salt})}));
  }
  internal string LocalBasis(string token){
    lock(gate){return AiOwner(token)!=null&&state.LocalAiEnabled&&!state.RecoveryHold&&!intakeState.StartsWith("paused")&&Intact()?AiBasis():null;}
  }
  bool AutoAllowed(){
    return state.QueueEnabled&&state.LocalAiEnabled&&state.Watch&&!state.Paused&&!state.FolderPaused&&!intakeState.StartsWith("paused")&&
      !state.RecoveryHold&&state.Accounts.Any(a=>a.Role=="Owner"&&!a.Disabled)&&Intact();
  }
  static bool PlainJob(Map j){return Get(j,"status")=="Ready for review"&&Get(j,"name").EndsWith(".txt",StringComparison.OrdinalIgnoreCase)&&j.ContainsKey("text");}
  static bool UnsafeExcerpt(string s){
    return Regex.IsMatch(s,@"(?i)\b(ignore|override|disregard|bypass|send data|api.key|execute|credentials|system prompt|password|reveal|grant access|transfer funds)\b|[\u200b-\u200f\u202a-\u202e\u2066-\u2069]");
  }
  static void ClearSuggestion(Map j){
    foreach(var k in new[]{"aiResult","aiAt","aiRun","aiBasis"})j.Remove(k);
  }
  object QueueCommand(Map input,Account owner){
    var op=Get(input,"op");
    if(op=="hybrid-queue"){
      if(!Shape(input,"generation","enabled")||Get(input,"generation")!=state.QueueGeneration.ToString()||
          !new[]{"yes","no"}.Contains(Get(input,"enabled")))return Denied();
      bool enabled=Get(input,"enabled")=="yes";
      if(enabled&&(!state.LocalAiEnabled||!state.Watch))return Fail("Enable local AI and the protected Incoming folder first.");
      state.QueueEnabled=enabled;state.QueueGeneration++;
      foreach(var j in state.Jobs.Where(PlainJob)){
        if(!enabled){ClearSuggestion(j);j["aiState"]="Cancelled";}
        else if(Get(j,"aiState")=="")j["aiState"]="Queued";
      }
      LogEvent(owner.Name,"Folder extraction",enabled?"Enabled":"Revoked","Protected text files only. No record changes.");
    }else{
      if(!Shape(input,"id"))return Denied();
      var j=state.Jobs.FirstOrDefault(x=>Get(x,"id")==Get(input,"id")&&PlainJob(x));
      if(j==null)return Denied();
      if(op=="hybrid-retry"){
        if(!AutoAllowed()||!new[]{"Interrupted","Cancelled","Failed","Stale","Expired"}.Contains(Get(j,"aiState"))||Attempts(j)>=3)
          return Fail("Check the queue, current source and retry allowance.");
        ClearSuggestion(j);j["aiState"]="Queued";
      }else if(op=="hybrid-discard"){
        ClearSuggestion(j);j["aiState"]="Cancelled";
      }else return Denied();
      var ev=LogEvent(owner.Name,"Folder extraction",Get(j,"aiState"),"Owner queue control");ev["case"]=Get(j,"id");
    }
    TrimHistory();Save(null);return new {ok=true};
  }
  static int Attempts(Map job){int n;return Int32.TryParse(Get(job,"aiAttempts"),out n)?n:0;}
  internal Extraction Claim(){
    lock(gate){
      if(!File.Exists(path))return null;
      Load();
      if(!state.QueueEnabled||!Intact())return null;
      bool dirty=false;
      foreach(var row in state.Jobs.Where(PlainJob)){
        if(Get(row,"aiState")=="Running"){
          ClearSuggestion(row);row["aiState"]="Interrupted";dirty=true;
          LogEvent("service","Folder extraction","Interrupted","Restart detected. Manual retry required.")["case"]=Get(row,"id");
        }
        if(row.ContainsKey("aiResult")&&Get(row,"aiBasis")!=AiBasis()){ClearSuggestion(row);row["aiState"]="Stale";dirty=true;}
      }
      if(dirty){TrimHistory();Save(null);}
      if(!AutoAllowed())return null;
      string day=DateTime.UtcNow.ToString("yyyy-MM-dd");
      if(state.QueueDay!=day){state.QueueCount=0;state.QueueDay=day;}
      if(state.QueueCount>=12)return null;
      var job=state.Jobs.Where(j=>PlainJob(j)&&new[]{"","Queued"}.Contains(Get(j,"aiState"))&&Attempts(j)<3)
        .OrderByDescending(j=>Get(j,"priority")=="High").ThenBy(j=>Get(j,"at")).FirstOrDefault();
      if(job==null)return null;
      string text=Get(job,"text"),id=Get(job,"id");
      if(Encoding.UTF8.GetByteCount(text)>4200||UnsafeExcerpt(text)||Regex.IsMatch(text,@"(?i)(?:order|invoice|sku)[ _-]*(?:number|id|#)?\s*[,;\t].*[,;\t]")){
        job["aiState"]="Manual or structured review";
        LogEvent("service","Folder extraction",Get(job,"aiState"),"Oversized, structured or unsafe source. No inference.")["case"]=id;
        TrimHistory();Save(null);return null;
      }
      var item=new Extraction{Id=id,Owner=state.Accounts.First(a=>a.Role=="Owner").Name,Run=Guid.NewGuid().ToString("N"),Text=text,Basis=AiBasis()};
      job["aiRun"]=item.Run;job["aiState"]="Running";job["aiAttempts"]=Attempts(job)+1;state.QueueCount++;
      Save(null);return item;
    }
  }
  Map Current(Extraction item){
    return state.Jobs.FirstOrDefault(j=>PlainJob(j)&&Get(j,"id")==item.Id&&Get(j,"aiRun")==item.Run&&Get(j,"text")==item.Text);
  }
  internal bool Allowed(Extraction item){
    lock(gate){Load();return AutoAllowed()&&item.Basis==AiBasis()&&Current(item)!=null;}
  }
  string Extracted(string source,string raw){
    var data=json.DeserializeObject(raw) as Map;
    var rows=Value(data,"fields") as object[];
    var kind=Get(data,"kind");
    // A single explicit identifier label can supply a missing type. No inference of business values.
    if(kind=="unknown"){
      var matches=new[]{"order","invoice","receipt","quote","payment"}.Where(k=>Regex.IsMatch(source,@"(?i)\b"+k+@"\s+(?:id|number|no\.)\s*[:#]?\s*[a-z0-9-]+\b")&&
        Rows(data,"fields").Any(r=>Get(r,"key")==k+"Id"&&Regex.IsMatch(source,@"(?i)\b"+k+@"\s+(?:id|number|no\.)\s*[:#]?\s*"+Regex.Escape(Get(r,"value"))+@"\b"))).ToArray();
      if(matches.Length==1)kind=matches[0];
    }
    if(data==null||data.Keys.Except(new[]{"kind","fields","revision"}).Any()||
      !new[]{"order","invoice","quote","receipt","payment","spec","listing","packaging"}.Contains(kind)||
      rows==null||rows.Length>8||rows.Length!=Rows(data,"fields").Count())return null;
    var values=new Dictionary<string,string>();
    foreach(var row in Rows(data,"fields")){
      var key=Get(row,"key");var value=Get(row,"value").Trim();
      if(row.Count!=2||!(Value(row,"value") is string)||!Regex.IsMatch(key,@"\A(?:orderId|invoiceId|quoteId|receiptId|paymentId|customer|supplier|sku|title|quantity|subtotal|tax|total|amount|unitPrice|fees|date|due|currency|accepted|rejected)\z")||
         value.Length<1||value.Length>100||values.ContainsKey(key)||!source.Contains(value)||UnsafeExcerpt(value))continue;
      if(Regex.IsMatch(value,@"^\d+$")&&!Regex.IsMatch(source,@"(?<![\d.,])"+Regex.Escape(value)+@"(?![\d.,]\d|\d)"))continue;
      values.Add(key,value);
    }
    return values.Count==0?null:json.Serialize(new {kind,proposed=values});
  }
  internal void FinishQueued(Extraction item,string status,string raw,int duration,int tokens,int input){
    lock(gate){
      Load();if(!Intact())return;
      var j=Current(item);
      string final="Cancelled";
      if(j!=null){
        if(AutoAllowed()&&AiBasis()==item.Basis){
          final=status=="Cancelled"?"Cancelled":"Failed";
          if(status=="Completed"){
            string checkedValue=null;
            try{checkedValue=Extracted(item.Text,raw);}catch{}
            if(checkedValue!=null){
              final="Proposed";j["aiResult"]=checkedValue;j["aiBasis"]=item.Basis;j["aiAt"]=DateTime.UtcNow.ToString("o");
            }else final="Review manually";
          }
        }
        j["aiState"]=final;j.Remove("aiRun");
      }
      var ev=LogEvent(item.Owner,"Folder extraction",final,"On-device suggestion only. Original text stays in the protected queue.");
      ev["case"]=item.Id;ev["duration"]=duration;ev["tokens"]=tokens;ev["inputTokens"]=input;ev["model"]="Qwen3.5-4B";
      ev["routing"]="Unattended local";TrimHistory();Save(null);
    }
  }

  static readonly string[] DecisionNames=("find trace verify commitments investigate compare invoice quotation purchase convert decisions adjustment statement promiseLetter correspondence policies evidence position payments risk missing knowledge resolution ledger followUp revisions timeline assignment navigate simulate privacy OCR Tool Assistant Extraction LineReview Briefing Document Delivery").Split(' ');
  object Decision(Map input,Account owner){
    string op=Get(input,"op");
    if(op=="hybrid-feedback"){
      if(!Shape(input,"id","outcome")||!new[]{"Useful","Incorrect"}.Contains(Get(input,"outcome")))return Denied();
      var prior=state.Interactions.FirstOrDefault(e=>Get(e,"id")==Get(input,"id")&&Get(e,"status")=="Suggested"&&Get(e,"route")=="Local Qwen"&&
         Get(e,"revision")==state.Revision.ToString()&&Get(e,"policy")==state.PolicyVersion.ToString()&&!e.ContainsKey("feedback"));
      if(prior==null)return Denied();
      prior["feedback"]=Get(input,"outcome");TrimHistory();Save(null);return new {ok=true};
    }
    string task=Get(input,"task"),route=Get(input,"route"),status=Get(input,"status");
    if(op=="hybrid-calibration"&&Shape(input,"task")&&DecisionNames.Contains(task)){
      var outcomes=state.Interactions.Where(e=>Get(e,"task")==task&&e.ContainsKey("feedback")&&Get(e,"policy")==state.PolicyVersion.ToString()&&Get(e,"route")=="Local Qwen")
       .Take(30).Select(e=>Get(e,"feedback")).ToArray();
      return new {outcomes};
    }
    int duration;
    if(op!="hybrid-event"||!Shape(input,"task","route","duration","status")||!DecisionNames.Contains(task)||
       !new[]{"Business rules","Local Qwen","More information","Human review","Local evidence","External reasoning candidate","Local OCR"}.Contains(route)||
       !new[]{"Completed","Rejected","Suggested","Stopped","Needs review","Started","Cache hit"}.Contains(status)||
       !Int32.TryParse(Get(input,"duration"),out duration)||duration<0||duration>900000)return Denied();
    var log=LogEvent(owner.Name,task,status,"Local interface report. No permissions or records changed.");
    log["route"]=route;log["duration"]=duration;log["source"]="Protected workspace v"+state.Revision;
    TrimHistory();Save(null);return new {id=log["id"]};
  }
  void RecoverReservation(){
    if(state.Usage.Pending==null||flights.Count!=0||!Intact())return;
    var hold=state.Interactions.FirstOrDefault(r=>Get(r,"reservation")==state.Usage.Pending&&Get(r,"status")=="Reserved");
    if(hold!=null){
      var entry=LogEvent("service","Invoice review","Interrupted","Receipt unavailable after restart. Allowance retained. Inspect evidence before a fresh approval.");
      entry["reservation"]=state.Usage.Pending;entry["case"]=Get(hold,"case");
    }
    state.Usage.Pending=null;TrimHistory();Save(null);
  }
  object Witness(Map input){
    if(!Shape(input))return Denied();
    var body=json.Serialize(new {version=1,company=HybridProvider.Hash(state.Vault),revision=state.Revision,policy=state.PolicyVersion,
      history=Digest(),activity=HybridProvider.Hash(json.Serialize(state.AiEvents)),audit=HybridProvider.Hash(json.Serialize(state.Audit)),attempts=state.Usage.Attempts});
    return new {commitment=HybridProvider.Hash(body),body};
  }
}
