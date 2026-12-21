using System;
using System.Collections.Generic;
using System.Linq;
using System.IO;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Threading;
using Map=System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class Company {
  sealed class Ticket {
    internal string Id,Record,Session,Hash,Alias;
    internal int Revision,Policy;
    internal DateTime Until;
    internal bool Approved,Screening,Minimal;
  }
  sealed class Finding {
    internal int Ordered,Billed,Rate;
    internal string Currency,Evidence;
    internal bool Candidate {get{return Billed>Ordered;}}
    internal string Estimate {
      get{return Rate>0?Currency+" "+((Billed-Ordered)*((decimal)Rate/100)).ToString("0.00",CultureInfo.InvariantCulture)+" before tax at the quoted unit rate":"No comparable unit rate";}
    }
  }
  readonly Dictionary<string,Ticket> reviews=new Dictionary<string,Ticket>();
  internal string ScreenInput(string token,string id){
    lock(gate){
      Ticket t;
      if(AiOwner(token)==null||!state.LocalAiEnabled||!tickets.TryGetValue(id,out t)||t.Session!=token||t.Approved||t.Screening||t.Minimal||
        state.Stopped||!state.Rehearsal||state.Privacy=="Maximum Privacy"||t.Until<=DateTime.UtcNow||t.Policy!=state.PolicyVersion||
        t.Revision!=state.Revision||!Intact()||t.Hash!=Bind(t,Build(t)))return null;
      var f=Investigate(t.Record);
      if(f==null||!f.Candidate)return null;
      t.Screening=true;
      // Local model sees field categories and context, never arbitrary document instructions.
      return json.Serialize(new {task="billing discrepancy",localFields=new[]{"supplier","invoiceId","orderId","sku","quantity"},
        commercialRate=f.Rate>0,proposedIssue="quantity-conflict"});
    }
  }
  internal string ScreenFinish(string token,string id,string raw){
    lock(gate){
      Ticket t;
      if(!tickets.TryGetValue(id,out t)||!t.Screening||t.Session!=token)return null;
      tickets.Remove(id);
      if(AiOwner(token)==null||!state.LocalAiEnabled||!Intact()||t.Until<=DateTime.UtcNow||t.Policy!=state.PolicyVersion||
        t.Revision!=state.Revision||t.Hash!=Bind(t,Build(t)))return null;
      var result=json.DeserializeObject(raw) as Map;
      if(result==null||result.Count!=1||Get(result,"risk")!="commercial"){
        LogEvent(AiOwner(token),"Privacy screening","Needs review","No usable minimisation recommendation. Request discarded.");
        TrimHistory();Save(null);return json.Serialize(new {manual=true});
      }
      t.Minimal=true;t.Screening=false;
      var e=Build(t);t.Hash=Bind(t,e);
      var log=LogEvent(AiOwner(token),"Privacy screening","Prepared","Commercial details detected. Native generic template. Owner decision still required.");
      log["case"]=id;log["body"]=e.Body;log["digest"]=t.Hash;log["provider"]=e.Provider.Id;log["model"]=e.Provider.Model;
      TrimHistory();Save(null);tickets.Add(id,t);
      return json.Serialize(new {digest=t.Hash,body=e.Body,risk="commercial"});
    }
  }
  internal string ContextInput(string token,string id){
    lock(gate){
      Ticket t;
      if(AiOwner(token)==null || !state.LocalAiEnabled || !reviews.TryGetValue(id,out t) || t.Session!=token || t.Until<=DateTime.UtcNow ||
        t.Policy!=state.PolicyVersion || t.Revision!=state.Revision || !Intact())return null;
      var item=state.Interactions.FirstOrDefault(r=>Get(r,"case")==id && Get(r,"status")=="Simulation");
      var f=Investigate(t.Record);
      if(item==null || f==null || !f.Candidate)return null;
      return json.Serialize(new {check=Build(t).Validate(Get(item,"response")),ordered=f.Ordered,billed=f.Billed});
    }
  }
  internal string ContextFinish(string token,string id,string raw){
    lock(gate){
      if(ContextInput(token,id)==null)return null;
      var item=state.Interactions.First(r=>Get(r,"case")==id && Get(r,"status")=="Simulation");
      string check=Build(reviews[id]).Validate(Get(item,"response"));
      var data=json.DeserializeObject(raw) as Map;
      var next=Get(data,"next");
      if(data==null || data.Count!=1 || next!=(check=="confirm-revision"?"compare-order":"inspect-delivery"))next="manual-review";
      string guidance=next=="compare-order"?"Compare the latest signed order with the billed units.":next=="inspect-delivery"?"Inspect the signed delivery receipt.":"Review the conflicting evidence manually.";
      item["localInterpretation"]=guidance;item["localModel"]="Qwen3.5-4B";
      reviews.Remove(id);TrimHistory();Save(null);return json.Serialize(new {guidance});
    }
  }
  readonly Dictionary<string,Ticket> tickets=new Dictionary<string,Ticket>();
  CancellationTokenSource stopper=new CancellationTokenSource();
  sealed class RestoreRequest {
    internal string OwnerSession,Hash,ReviewerSession,Employee;
    internal DateTime Until;
    internal Map[] Entries;
  }
  RestoreRequest restore;
  object RestoreReview(Map input,Account user,string token){
    string op=Get(input,"op");
    if(restore!=null && (restore.Until<=DateTime.UtcNow || !sessions.ContainsKey(restore.OwnerSession)))restore=null;
    if(op=="restore-stage"){
      if(user.Role!="Owner" || state.Data!=null || !Shape(input,"workspace"))return Denied();
      string raw=Get(input,"workspace");
      if(raw.Length>20000000)return Fail("Company record limit reached.");
      Map file;
      try{file=json.DeserializeObject(raw) as Map;}catch{return Denied();}
      var entries=Rows(file,"cashJournal").ToArray();
      if(Get(file,"schema")!="6" || !entries.Any() || entries.Length>500 || !(file["cashJournal"] is object[]) ||
         ((object[])file["cashJournal"]).Length!=entries.Length || entries.Select(e=>Get(e,"id")).Distinct().Count()!=entries.Length ||
         entries.Any(e=>Get(e,"id")=="" || !new[]{"Approved","Rejected","Pending"}.Contains(Get(e,"status")) ||
           !new[]{"Receipt","Refund","Reversal"}.Contains(Get(e,"type")) || !Rows(e,"lines").Any() || Get(e,"reference")=="" || Get(e,"amount")==""))
        return Fail("Check historical movements. Independent migration supports up to 500 complete entries.");
      var hash=HybridProvider.Hash(raw);
      if(restore==null || restore.Hash!=hash || restore.OwnerSession!=token){
        restore=new RestoreRequest{OwnerSession=token,Hash=hash,Until=DateTime.UtcNow.AddMinutes(10),Entries=entries};
        Save(user.Name+" / Requested independent cash history migration");
      }
      return new {digest=hash};
    }
    if(user.Role!="Manager" && user.Role!="Accounting")return Denied();
    if(op=="restore-list"){
      if(restore==null || !user.PersonalPassword)return new {items=new object[0]};
      return new {digest=restore.Hash,items=restore.Entries.Select(e=>new {
        type=Get(e,"type"),reference=Get(e,"reference"),status=Get(e,"status"),currency=Get(e,"currency"),amount=Get(e,"amount"),
        lines=Rows(e,"lines").Select(l=>new {number=Get(l,"number"),amount=Get(l,"amount")}).ToArray()
      }).ToArray()};
    }
    if(restore==null || !Shape(input,"digest") || !user.PersonalPassword || Get(input,"digest")!=restore.Hash)return Denied();
    restore.ReviewerSession=token;restore.Employee=user.Name;
    Save(user.Name+" / Accepted historical cash migration "+restore.Hash);return new {ok=true};
  }
  bool SignedRestore(string raw,string token){
    return state.Data==null && restore!=null && restore.OwnerSession==token && restore.Hash==HybridProvider.Hash(raw) &&
      restore.Until>DateTime.UtcNow && restore.ReviewerSession!=null && sessions.ContainsKey(restore.ReviewerSession) &&
      state.Accounts.Any(a=>a.Name==restore.Employee && !a.Disabled && (a.Role=="Manager" || a.Role=="Accounting"));
  }
  sealed class Signature {
    internal string Employee,Token,Hash;
    internal int Revision;
    internal DateTime Until;
  }
  readonly Dictionary<string,Signature> signatures=new Dictionary<string,Signature>();
  object CashReview(Map input,Account user,string token){
    if(user.Role!="Accounting" && user.Role!="Manager")return Denied();
    var file=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
    var pending=Rows(file,"cashJournal").Where(m=>Get(m,"status")=="Pending").ToArray();
    if(Get(input,"op")=="cash-list")return new {revision=state.Revision,personal=user.PersonalPassword,items=pending.Select(m=>new {
      id=Get(m,"id"),reference=Get(m,"reference"),currency=Get(m,"currency"),amount=Get(m,"amount"),type=Get(m,"type"),author=Get(m,"author"),
      lines=Rows(m,"lines").Select(line=>new {invoice=Get(line,"number"),amount=Get(line,"amount")}).ToArray()
    }).ToArray()};
    if(!user.PersonalPassword || !Shape(input,"id","revision") || Get(input,"revision")!=state.Revision.ToString())return Denied();
    var row=pending.FirstOrDefault(m=>Get(m,"id")==Get(input,"id"));
    if(row==null || Get(row,"author").Trim().ToLowerInvariant()==user.Name)return Denied();
    signatures[Get(row,"id")]=new Signature{Employee=user.Name,Token=token,Hash=HybridProvider.Hash(json.Serialize(row)),Revision=state.Revision,Until=DateTime.UtcNow.AddMinutes(10)};
    Save(user.Name+" / Independently reviewed pending movement at revision "+state.Revision);
    return new {ok=true};
  }
  static string PaymentReference(string value){
    return value.Normalize(NormalizationForm.FormKC).Trim();
  }
  static bool MoneyCents(string text,out long cents,string currency=null){
    cents=0;
    if(currency!=null){
      text=text.Trim();
      var match=Regex.Match(text,@"\A(?:(USD|INR|GBP|EUR|Rs\.?|[$â‚¬Â£â‚¹])\s*)?([0-9]+(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?)\s*(USD|INR|GBP|EUR)?\z",RegexOptions.IgnoreCase);
      if(!match.Success)return false;
      string prefix=match.Groups[1].Value.ToUpperInvariant(),suffix=match.Groups[3].Value.ToUpperInvariant();
      var symbols=new Dictionary<string,string>{{"$","USD"},{"Â£","GBP"},{"â‚¬","EUR"},{"â‚¹","INR"},{"RS","INR"},{"RS.","INR"}};
      if(symbols.ContainsKey(prefix))prefix=symbols[prefix];
      if(prefix!=""&&prefix!=currency||suffix!=""&&suffix!=currency)return false;
      string number=match.Groups[2].Value;
      if(number.Contains(",")&&!Regex.IsMatch(number,@"\A\d{1,3}(,\d{2,3})*,\d{3}(\.\d{1,2})?\z"))return false;
      text=number.Replace(",","");
    }
    decimal value;
    if(!System.Text.RegularExpressions.Regex.IsMatch(text,@"\A[0-9]{1,13}(\.[0-9]{1,2})?\z") ||
       !Decimal.TryParse(text,System.Globalization.NumberStyles.AllowDecimalPoint,System.Globalization.CultureInfo.InvariantCulture,out value) ||
       value<=0 || value>1000000000000m)return false;
    cents=(long)(100*value);
    return true;
  }
  static bool NewCashEvidence(Map entry,Map workspace,Map[] entries,bool requireVersion,bool historical=false){
    string method=Get(entry,"type"),currency=Get(entry,"currency");
    if(!new[]{"Receipt","Refund","Reversal"}.Contains(method)||!new[]{"USD","EUR","GBP","INR"}.Contains(currency)||
       Get(entry,"reference").Trim().Length==0||Get(entry,"reference").Length>180||Get(entry,"author").Trim().Length==0)return false;
    long expected;
    if(!MoneyCents(Get(entry,"amount"),out expected)||!Whole(entry,"total",expected,expected))return false;
    var lines=Rows(entry,"lines").ToArray();
    var raw=Value(entry,"lines") as object[];
    if(raw==null||lines.Length!=raw.Length||lines.Length==0||lines.Length>100)return false;
    long sum=0;
    var ids=new HashSet<string>();
    int sign=method=="Receipt"?1:-1;
    foreach(var line in lines){
      long cents;
      if(Get(line,"id")==""||!ids.Add(Get(line,"id"))||!MoneyCents(Get(line,"amount"),out cents,currency)||
         !Whole(line,"cents",sign*cents,sign*cents))return false;
      // Older signed migration entries can lack rated document references. New, versioned
      // allocations must match the exact current approved invoice and currency.
      if(requireVersion||line.ContainsKey("revision")){
        var documents=Rows(workspace,"documents").Where(d=>Get(d,"id")==Get(line,"id"));
        var matches=historical?documents.Where(d=>Get(d,"revision")==Get(line,"revision")&&Get(d,"status")=="Approved").Take(2).ToArray():documents.Reverse().Take(1).ToArray();
        var doc=matches.Length==1?matches[0]:null;
        if(!Whole(line,"revision",1,Int32.MaxValue)||doc==null||Get(doc,"revision")!=Get(line,"revision")||
           Get(doc,"status")!="Approved"||Get(doc,"kind")!="Sales invoice"||Get(doc,"number")!=Get(line,"number")||
           Get(doc,"currency")!=currency||Get(doc,"seller")!=Get(entry,"issuer")||Get(doc,"customer")!=Get(entry,"party"))return false;
      }
      sum+=cents;
    }
    if(sum!=expected)return false;
    string reference=PaymentReference(Get(entry,"reference"));
    if(entries.Any(r=>r!=entry&&Get(r,"status")!="Rejected"&&String.Equals(PaymentReference(Get(r,"reference")),reference,StringComparison.OrdinalIgnoreCase)))return false;
    if(Rows(workspace,"records").Where(r=>Get(r,"type")=="payment").Select(r=>Get(Fields(r),"paymentId"))
      .Concat(Rows(workspace,"collections").Select(r=>Get(r,"note"))).Concat(Rows(workspace,"advances").Select(r=>Get(r,"reference")))
      .Any(r=>String.Equals(PaymentReference(r),reference,StringComparison.OrdinalIgnoreCase)))return false;
    if(method!="Reversal")return true;
    string original=Get(entry,"original");
    var receipt=entries.FirstOrDefault(r=>Get(r,"id")==original&&Get(r,"status")=="Approved"&&Get(r,"type")=="Receipt");
    if(receipt==null||Get(receipt,"currency")!=currency||Get(receipt,"party")!=Get(entry,"party")||Get(receipt,"issuer")!=Get(entry,"issuer")||
       entries.Any(r=>r!=entry&&Get(r,"status")!="Rejected"&&Get(r,"original")==original))return false;
    var originalLines=Rows(receipt,"lines").ToArray();
    return originalLines.Length==lines.Length && originalLines.All(a=>lines.Any(b=>Get(a,"id")==Get(b,"id")&&
      Get(a,"revision")==Get(b,"revision")&&MoneyCents(Get(a,"amount"),out sum,currency)&&Whole(b,"cents",-sum,-sum)));
  }
  bool ValidCashChange(Map next){
    var previous=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
    var old=Rows(previous,"cashJournal").ToArray();
    var fresh=Rows(next,"cashJournal").ToArray();
    if(next.ContainsKey("cashJournal") && (!(next["cashJournal"] is object[]) || ((object[])next["cashJournal"]).Length!=fresh.Length))return false;
    if(fresh.Length<old.Length || fresh.Any(m=>Get(m,"id")=="") || fresh.Select(m=>Get(m,"id")).Distinct().Count()!=fresh.Length)return false;
    if(fresh.Skip(old.Length).Any(m=>Get(m,"status")!="Pending"||!NewCashEvidence(m,next,fresh,true)))return false;
    int changes=0;
    for(int i=0;i<old.Length;i++){
      var a=old[i];var b=fresh[i];
      if(json.Serialize(a)==json.Serialize(b))continue;
      if(++changes>1 || old.Length!=fresh.Length || Get(a,"status")!="Pending" || Get(a,"id")!=Get(b,"id") ||
         Get(b,"prepared")!=Get(a,"at") || Get(b,"reason").Trim()=="" || Get(b,"reviewer").Trim()=="")return false;
      var check=new Map(b);
      foreach(var field in new[]{"prepared","reviewer","reason"})check.Remove(field);
      check["status"]="Pending";check["at"]=a["at"];
      if(json.Serialize(check)!=json.Serialize(a))return false;
      if(Get(b,"status")=="Rejected")continue;
      if(!NewCashEvidence(b,next,fresh,false))return false;
      Signature sig;Session reviewer;
      if(Get(b,"status")!="Approved" || !signatures.TryGetValue(Get(a,"id"),out sig) || sig.Revision!=state.Revision ||
        sig.Until<=DateTime.UtcNow || !sessions.TryGetValue(sig.Token,out reviewer) || reviewer.Name!=sig.Employee || Get(b,"reviewer")!=sig.Employee ||
        sig.Hash!=HybridProvider.Hash(json.Serialize(a)) || !state.Accounts.Any(x=>!x.Disabled && x.Name==sig.Employee && (x.Role=="Manager" || x.Role=="Accounting")))return false;
      var baseline=new Map(previous);var proposed=new Map(next);
      baseline.Remove("cashJournal");proposed.Remove("cashJournal");
      if(json.Serialize(baseline)!=json.Serialize(proposed))return false;
    }
    return true;
  }
  void Invalidate(){activation=null;vaultPlan=null;proposal=null;restore=null;signatures.Clear();tickets.Clear();reviews.Clear();stopper.Cancel();stopper=new CancellationTokenSource();}
  void Revoke(string token){
    CancellationTokenSource flight;if(flights.TryGetValue(token,out flight))flight.Cancel();
    if(activation!=null&&(activation.Owner==token||activation.Reviewer==token))activation=null;
    if(proposal!=null && (proposal.Owner==token || proposal.Reviewer==token))proposal=null;
    if(restore!=null && (token==restore.OwnerSession || token==restore.ReviewerSession))restore=null;
    foreach(string id in signatures.Where(p=>p.Value.Token==token).Select(p=>p.Key).ToArray())signatures.Remove(id);
    foreach(string key in reviews.Where(p=>p.Value.Session==token).Select(p=>p.Key).ToArray())reviews.Remove(key);
    foreach(string key in tickets.Where(p=>p.Value.Session==token).Select(p=>p.Key).ToArray())tickets.Remove(key);
  }
  static bool Shape(Map m,params string[] fields){
    return m.Count==fields.Length+1 && fields.All(f=>m.ContainsKey(f)&&m[f] is string);
  }
  static int Units(Map m){
    string n=Get(m,"quantity");
    return Regex.IsMatch(n,@"\A[1-9][0-9]{0,6}\z")?int.Parse(n):0;
  }
  static Map Fields(Map row){object f;return row!=null && row.TryGetValue("fields",out f)?f as Map:null;}
  static bool Private(Map row){
    return row==null || row.ContainsKey("confidential") || row.ContainsKey("restricted") || row.ContainsKey("classification") ||
      Fields(row)==null || Fields(row).Keys.Any(k=>new[]{"private","classified","confidential","restricted"}.Contains(k.ToLowerInvariant()));
  }
  Finding Investigate(string id) {
    if(id=="@sample")return new Finding{Ordered=8,Billed=12,Rate=350,Currency="USD",Evidence="Built-in synthetic order, quote and invoice"};
    if(state.Data==null || id=="")return null;
    var list=Rows(json.DeserializeObject(state.Data) as Map,"records").ToArray();
    var matches=list.Where(r=>Get(r,"id")==id).ToArray();
    if(matches.Length!=1 || Get(matches[0],"type")!="invoice" || Private(matches[0]))return null;
    var bill=Fields(matches[0]);
    if(Get(bill,"orderId").Trim()=="" || Get(bill,"sku").Trim()=="" || bill.ContainsKey("invoiceItems") && Get(bill,"invoiceItems")!="" || Units(bill)==0 || Get(bill,"supplier").Trim()=="")return null;
    var related=list.Where(r=>Get(Fields(r),"orderId")==Get(bill,"orderId") && Get(Fields(r),"sku")==Get(bill,"sku")).ToList();
    if(related.Any(Private) || related.Count(r=>Get(r,"type")=="invoice")!=1)return null;
    var orders=related.Where(r=>Get(r,"type")=="order").ToList();
    if(orders.Count!=1 || Units(Fields(orders[0]))==0)return null;
    var order=Fields(orders[0]);
    if(Regex.IsMatch(Get(order,"status"),"cancel|void|reject",RegexOptions.IgnoreCase))return null;
    var f=new Finding{Ordered=Units(order),Billed=Units(bill),Evidence="Invoice row "+(Array.IndexOf(list,matches[0])+1)+" and order row "+(Array.IndexOf(list,orders[0])+1)};
    var quotes=related.Where(r=>Get(r,"type")=="quote" && Get(Fields(r),"supplier")==Get(bill,"supplier")).ToArray();
    if(quotes.Length==1){
      var q=Fields(quotes[0]);string price=Get(q,"unitPrice");
      if(Regex.IsMatch(price,@"\A[0-9]{1,7}(\.[0-9]{1,2})?\z") && Regex.IsMatch(Get(bill,"currency"),@"\A[A-Z]{3}\z") && Get(q,"currency")==Get(bill,"currency")){
        f.Currency=Get(bill,"currency");f.Rate=(int)(decimal.Parse(price,CultureInfo.InvariantCulture)*100);
        f.Evidence+=" and quote row "+(Array.IndexOf(list,quotes[0])+1);
      }
    }
    return f;
  }
  static readonly string[] Modes={"Strict Local","Maximum Privacy","Approval Required","Controlled Hybrid"};
  HybridProvider.Envelope Build(Ticket t){
    return new HybridProvider.Envelope(Selected(),t.Alias,t.Minimal||state.Privacy=="Maximum Privacy");
  }
  string Bind(Ticket t,HybridProvider.Envelope e){
    return HybridProvider.Hash(json.Serialize(new object[]{"review-v1",state.Vault,t.Id,t.Record,state.Revision,state.PolicyVersion,state.Privacy,
      t.Until.Ticks,HybridProvider.Hash(state.Data??""),e.Provider.Id,e.Provider.Model,e.Provider.Destination.AbsoluteUri,e.Body}));
  }
  string HistoryHash(State s){
    return HybridProvider.Hash(s.Vault+json.Serialize(s.Interactions)+(s.HistoryVersion==2?"|local:"+json.Serialize(s.AiEvents):""));
  }
  string Digest(){return HistoryHash(state);}
  bool Intact(){return state.HistoryDigest==null?state.Interactions.Count==0:state.HistoryDigest==Digest();}
  void TrimHistory(){
    foreach(var row in state.AiEvents)if(!row.ContainsKey("id"))row["id"]=HybridProvider.Hash(json.Serialize(row));
    var cutoff=DateTime.UtcNow.AddDays(-state.Retention).ToString("o");
    state.Interactions=state.Interactions.Where(r=>String.CompareOrdinal(Get(r,"at"),cutoff)>=0).Take(200).ToList();
    state.AiEvents=state.AiEvents.Where(r=>String.CompareOrdinal(Get(r,"at"),cutoff)>=0).Take(100).ToList();
    state.HistoryVersion=2;state.HistoryDigest=Digest();
  }
  Map LogEvent(string user,string task,string status,string reason){
    var row=new Map{{"id",Guid.NewGuid().ToString("N")},{"at",DateTime.UtcNow.ToString("o")},{"user",user},{"task",task},
      {"status",status},{"reason",reason},{"revision",state.Revision},{"policy",state.PolicyVersion},{"mode",state.Privacy},{"transmitted",false},
      {"costINR",0},{"retries",0}};
    state.Interactions.Insert(0,row);
    return row;
  }
  object Block(string user,string why){
    LogEvent(user,"Invoice review","Blocked",why);TrimHistory();Save(null);return Fail(why);
  }
  object Hybrid(Map input,Account user,string token) {
    var op=Get(input,"op");
    if(user.Role!="Owner")return Denied();
    var now=DateTime.UtcNow;
    if(op=="hybrid-stop"){
      state.SampleConsent=false;state.Stopped=true;state.PolicyVersion++;Invalidate();Save(user.Name+" / Emergency stop");return new {ok=true};
    }
    if(!Intact())return Fail("Protected history integrity check failed.");
    RecoverReservation();
    int before=state.Interactions.Count+state.AiEvents.Count;
    TrimHistory();
    if(before!=state.Interactions.Count+state.AiEvents.Count)Save(null);
    if(op=="hybrid-settings")return new {mode=state.Privacy,stopped=state.Stopped,policy=state.PolicyVersion,retention=state.Retention,revision=state.Revision,usage=state.Usage,live=false,availability=state.Stopped||!state.Rehearsal?"Disabled":state.Usage.Readiness(Selected(),now),
      profile=state.Profile,model=state.Model,enabled=state.Rehearsal,sample=state.SampleConsent,queue=state.QueueEnabled,generation=state.QueueGeneration};
    if(op=="hybrid-event"||op=="hybrid-feedback"||op=="hybrid-calibration")return Decision(input,user);
    if(op=="hybrid-witness")return Witness(input);
    if(op=="hybrid-queue"||op=="hybrid-retry"||op=="hybrid-discard")return QueueCommand(input,user);
    if(op=="hybrid-provider")return ConfigureProvider(input,user);
    if(op=="hybrid-policy"){
      int days;
      if(!Shape(input,"mode","policy","retention")||Get(input,"policy")!=state.PolicyVersion.ToString() || !Modes.Contains(Get(input,"mode")) ||
        !int.TryParse(Get(input,"retention"),out days) || !new[]{1,7,30,90}.Contains(days))return Fail("Refresh the current owner policy.");
      state.SampleConsent=false;state.Retention=days;state.Privacy=Get(input,"mode");state.Stopped=false;
      state.PolicyVersion++;Invalidate();TrimHistory();Save(user.Name+" / Privacy policy "+state.PolicyVersion+" / "+state.Privacy);
      return new {ok=true};
    }
    if(op=="hybrid-history")return new {items=state.Interactions,local=state.AiEvents,integrity=true,usage=state.Usage};
    if(op=="hybrid-delete"){
      if(!Shape(input,"id"))return Denied();
      var id=Get(input,"id");
      if(id=="" || (state.Interactions.RemoveAll(e=>Get(e,"id")==id)+state.AiEvents.RemoveAll(e=>Get(e,"id")==id))!=1)return Denied();
      Invalidate();TrimHistory();Save(user.Name+" / Removed one history entry");return new {ok=true};
    }
    if(op=="hybrid-export"){
      string location=Path.Combine(dir,"history-"+Guid.NewGuid().ToString("N")+".bin");
      byte[] bytes=Encoding.UTF8.GetBytes(json.Serialize(new {version=1,vault=state.Vault,items=state.Interactions,local=state.AiEvents}));
      File.WriteAllBytes(location,ProtectedData.Protect(bytes,Encoding.UTF8.GetBytes(state.Vault),DataProtectionScope.CurrentUser));
      Save(user.Name+" / Protected history snapshot");return new {location};
    }
    if(op=="hybrid-archive"){
      var name=Get(input,"file");
      if(!Regex.IsMatch(name,@"\Ahistory-[0-9a-f]{32}\.bin\z"))return Denied();
      try{
        string pathName=Path.Combine(dir,name);
        if(new FileInfo(pathName).Length>3000000)return Denied();
        var bytes=ProtectedData.Unprotect(File.ReadAllBytes(pathName),Encoding.UTF8.GetBytes(state.Vault),DataProtectionScope.CurrentUser);
        var data=(Map)json.DeserializeObject(Encoding.UTF8.GetString(bytes));
        if(Get(data,"vault")!=state.Vault || Get(data,"version")!="1")return Denied();
        return new {items=data["items"],local=data["local"],archive=true};
      }catch{return Fail("Snapshot cannot be verified for this workspace.");}
    }
    if(op=="hybrid-record"){
      if(!Shape(input,"record","revision") || Get(input,"revision")!=state.Revision.ToString())return Denied();
      var clock=System.Diagnostics.Stopwatch.StartNew();
      var observation=Investigate(Get(input,"record"));
      var audit=LogEvent(user.Name,"Investigation","Deterministic","Source comparison in the protected workspace");
      audit["duration"]=clock.ElapsedMilliseconds;audit["route"]="Local evidence";
      audit["evidence"]=observation==null?"Insufficient unique eligible invoice evidence":observation.Evidence;
      audit["recommendation"]=observation!=null && observation.Candidate?"Review billed quantity against order.":"Check the supporting records.";
      TrimHistory();Save(null);return new {ok=true};
    }
    if(op=="hybrid-cancel"){Revoke(token);LogEvent(user.Name,"Invoice review","Cancelled","Owner discarded the request.");TrimHistory();Save(null);return new {ok=true};}
    if(!state.Rehearsal||!HybridProvider.Fixture(Selected()))return Block(user.Name,"Provider revoked. Stay local.");
    if(state.Stopped || state.Privacy=="Strict Local")return Block(user.Name,"Strict Local or emergency stop is active. No candidate created.");
    foreach(var key in tickets.Where(p=>p.Value.Until<=now).Select(p=>p.Key).ToArray())tickets.Remove(key);
    if(op=="hybrid-prepare"){
      if(!Shape(input,"record","revision") || Get(input,"revision")!=state.Revision.ToString())return Block(user.Name,"Unexpected fields or workspace changed.");
      var id=Get(input,"record");
      var f=Investigate(id);
      if(f==null || !f.Candidate)return Block(user.Name,"No unique eligible quantity conflict. Keep the evidence local.");
      Revoke(token);
      var t=new Ticket{Id=Guid.NewGuid().ToString("N"),Session=token,Record=id,Alias=Guid.NewGuid().ToString("N").Substring(0,12),
        Until=now.AddMinutes(5),Revision=state.Revision,Policy=state.PolicyVersion};
      var e=Build(t);
      t.Hash=Bind(t,e);tickets.Add(t.Id,t);
      t.Approved=id=="@sample"&&state.SampleConsent&&state.Privacy=="Controlled Hybrid";
      var log=LogEvent(user.Name,"Invoice review",t.Approved?"Preapproved synthetic sample":"Prepared","A quantity conflict needs a human explanation. Only a generic review step is eligible.");
      log["provider"]=e.Provider.Id;log["model"]=e.Provider.Model;log["digest"]=t.Hash;log["body"]=e.Body;
      log["case"]=t.Id;log["evidence"]=f.Evidence;TrimHistory();Save(null);
      return new {id=t.Id,preapproved=t.Approved,digest=t.Hash,expires=t.Until.ToString("o"),provider=e.Provider.Id,model=e.Provider.Model,destination=e.Provider.Destination.AbsoluteUri,
        prompt=e.Prompt,payload=e.Payload,body=e.Body,evidence=f.Evidence,units=f.Billed-f.Ordered,estimate=f.Estimate,reason=log["reason"]};
    }
    Ticket ticket;
    if(!tickets.TryGetValue(Get(input,"id"),out ticket) || ticket.Session!=token)return Block(user.Name,"Review expired, cancelled or already used.");
    tickets.Remove(ticket.Id);
    if(ticket.Screening || !Shape(input,"id","digest") || ticket.Revision!=state.Revision || ticket.Policy!=state.PolicyVersion || Get(input,"digest")!=ticket.Hash)
      return Block(user.Name,"Changed approval. Prepare again.");
    var env=Build(ticket);
    var finding=Investigate(ticket.Record);
    if(finding==null || !finding.Candidate || ticket.Hash!=Bind(ticket,env) || ticket.Until<=DateTime.UtcNow || AiOwner(token)!=user.Name)
      return Block(user.Name,"Current evidence or authority failed validation.");
    if(op=="hybrid-approve" && !ticket.Approved){
      ticket.Approved=true;tickets.Add(ticket.Id,ticket);
      var entry=LogEvent(user.Name,"Disclosure review","Approved rehearsal only","Explicit owner decision. No permission for live inference.");
      entry["case"]=ticket.Id;entry["digest"]=ticket.Hash;entry["expires"]=ticket.Until.ToString("o");
      entry["body"]=env.Body;entry["prompt"]=env.Prompt;entry["payload"]=env.Payload;entry["destination"]=env.Provider.Destination.AbsoluteUri;
      entry["provider"]=env.Provider.Id;entry["model"]=env.Provider.Model;
      entry["excluded"]="Identities, original IDs, messages, metadata, credentials, prices, quantities, dates and other attributes excluded by construction";
      TrimHistory();Save(null);return new {ok=true};
    }
    if(op!="hybrid-simulate" || !ticket.Approved)return Block(user.Name,"Explicit owner approval required.");
    return SubmitRestricted(ticket,env,user,token);
  }
}
