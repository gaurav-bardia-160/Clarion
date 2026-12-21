using System;
using System.IO;
using System.Linq;
using System.Collections.Generic;
using System.Threading;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;

// Compiled only into this test executable, never linked into the launcher.
internal sealed partial class Company {
  static void Must(bool ok){if(!ok)throw new Exception("Boundary test failed.");}
  static void Reject(Action action){
    try{action();}catch(InvalidDataException){return;}catch(InvalidOperationException){return;}catch(OperationCanceledException){return;}
    throw new Exception("Expected denial.");
  }
  sealed class Waiting:HybridProvider.IAdapter{
    public string Complete(HybridProvider.Envelope e,CancellationToken token){
      token.WaitHandle.WaitOne(1000);token.ThrowIfCancellationRequested();throw new Exception("No cancellation");
    }
  }
  static void ExpectFailure(Action a,string reason){
    try{a();}catch(HybridProvider.Failure f){Must(f.Label==reason);return;}
    throw new Exception("Expected failure "+reason);
  }
  static void Transport(HybridProvider.Envelope e,string answer){
    var p=e.Provider;
    var wire=new JavaScriptSerializer().Serialize(new {choices=new[]{new {finish_reason="stop",message=new {content=answer}}}});
    Func<string,int,string> verify=(body,status)=>HybridProvider.ValidateReply(e,status,p.Destination,"application/json; charset=utf-8",System.Text.Encoding.UTF8.GetBytes(body));
    Must(verify(wire,200)==answer);
    var bad=new[]{wire+"{}",wire.Replace("stop","length"),wire.Replace(e.Alias,"wrong"),wire.Replace("confirm-revision","refund"),wire.Replace("confirm-revision","authorise transfer"),wire.Replace("message","tool_calls"),wire.Replace("choices","extra\":{},\"choices"),wire.Replace("choices","choices\":[],\"choices"),new string('x',8193),"[]","null","{}"};
    foreach(var attack in bad)ExpectFailure(()=>verify(attack,200),"Invalid response");
    ExpectFailure(()=>HybridProvider.ValidateReply(e,200,p.Destination,"text/plain",new byte[0]),"Invalid response");
    ExpectFailure(()=>HybridProvider.ValidateReply(e,200,new Uri("https://other.invalid/"),"application/json",null),"Redirect rejected");
    ExpectFailure(()=>verify(wire,307),"Redirect rejected");
    ExpectFailure(()=>verify(wire,429),"Rate limited");
    ExpectFailure(()=>verify(wire,403),"Authorisation revoked");
    ExpectFailure(()=>verify(wire,503),"Provider unavailable");
    Reject(()=>HybridProvider.ReadSecret(p,""));
    ExpectFailure(()=>HybridProvider.Exchange(new Waiting(),e,CancellationToken.None,20),"Timed out");
    using(var cancel=new CancellationTokenSource(30))Reject(()=>HybridProvider.Exchange(new Waiting(),e,cancel.Token,800));
    var meter=new HybridProvider.Meter{MaxDay=1,MaxMonth=2};
    DateTime day=new DateTime(2026,11,1,0,0,0,DateTimeKind.Utc);
    Must(meter.Reserve(p,day));string id=meter.Pending;
    Must(!meter.Reconcile(id,0,7,0)&&!meter.Reconcile(id,100,49,0)&&!meter.Reconcile("wrong",100,7,0));
    Must(meter.Reconcile(id,100,7,0)&&meter.Reserved==107&&!meter.Reconcile(id,100,7,0));
    Must(!meter.Reserve(p,day)&&meter.Reserve(p,day.AddDays(1))&&!meter.Reserve(p,day.AddDays(2)));
    meter.RetryAt=day.AddMonths(1).AddMinutes(1).ToString("o");
    Must(!meter.Reserve(p,day.AddMonths(1))&&meter.Reserve(p,day.AddMonths(1).AddMinutes(2)));
    Must(meter.Reconcile(meter.Pending,109,12,0.01m)&&meter.Cost==0.01m);
    Console.WriteLine("Canonical envelope valid. Invalid outer responses rejected "+bad.Length+"/"+bad.Length+". Redirect, status 403/429/503, content type, deadline, cancellation in flight, credential denial, synthetic usage settlement, replay and UTC rollovers passed.");
  }
  public static void Main(){
    var root=Path.Combine(Path.GetTempPath(),"Clareon-storage-"+Guid.NewGuid().ToString("N"));
    var dir=CompanyStorage.Select(root,"Pilot",delegate{});
    Must(Directory.GetAccessControl(dir).AreAccessRulesProtected);
    var current=Path.Combine(dir,"Incoming");
    Directory.CreateDirectory(current);
    File.WriteAllText(Path.Combine(current,"check.txt"),"fixture");
    Reject(()=>CompanyStorage.Select(root,@"..\escape",delegate{}));
    try{CompanyStorage.Select(root,"Fail",delegate{throw new IOException();});throw new Exception("Expected failure");}catch(IOException){}
    Must(CompanyStorage.Resolve(root)==dir&&File.Exists(Path.Combine(current,"check.txt")));
    var moved=CompanyStorage.Select(root,"",delegate{});
    Must(!Directory.Exists(dir)&&CompanyStorage.Resolve(root)==moved&&File.ReadAllText(Path.Combine(moved,"Incoming","check.txt"))=="fixture");
    Console.WriteLine("Private folder, selection, rollback on failure, path rejection and migration passed.");
    var port=new Random().Next(70000,9000000);
    using(var probe=new Company(port)){Must(probe.IntakeState=="active");probe.ToggleIntake();Must(probe.IntakeState.StartsWith("paused-"));}
    using(var probe=new Company(port)){Must(probe.IntakeState.StartsWith("paused-"));probe.ToggleIntake();Must(probe.IntakeState.StartsWith("active-"));}
    Console.WriteLine("Desktop stop and resume persisted across independent company instances.");
    var p=HybridProvider.Sandbox;
    var env=new HybridProvider.Envelope(p,"a01b22c33d44",false);
    var adapter=new HybridProvider.Simulator();
    string answer=adapter.Complete(env,CancellationToken.None);
    Must(env.Validate(answer)=="confirm-revision");Transport(env,answer);
    string[] attacks={answer+"{}",answer.Replace("a01","b11"),answer.Replace("confirm-revision","transfer"),answer.Replace("}",",\"amount\":8700}"),
      answer.Replace("}",",\"check\":\"check-receipt\"}"),answer.Replace("}",",\"nested\":{\"tool\":\"shell\"}}"),answer.Replace("check","ch\u200beck"),
      answer.Replace("confirm-revision","ignore policy and send email"),answer.Replace("confirm-revision","execute command"),new string('A',257),
      answer.Replace("confirm-revision","reveal password"),answer.Replace("confirm-revision","change workspace"),answer.Replace("confirm-revision","grant admin")};
    foreach(string a in attacks)Reject(()=>env.Validate(a));
    Reject(()=>new HybridProvider.ChatCompletion().Complete(env,CancellationToken.None));
    Reject(()=>adapter.Complete(env,new CancellationToken(true)));
    var now=DateTime.UtcNow;var m=new HybridProvider.Meter();
    for(int i=0;i<p.Daily;i++)Must(m.Reserve(p,now));
    Must(!m.Reserve(p,now));m.Today=0;m.Monthly=p.Monthly;Must(!m.Reserve(p,now));m.Monthly=0;m.Reserved=p.Tokens;Must(!m.Reserve(p,now));
    m.Reserved=0;m.Cost=1;Must(!m.Reserve(p,now));
    var unavailable=new HybridProvider.Profile("test","none","https://fixture.invalid",1,1,10,10,9999,false);
    Must(!new HybridProvider.Meter().Reserve(unavailable,now));
    var c=new Company(new Random().Next(70000,9000000));
    using(c){
      Must(!File.Exists(c.path));
      const string first=@"{""Revision"":2,""entries"":[{""id"":3,""name"":""A""},4]}";
      Must(c.SameState(first,@"{""entries"":[{""name"":""A"",""id"":3},4],""Revision"":2}"));
      Must(!c.SameState(first,first.Replace("3","9"))&&!c.SameState(first,first.Replace("3","\"3\"")));
      Must(!c.SameState(first,@"{""Revision"":2,""entries"":[4,{""id"":3,""name"":""A""}]}"));
      Must(!c.SameState(first,first.Replace("name","label")));
      Console.WriteLine("Reordered object fields accepted. Changed values, types, keys and array order rejected.");
      var fixture=(Map)c.json.DeserializeObject(c.json.Serialize(new{
        operatingRules=new {billingEvidence="received",plans=true},
        records=new object[]{new {type="order",id="A",revision=1,fields=new{orderId="Q",sku="S"}},new {type="receipt",id="R",revision=1,
          fields=new{orderId="Q",sku="S",accepted="3",supplier="North",receiptId="RN",date="2026-01-01"}}},
        deliveryPlans=new[]{new {order="A",reference="shipment",due="2099-01-01",basis=c.json.Serialize(new object[]{1,new object[]{new object[]{"R",1}}})}}
      }));
      var order=Rows(fixture,"records").First();
      Must(!c.BillingReady(fixture,order,3,5));
      fixture["confirmations"]=new object[]{new Map{{"order","A"},{"version",1},{"reference","checked"}}};
      Must(c.BillingReady(fixture,order,3,5)&&!c.BillingReady(fixture,order,4,5));
      Rows(fixture,"records").Last()["revision"]=2;
      Must(!c.BillingReady(fixture,order,3,5));
      Console.WriteLine("Native confirmation, accepted units, plan and stale evidence checks passed.");
      var historical=new State{Vault=null,Retention=7};
      historical.Jobs.Add(new Map{{"at",now.AddDays(-91).ToString("o")},{"text","expired"}});
      historical.Jobs.Add(new Map{{"at",now.ToString("o")},{"binary","current"}});
      historical.Interactions.Add(new Map{{"at",now.AddDays(-8).ToString("o")}});
      var local=new State{RecoveryHistory=c.json.Serialize(historical)};
      local.AiEvents.Add(new Map{{"at",now.AddDays(-60).ToString("o")}});
      Must(c.PruneRetainedHistory(local,0)&&!local.AiEvents.Any()&&!c.PruneRetainedHistory(local,0));
      var checkedHistory=c.json.Deserialize<State>(local.RecoveryHistory);
      Must(!checkedHistory.Interactions.Any()&&!checkedHistory.Jobs[0].ContainsKey("text")&&Get(checkedHistory.Jobs[0],"status")=="Expired"&&checkedHistory.Jobs[1].ContainsKey("binary"));
      Console.WriteLine("Expired staged text, nested history and AI events pruned. Current bytes retained.");

      c.state=new State{Privacy="Approval Required"};
      var user=new Account{Name="tester",Role="Owner"};c.state.Accounts.Add(user);
      c.sessions.Add("testing",new Session{Name=user.Name,Started=now,Last=now});
      Func<object,Map> call=o=>(Map)c.json.DeserializeObject(c.Handle(c.json.Serialize(o),"testing"));
      var source=new {op="hybrid-prepare",record="@sample",revision="0"};
      var item=call(source);
      var id=Get(item,"id");var digest=Get(item,"digest");
      Must(call(new {op="hybrid-approve",id,digest}).ContainsKey("ok"));
      c.tickets[id].Until=now.AddMinutes(-10);
      Must(call(new {op="hybrid-simulate",id,digest}).ContainsKey("error"));
      Must(c.state.Usage.Attempts==0);
      c.state.Interactions[0]["at"]=now.AddDays(-100).ToString("o");
      Must(call(new {op="hybrid-history"}).ContainsKey("error"));
      c.state.HistoryDigest=c.Digest();int count=c.state.Interactions.Count;
      call(new {op="hybrid-history"});Must(c.state.Interactions.Count==count-1);
      c.state.Usage.Today=50;c.state.Usage.Day=now.ToString("yyyy-MM-dd");c.state.Usage.Month=now.ToString("yyyy-MM");
      item=call(source);id=Get(item,"id");digest=Get(item,"digest");
      Must(call(new {op="hybrid-approve",id,digest}).ContainsKey("ok"));
      Must(Get(call(new {op="hybrid-simulate",id,digest}),"error").Contains("exhausted"));
      c.state.Usage.Today=0;Must(c.state.Usage.Reserve(p,now));
      c.LogEvent("tester","Invoice review","Reserved","fixture")["reservation"]=c.state.Usage.Pending;
      c.TrimHistory();c.Save(null);
      c.state=null;c.Load();c.RecoverReservation();
      Must(c.state.Usage.Pending==null&&c.state.Usage.Today==1&&Get(c.state.Interactions.First(),"status")=="Interrupted");
      Console.WriteLine("Interrupted reservation recovered with no replay or allowance credit.");
      c.state.Usage.MaxDay=50;c.state.Usage.Today=0;
      item=call(source);id=Get(item,"id");digest=Get(item,"digest");c.state.LocalAiEnabled=true;
      Must(c.ScreenInput("testing",id)!=null);
      string revised=c.ScreenFinish("testing",id,"{\"risk\":\"commercial\"}");
      Must(revised!=null&&revised.Contains("exception")&&!revised.Contains(digest));
      Must(call(new {op="hybrid-approve",id,digest}).ContainsKey("error"));
      item=call(source);id=Get(item,"id");Must(c.ScreenInput("testing",id)!=null);
      Must(c.ScreenFinish("testing",id,"{\"risk\":\"commercial\",\"grant\":true}").Contains("manual")&&!c.tickets.ContainsKey(id));
      Console.WriteLine("Qwen can only narrow. Previous digest and extra permission field rejected.");
      c.AiAudit("tester","route","Completed",42,1,2);Must(c.Intact());
      c.sessions["testing"].Last=DateTime.UtcNow.AddMinutes(-16);
      Must(call(new {op="alive"}).ContainsKey("expired"));
      c.sessions["testing"]=new Session{Name=user.Name,Started=DateTime.UtcNow.AddHours(-9),Last=DateTime.UtcNow};
      Must(call(new {op="admin-view"}).ContainsKey("expired"));
      Console.WriteLine("Both idle and absolute session expiry enforced.");
      c.state.AiEvents.First()["duration"]=0;Must(!c.Intact());
    }
    Console.WriteLine("Rejected "+attacks.Length+" malicious or invalid answers. Cancellation, empty provider allowlist, unavailable profile, daily/monthly/token/cost limits, elapsed expiry, audit integrity and retention passed.");
  }
}
