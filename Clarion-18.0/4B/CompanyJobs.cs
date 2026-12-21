using System;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using Map=System.Collections.Generic.Dictionary<string,object>;

internal sealed partial class Company {
  internal string Inbox {get{return Path.Combine(dir,"Incoming");}}
  static bool Final(string state){return state=="Expired" || state=="Cancelled" || state=="Reviewed";}
  object Jobs(Map input,Account owner){
    var op=Get(input,"op");
    if(op=="jobs")return new {active=state.Watch,paused=state.Paused,folderPaused=state.FolderPaused,inbox=Inbox,last=state.LastScan,error=state.Error,
      reports=state.DailyReports,alerts=state.Deadlines,desktopPaused=intakeState.StartsWith("paused"),jobs=state.Jobs.OrderBy(j=>Final(Get(j,"status"))||Get(j,"status")=="Duplicate").ThenByDescending(j=>Get(j,"priority")=="High").Select(j=>new {id=Get(j,"id"),name=Get(j,"name"),kind=Get(j,"kind"),at=Get(j,"at"),status=Get(j,"status"),priority=Get(j,"priority"),ai=PlainJob(j)?Get(j,"aiState"):"",plain=PlainJob(j),
        suggestion=PlainJob(j)&&state.LocalAiEnabled&&j.ContainsKey("aiResult")&&Get(j,"aiBasis")==AiBasis()&&
          String.CompareOrdinal(Get(j,"aiAt"),DateTime.UtcNow.AddDays(-1).ToString("o"))>=0?Get(j,"aiResult"):"",attempt=Get(j,"attempt")}).Take(500).ToArray()};
    if(op=="pause-folder" || op=="resume-folder"){
      if(!state.Watch)return Denied();
      state.QueueGeneration++;state.FolderPaused=op=="pause-folder";
      Save(owner.Name+" / "+op);
      return new {ok=true};
    }
    if(op=="watch" || op=="pause" || op=="resume"){
      if(op=="watch"){Directory.CreateDirectory(Inbox);state.Watch=true;}
      if(op!="watch"){state.QueueGeneration++;state.Paused=op=="pause";}
      Save(owner.Name+" / "+op);
      if(!state.Paused)timer.Change(250,60000);
      return new {ok=true};
    }
    if(op=="scan"){if(!state.Watch || state.Paused||intakeState.StartsWith("paused"))return Denied(); Scan(null);return new {ok=true};}
    var job=state.Jobs.Find(x=>Get(x,"id")==Get(input,"id"));
    if(job==null || Final(Get(job,"status")))return Denied();
    if((op=="prioritise"||op=="normal") && Get(job,"status")!="Duplicate"){
      job["priority"]=op=="prioritise"?"High":"Normal";
      Save(owner.Name+" / "+op+" / "+Get(job,"id"));
      return new {ok=true};
    }
    if(op=="read" && Get(job,"status")=="Ready for review")return new {text=Get(job,"text"),binary=Get(job,"binary"),name=Get(job,"name")};
    if(op=="retry" && Get(job,"status")=="Failed"){job["status"]="Retry";job["attempt"]="0";}
    else if(op=="cancel" || op=="reviewed" && Get(job,"status")=="Ready for review"){
      job["status"]=op=="cancel"?"Cancelled":"Reviewed";ClearSuggestion(job);job.Remove("text");job.Remove("binary");
    } else return Denied();
    Save(owner.Name+" / "+op+" / "+Get(job,"name"));
    return new {ok=true};
  }
  // Called under the same exclusive company gate as saves. The cache contains no records.
  readonly Dictionary<string,Tuple<string,int>> watchIndex=new Dictionary<string,Tuple<string,int>>();
  static string RefKey(string value){return (value??"").Trim().Normalize(NormalizationForm.FormKC).ToUpperInvariant();}
  int CheckBucket(Map[] rows){
    int warnings=0;
    var bills=rows.Where(r=>Get(r,"type")=="invoice").Select(Fields).ToArray();
    var entries=rows.Where(r=>Get(r,"type")=="payment").Select(Fields)
      .Where(f=>new[]{"PAID","COMPLETED","CLEARED","SETTLED","SCHEDULED","PENDING","QUEUED"}.Contains(RefKey(Get(f,"status")))).ToArray();
    if(bills.Length>1)warnings++;
    if(bills.Length!=1)return warnings+(entries.Any()?1:0);
    var invoice=bills[0];long total=0;decimal paid=0;
    string currency=RefKey(Get(invoice,"currency"));
    if(currency.Length!=3||!MoneyCents(Get(invoice,"total"),out total,currency))return warnings+(entries.Any()?1:0);
    foreach(var e in entries){
      long n;
      if(RefKey(Get(e,"currency"))!=currency||!MoneyCents(Get(e,"amount"),out n,currency)){warnings++;continue;}
      paid+=n;
    }
    return warnings+(paid>total?1:0);
  }
  bool MonitorPayments(Map file,List<Map> records,string day,List<string> due){
    if(state.FinancialPaused||state.RecoveryHold)return false;
    bool changed=state.MonitorRevision!=state.Revision||state.MonitorDay!=day;
    if(changed){
      var watch=System.Diagnostics.Stopwatch.StartNew();
      var next=new Dictionary<string,Tuple<string,int>>();
      int refreshed=0;
      foreach(var group in records.Where(r=>Get(r,"type")=="payment"||Get(r,"type")=="invoice")
        .GroupBy(r=>json.Serialize(new[]{RefKey(Get(Fields(r),"supplier")),RefKey(Get(Fields(r),"invoiceId"))}))){
        var rows=group.ToArray();string signature=HybridProvider.Hash(json.Serialize(rows));
        Tuple<string,int> prior;
        if(!watchIndex.TryGetValue(group.Key,out prior)||prior.Item1!=signature){
          prior=Tuple.Create(signature,CheckBucket(rows));refreshed++;
        }
        next[group.Key]=prior;
      }
      watchIndex.Clear();foreach(var item in next)watchIndex[item.Key]=item.Value;
      var conflicts=records.Where(r=>Get(r,"type")=="payment"&&Get(Fields(r),"paymentId")!="")
        .GroupBy(r=>RefKey(Get(Fields(r),"paymentId"))).Count(g=>g.Select(r=>RefKey(Get(Fields(r),"supplier"))).Distinct().Count()>1);
      var journal=Rows(file,"cashJournal").Where(r=>Get(r,"status")!="Rejected").ToArray();
      var bank=Rows(file,"watchStatement").ToArray();
      int unmatched=0;
      if(bank.Length>0){
        var book=new Dictionary<string,List<Tuple<string,decimal>>>();
        Action<string,string,decimal> entry=(refId,cur,cents)=>{
          var k=RefKey(refId);
          if(!book.ContainsKey(k))book[k]=new List<Tuple<string,decimal>>();
          book[k].Add(Tuple.Create(cur,cents));
        };
        foreach(var p in records.Where(v=>Get(v,"type")=="payment").Select(Fields)){
          long n;string cur=Get(p,"currency");
          if(new[]{"PAID","CLEARED","SETTLED","COMPLETED"}.Contains(RefKey(Get(p,"status")))&&MoneyCents(Get(p,"amount"),out n,cur))
            entry(Get(p,"paymentId"),cur,-(decimal)n);
        }
        foreach(var j in journal.Where(v=>Get(v,"status")=="Approved")){
          decimal n;
          if(decimal.TryParse(Get(j,"total"),out n))entry(Get(j,"reference"),Get(j,"currency"),Get(j,"type")=="Receipt"?n:-n);
        }
        foreach(var group in bank.GroupBy(x=>RefKey(Get(x,"reference")))){
          List<Tuple<string,decimal>> hit;var x=group.First();
          if(group.Count()!=1||!book.TryGetValue(group.Key,out hit)||hit.Count!=1||hit[0].Item1!=Get(x,"currency")||
            hit[0].Item2!=100*decimal.Parse(Get(x,"signed"),System.Globalization.CultureInfo.InvariantCulture))unmatched+=group.Count();
        }
      }
      state.MonitorCount=unmatched+next.Values.Sum(v=>v.Item2)+conflicts+journal.Count(e=>Get(e,"status")=="Pending")+
        journal.GroupBy(e=>RefKey(Get(e,"reference"))).Count(g=>g.Count()>1);
      state.MonitorRevision=state.Revision;state.MonitorBuckets=refreshed;state.MonitorDay=day;
      state.MonitorAt=DateTime.UtcNow.ToString("o");state.MonitorElapsed=(int)watch.ElapsedMilliseconds;
    }
    if(state.MonitorCount>0)due.Add("Financial Intelligence / "+state.MonitorCount+" screening signals. Verify current records.");
    return changed;
  }
  void Scan(object unused){
    lock(gate){
      try {
        if(!File.Exists(path))return;
        Load();
        if(state.Accounts.Count==0)return;
        MaintainSourceEvidence();
        MaintainLocalFallback();
        if(Intact()){
          var count=state.Interactions.Count+state.AiEvents.Count;
          TrimHistory();
          if(state.Interactions.Count+state.AiEvents.Count!=count)Save(null);
        }
        if(state.Paused||intakeState.StartsWith("paused"))return;
        var today=DateTime.Today.ToString("yyyy-MM-dd");
        var due=new List<string>();bool monitorChanged=false;
        if(state.Data!=null){
          var file=(Map)json.DeserializeObject(state.Data);
          var records=Rows(file,"records").ToList();
          monitorChanged=MonitorPayments(file,records,today,due);
          var orders=new HashSet<string>(records.Where(r=>Get(r,"type")=="order").Select(r=>Get(Fields(r),"orderId")));
          var orphaned=records.Count(r=>Get(r,"type")=="invoice" && (Get(Fields(r),"orderId")=="" || !orders.Contains(Get(Fields(r),"orderId"))));
          if(orphaned>0)due.Add("Investigate "+orphaned+" invoice(s) without a matching order reference.");
          foreach(var c in Rows(file,"commitments")){
            if(!new[]{"Fulfilled","Cancelled","Superseded"}.Contains(Get(c,"status")) && Get(c,"due")!="" && String.CompareOrdinal(Get(c,"due"),today)<=0)
              due.Add("Check supplier evidence / "+Get(c,"orderId")+" / "+Get(c,"due"));
          }
          foreach(var entry in Rows(file,"cashJournal").Where(e=>Get(e,"status")=="Pending"))
            due.Add("Review movement / "+Get(entry,"reference"));
          foreach(var doc in Rows(file,"documents").GroupBy(d=>Get(d,"id")).Select(g=>g.Last())){
            if(Get(doc,"status")=="Draft")due.Add("Check draft approval / "+Get(doc,"number"));
            if(Get(doc,"status")=="Approved" && Get(doc,"kind")=="Sales invoice" && Get(doc,"paymentDue")!="" && String.CompareOrdinal(Get(doc,"paymentDue"),today)<=0 &&
              !Rows(file,"cashJournal").Any(e=>Get(e,"status")=="Approved" && Rows(e,"lines").Any(line=>Get(line,"id")==Get(doc,"id") && Get(line,"revision")==Get(doc,"revision"))) &&
              !Rows(file,"collections").Any(row=>Get(row,"id")==Get(doc,"id") && Get(row,"revision")==Get(doc,"revision")))
              due.Add("Check customer ledger / "+Get(doc,"number"));
          }
          foreach(var ret in Rows(file,"returns"))
            if(!Rows(file,"documents").Where(d=>Get(d,"returnId")==Get(ret,"id")).GroupBy(d=>Get(d,"id")).Any(g=>Get(g.Last(),"status")=="Approved"))
              due.Add("Check return adjustment / "+Get(ret,"reference"));
        }
        bool changed=monitorChanged||!state.Deadlines.SequenceEqual(due);
        state.Deadlines=due;
        if(state.Watch && !state.FolderPaused){
          var folder=new DirectoryInfo(Inbox);
          if(!folder.Exists || (folder.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException();
          int budget=8;
          foreach(var f in folder.EnumerateFiles().Where(x=>new[]{".txt",".csv",".tsv",".pdf",".xlsx",".png",".jpg",".jpeg"}.Contains(x.Extension.ToLowerInvariant())).Take(501)){
            if((f.Attributes&FileAttributes.ReparsePoint)!=0 || f.LastWriteTimeUtc>DateTime.UtcNow.AddSeconds(-5))continue;
            var key=f.Name+"|"+f.Length+"|"+f.LastWriteTimeUtc.Ticks;
            var job=state.Jobs.Find(j=>Get(j,"key")==key);
            if(job!=null && Get(job,"status")!="Retry")continue;
            if(job==null && (state.Jobs.Count>=500 || state.Jobs.Count(j=>j.ContainsKey("text"))>=30)){state.Error="Queue limit reached. Review pending items.";changed=true;break;}
            if(budget--==0)break;
            if(job==null){
              job=new Map{{"key",key},{"id",Guid.NewGuid().ToString("N")},{"name",f.Name},{"attempt","0"},{"at",DateTime.UtcNow.ToString("s")+"Z"}};
              state.Jobs.Insert(0,job);
            }
            changed=true;
            var attempt=int.Parse(Get(job,"attempt"))+1;job["attempt"]=attempt.ToString();
            try{
              var ext=f.Extension.ToLowerInvariant();
              bool binary=!new[]{".txt",".csv",".tsv"}.Contains(ext);
              if(f.Length==0 || f.Length>(binary?2000000:128000) || binary && state.Jobs.Sum(x=>Get(x,"binary").Length)+f.Length*2>12000000){job["status"]="Failed";continue;}
              byte[] bytes;
              using(var stream=new FileStream(f.FullName,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(stream.Length!=f.Length)throw new IOException();
                using(var reader=new BinaryReader(stream))bytes=reader.ReadBytes((int)stream.Length);
              }
              using(var sha=SHA256.Create()){
                var hash=Convert.ToBase64String(sha.ComputeHash(bytes));
                if(state.Jobs.Any(j=>j!=job && Get(j,"hash")==hash)){job["status"]="Duplicate";continue;}
                if(binary){
                  var magic=ext==".xlsx"?new byte[]{80,75,3,4}:ext==".pdf"?new byte[]{37,80,68,70,45}:ext==".png"?new byte[]{137,80,78,71,13,10,26,10}:new byte[]{255,216,255};
                  if(!bytes.Take(magic.Length).SequenceEqual(magic)){job["status"]="Failed";continue;}
                  job["binary"]=Convert.ToBase64String(bytes);job["kind"]=ext.Substring(1).ToUpperInvariant()+" / extraction pending";
                  job["hash"]=hash;job["status"]="Ready for review";continue;
                }
                var body=new UTF8Encoding(false,true).GetString(bytes).TrimStart('\uFEFF');
                if(body.Contains("\0") || body.Trim().Length==0)throw new InvalidDataException();
                var title=body.Substring(0,Math.Min(body.Length,1024)).ToLowerInvariant();
                job["kind"]=new[]{"invoice","quotation","receipt","purchase order","order","payment","specification"}.FirstOrDefault(k=>title.Contains(k))??"Unclassified";
                job["text"]=body;job["hash"]=hash;job["status"]="Ready for review";
              }
            }catch(Exception){job["status"]=attempt>=3?"Failed":"Retry";}
          }
        }
        if(state.Error!=null && state.Jobs.Count<500 && state.Jobs.Count(j=>j.ContainsKey("text"))<30){state.Error=null;changed=true;}
        state.LastScan=DateTime.UtcNow.ToString("s")+"Z";
        if(state.Data!=null){
          var summary=new Map{{"date",today},{"revision",state.Revision},{"alerts",due.Count},
            {"waiting",state.Jobs.Count(j=>Get(j,"status")=="Ready for review")},
            {"failed",state.Jobs.Count(j=>Get(j,"status")=="Failed")},
            {"retry",state.Jobs.Count(j=>Get(j,"status")=="Retry")},
            {"reviewed",state.Jobs.Count(j=>Get(j,"status")=="Reviewed")}};
          var previous=state.DailyReports.FirstOrDefault(r=>Get(r,"date")==today);
          if(previous==null || json.Serialize(previous)!=json.Serialize(summary)){
            state.DailyReports.RemoveAll(r=>Get(r,"date")==today);
            state.DailyReports.Insert(0,summary);
            state.DailyReports=state.DailyReports.Take(7).ToList();
            changed=true;
          }
        }
        if(changed)Save(null);
      }catch{state=null;try{Load();state.Error="Scan failed. Check the company folder and available storage.";}catch{state=null;}}
    }
  }
}
