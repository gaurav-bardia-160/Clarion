using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Net;
using System.Threading;
using System.Web.Script.Serialization;
using System.Security.Cryptography;

// Only the native gateway constructs v1 requests. The adapter has no company or source handle.
internal static class HybridProvider {
  internal sealed class Profile {
    internal readonly string Id,Model;
    internal readonly Uri Destination;
    internal readonly int Limit,Timeout,Daily,Monthly,Tokens;
    internal readonly bool Available;
    internal Profile(string id,string model,string url,int limit,int timeout,int daily,int monthly,int tokens,bool available){
      Id=id;Model=model;Destination=new Uri(url);Limit=limit;Timeout=timeout;Daily=daily;Monthly=monthly;Tokens=tokens;Available=available;
    }
  }
  // Live providers must be supplied by reviewed native configuration, never by browser input.
  static readonly Profile[] Approved=new Profile[0];
  internal static readonly Profile Evidence=new Profile("evidence-fixture","receipt-v1","https://evidence.invalid/v1/chat/completions",48,5000,50,500,50000,true);
  internal static bool Fixture(Profile p){return p==Sandbox||p==Evidence;}
  internal static bool Allowed(Profile p){return p!=null&&p.Available&&(Fixture(p)||Approved.Contains(p));}
  internal static Profile Select(string id,string model){
    return new[]{Sandbox,Evidence}.Concat(Approved).SingleOrDefault(x=>x.Id==id&&x.Model==model);
  }
  internal static string ReadSecret(Profile p,string root){
    if(!Approved.Contains(p))throw new InvalidOperationException("No authorised live profile.");
    var path=Path.Combine(root,Hash(p.Id+"|"+p.Destination.AbsoluteUri)+".credential");
    CompanyStorage.Plain(path);
    var bytes=ProtectedData.Unprotect(File.ReadAllBytes(path),Encoding.UTF8.GetBytes(p.Id),DataProtectionScope.CurrentUser);
    try{
      string key=new UTF8Encoding(false,true).GetString(bytes);
      if(key.Length<16||key.Length>2048||key.Any(ch=>ch<=32||ch>=127))throw new InvalidDataException();
      return key;
    }finally{Array.Clear(bytes,0,bytes.Length);}
  }
  internal static readonly Profile Sandbox=new Profile("offline-fixture","simulated-v1","https://fixture.invalid/v1/chat/completions",48,8000,50,500,50000,true);
  internal sealed class Meter {
    public string Day,Month;
    public int Today,Monthly,Reserved,Attempts,Retries=0,Input=0,Output=0;
    public decimal Cost=0;
    public int MaxDay=50,MaxMonth=500,MaxTokens=50000;
    public string RetryAt,Pending;
    public int PendingLimit;
    public bool Reconcile(string reservation,int input,int output,decimal amount){
      if(String.IsNullOrEmpty(Pending)||reservation!=Pending)return false;
      int limit=PendingLimit;
      if(input<1||input>512||output<1||output>limit||amount<0||Reserved<512+limit)return false;
      checked{Input+=input;Output+=output;Cost+=amount;}
      Pending=null;Reserved-=512+limit-input-output;return true;
    }
    internal string Readiness(Profile p,DateTime utc) {
      if(!Allowed(p))return "Unavailable";
      if(Pending!=null)return "Busy";
      if(String.CompareOrdinal(RetryAt,utc.ToString("o"))>0)return "Cooling down";
      if(Cost!=0||Month==utc.ToString("yyyy-MM")&&Monthly>=Math.Min(p.Monthly,MaxMonth)||
        Day==utc.ToString("yyyy-MM-dd")&&(Today>=Math.Min(p.Daily,MaxDay)||Reserved+512+p.Limit>Math.Min(p.Tokens,MaxTokens)))return "Allowance exhausted";
      return "Offline simulation available";
    }
    public bool Reserve(Profile p,DateTime utc) {
      string day=utc.ToString("yyyy-MM-dd"),month=day.Substring(0,7);
      if(Month!=month){Month=month;Monthly=0;}
      if(Day!=day){Day=day;Today=Reserved=0;Pending=null;}
      if(!p.Available || Cost!=0 || Today>=Math.Min(p.Daily,MaxDay) || Monthly>=Math.Min(p.Monthly,MaxMonth) || Reserved+512+p.Limit>Math.Min(p.Tokens,MaxTokens)||String.CompareOrdinal(RetryAt,utc.ToString("o"))>0)return false;
      Pending=Guid.NewGuid().ToString("N");PendingLimit=p.Limit;
      Today++;Monthly++;Attempts++;Reserved+=512+p.Limit;return true;
    }
  }
  internal static string Hash(string content){
    using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(content))).Replace("-","").ToLowerInvariant();
  }
  internal sealed class Envelope {
    internal readonly string Alias,Payload,Prompt,Body;
    internal readonly Profile Provider;
    internal Envelope(Profile p,string alias,bool minimal) {
      if(!Allowed(p) || alias.Length!=12 || alias.Any(c=>!"abcdef0123456789".Contains(c)))throw new InvalidDataException();
      Provider=p; Alias=alias;
      Prompt="Select a review step for the supplied case. Return only the reference and a suggested check. Do not infer a cause.";
      var json=new JavaScriptSerializer();
      Payload=json.Serialize(new {reference=alias,issue=minimal?"exception":"quantity-conflict"});
      var schema=new {type="object",properties=new {reference=new {type="string",@enum=new[]{alias}},check=new {type="string",@enum=new[]{"confirm-revision","check-receipt"}}},required=new[]{"reference","check"},additionalProperties=false};
      Body=json.Serialize(new {model=p.Model,messages=new[]{new {role="system",content=Prompt},new {role="user",content=Payload}},
        max_tokens=p.Limit,stream=false,response_format=new {type="json_schema",json_schema=new {name="review_v1",strict=true,schema}}});
    }
    internal string Validate(string answer) {
      if(answer==null || Encoding.UTF8.GetByteCount(answer)>256)throw new InvalidDataException();
      // Canonical UTF-8 JSON subset. Also rejects duplicate members, escapes, numbers and extra commands.
      foreach(var choice in new[]{"confirm-revision","check-receipt"})
        if(answer==new JavaScriptSerializer().Serialize(new {reference=Alias,check=choice}))return choice;
      throw new InvalidDataException();
    }
  }
  internal interface IAdapter { string Complete(Envelope restricted,CancellationToken cancel); }
  internal sealed class Simulator:IAdapter {
    public string Complete(Envelope restricted,CancellationToken cancel){
      if(restricted.Provider!=Sandbox)throw new InvalidOperationException();
      cancel.ThrowIfCancellationRequested();
      return new JavaScriptSerializer().Serialize(new {reference=restricted.Alias,check="confirm-revision"});
    }
  }
  internal sealed class ReceiptSimulator:IAdapter {
    public string Complete(Envelope e,CancellationToken token){
      token.ThrowIfCancellationRequested();
      if(e.Provider!=Evidence)throw new InvalidOperationException();
      return new JavaScriptSerializer().Serialize(new {reference=e.Alias,check="check-receipt"});
    }
  }
  internal static IAdapter Adapter(Profile p){
    if(p==Sandbox)return new Simulator();
    if(p==Evidence)return new ReceiptSimulator();
    if(Approved.Contains(p))return new ChatCompletion();
    throw new InvalidOperationException();
  }
  internal sealed class Failure:Exception {
    internal readonly string Label;
    internal Failure(string label){Label=label;}
  }
  internal static string ValidateReply(Envelope e,int status,Uri uri,string contentType,byte[] bytes){
    if(uri!=e.Provider.Destination||status>=300&&status<400)throw new Failure("Redirect rejected");
    if(status==429)throw new Failure("Rate limited");
    if(status==401||status==403)throw new Failure("Authorisation revoked");
    if(status!=200)throw new Failure("Provider unavailable");
    if(bytes==null||bytes.Length>8192||!String.Equals((contentType??"").Split(';')[0].Trim(),"application/json",StringComparison.OrdinalIgnoreCase))
      throw new Failure("Invalid response");
    string wire=new UTF8Encoding(false,true).GetString(bytes);
    var j=new JavaScriptSerializer();
    foreach(string check in new[]{"confirm-revision","check-receipt"}){
      string answer=j.Serialize(new {reference=e.Alias,check});
      string expected=j.Serialize(new {choices=new[]{new {finish_reason="stop",message=new {content=answer}}}});
      if(wire==expected){e.Validate(answer);return answer;}
    }
    throw new Failure("Invalid response");
  }
  internal static string Exchange(IAdapter adapter,Envelope e,CancellationToken token,int timeout){
    using(var deadline=CancellationTokenSource.CreateLinkedTokenSource(token)){
      deadline.CancelAfter(Math.Min(e.Provider.Timeout,timeout));
      try{
        deadline.Token.ThrowIfCancellationRequested();
        var value=adapter.Complete(e,deadline.Token);
        deadline.Token.ThrowIfCancellationRequested();
        e.Validate(value);return value;
      }catch(OperationCanceledException){if(token.IsCancellationRequested)throw;throw new Failure("Timed out");}
    }
  }
  // No approved live destination is shipped.
  internal sealed class ChatCompletion:IAdapter {
    static string Credential(Profile p){return ReadSecret(p,CompanyStorage.Root);}
    public string Complete(Envelope restricted,CancellationToken cancel){
      var p=restricted.Provider;
      cancel.ThrowIfCancellationRequested();
      if(!Approved.Contains(p)||!p.Available||p.Destination.Scheme!="https"||p.Destination.UserInfo!=""||p.Destination.Port!=443)
        throw new InvalidOperationException("External transmission disabled.");
      var req=(HttpWebRequest)WebRequest.Create(p.Destination);
      req.Proxy=null;req.AllowAutoRedirect=false;req.UseDefaultCredentials=false;
      req.Method="POST";req.ContentType="application/json";req.Timeout=req.ReadWriteTimeout=p.Timeout;
      req.Headers["Authorization"]="Bearer "+Credential(p);
      byte[] bytes=Encoding.UTF8.GetBytes(restricted.Body);
      req.ContentLength=bytes.Length;
      using(var deadline=CancellationTokenSource.CreateLinkedTokenSource(cancel)){
        deadline.CancelAfter(p.Timeout);
        using(deadline.Token.Register(req.Abort)){
          deadline.Token.ThrowIfCancellationRequested();
          try{
            using(var stream=req.GetRequestStream())stream.Write(bytes,0,bytes.Length);
            using(var response=(HttpWebResponse)req.GetResponse()){
              if(response.StatusCode!=HttpStatusCode.OK || response.ResponseUri!=p.Destination || response.ContentLength>8192)throw new InvalidDataException();
              using(var stream=response.GetResponseStream()){
                var buffer=new byte[8193];int n=0,k;
                while(n<buffer.Length && (k=stream.Read(buffer,n,buffer.Length-n))>0)n+=k;
                if(n>8192)throw new InvalidDataException();
                return ValidateReply(restricted,(int)response.StatusCode,response.ResponseUri,response.ContentType,buffer.Take(n).ToArray());
              }
            }
          }catch(WebException ex){
            using(var response=ex.Response as HttpWebResponse){
              deadline.Token.ThrowIfCancellationRequested();
              if(response!=null)ValidateReply(restricted,(int)response.StatusCode,response.ResponseUri,response.ContentType,null);
              throw new InvalidOperationException("Provider unavailable.");
            }
          }
        }
      }
    }
  }
}
