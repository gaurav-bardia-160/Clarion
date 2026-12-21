using System;
using System.IO;
using System.Linq;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;
internal sealed partial class Company {
  internal static bool TestFailure,TestInterruption;
  static void Must(bool v,string where){if(!v)throw new Exception(where);}
  static int rejected;
  static void Deny(Action op){
    try{op();}catch(InvalidDataException){rejected++;return;}
    throw new Exception("Expected rejection");
  }
  static void WriteEntry(ZipArchive z,string name,byte[] bytes){
    using(var dst=z.CreateEntry(name,CompressionLevel.NoCompression).Open())dst.Write(bytes,0,bytes.Length);
  }
  static void Make(string file,string payload,RSACryptoServiceProvider key,string attack,string kind){
    var version=kind=="app"?"18.0.1.0":"1.0.1.0";
    if(attack=="downgrade")version="15.9.0.0";
    if(attack=="wrong version")version="18.0.2.0";
    string body=String.Join("|","Clareon-Hybrid-v1","windows-x64",kind,attack=="incompatible"?"0.9.0.0":kind=="app"?"18.0.0.0":"1.0.0.0",version,Bytes(payload).ToString(),attack=="tamper"?new string('b',64):FileHash(payload));
    var data=Encoding.UTF8.GetBytes(body);
    var sig=key.SignData(data,"SHA256");if(attack=="bad signature")sig[3]^=1;
#if UPDATE_TEST
    using(var stream=new FileStream(file,FileMode.Create,FileAccess.Write,FileShare.None))
    using(var z=new ZipArchive(stream,ZipArchiveMode.Create)){
      WriteEntry(z,"manifest.txt",data);WriteEntry(z,"public.blob",key.ExportCspBlob(false));
      if(attack!="unsigned")WriteEntry(z,"signature.bin",sig);
      if(attack=="traversal"||attack=="extra"||attack=="duplicate")WriteEntry(z,attack=="traversal"?"../escape":attack=="extra"?"extra.exe":"manifest.txt",data);
      using(var output=z.CreateEntry("payload.bin",CompressionLevel.NoCompression).Open())using(var input=File.OpenRead(payload))input.CopyTo(output);
    }
#endif
  }
  public static void Main(string[] args){
    var port=new Random().Next(71000,9999999);
    using(var c=new Company(port))using(var key=new RSACryptoServiceProvider(2048))using(var other=new RSACryptoServiceProvider(2048)){
      key.PersistKeyInCsp=other.PersistKeyInCsp=false;
      var j=new JavaScriptSerializer();var pw="Isolated fixture only 313";
      Func<object,string,Map> send=(input,session)=>(Map)j.DeserializeObject(c.Handle(j.Serialize(input),session));
      Must(!File.Exists(c.path),"isolated");
      Must(send(new {op="setup",name="owner",password=pw,company="Synthetic"}, "").ContainsKey("ok"),"setup");
      string token=Get(send(new{op="login",name="owner",password=pw},""),"token");
      Must(send(new{op="create",name="staff",role="Operations",password=pw},token).ContainsKey("ok"),"employee");
      string staff=Get(send(new{op="login",name="staff",password=pw},""),"token");
      var pin=Pin(key.ExportCspBlob(false));
      var settings=new{op="admin-signing",pin,current=pw,revision=c.state.AdminRevision.ToString()};
      Must(send(settings,staff).ContainsKey("error"),"role");
      Must(send(new{op="admin-update",mode="check"},token).ContainsKey("error"),"unconfigured");
      Must(send(settings,token).ContainsKey("ok"),"pin");
      var zip=Path.Combine(c.UpdateFolder,"package.zip");
      var app=Path.Combine(RootFolder,ReleaseFile);string before=FileHash(app);
      Must(ProductFile(RootFolder,"app")==app,"legacy launcher");
      string branded=Path.Combine(RootFolder,"Clarion-Hybrid.exe");
      File.Move(app,branded);app=branded;
      Must(ProductFile(RootFolder,"app")==app,"renamed launcher");
      Console.WriteLine("Legacy path detected and Clarion path selected for update and rollback.");
      var incoming=Path.Combine(RootFolder,"new",ReleaseFile);
      c.state.Data=j.Serialize(new{schema=6,records=new[]{new{id="x",type="invoice",revision=1,fields=new{total="17.00"}}},cashJournal=new[]{new{id="pending",status="Pending"}}});
      c.state.Privacy="Maximum Privacy";c.state.LocalAiEnabled=true;c.state.PolicyVersion=4;c.Save(null);
      string evidence=c.state.Data;string accounts=j.Serialize(c.state.Accounts);
      Func<string,bool> action=mode=>send(new{op="admin-update",mode},token).ContainsKey("ok");
      foreach(var attack in new[]{"unsigned","bad signature","untrusted","tamper","incompatible","extra","duplicate","traversal","downgrade"}){
        Make(zip,incoming,attack=="untrusted"?other:key,attack,"app");
        Must(!action("check")&&FileHash(app)==before,attack);rejected++;
      }
      Make(zip,incoming,key,"","model");Must(!action("check"),"unexpected model");rejected++;
      Make(zip,incoming,key,"wrong version","app");Must(action("check")&&action("stage"),"version fixture");
      Deny(()=>c.ApplyUpdate(token,"install","18.0.2.0"));
      Make(zip,incoming,key,"","app");Must(action("check"),"check");File.AppendAllText(zip,"changed");Must(!action("stage"),"changed since preview");rejected++;
      Func<bool> stage=()=>{Make(zip,incoming,key,"","app");return action("check")&&action("stage");};
      Must(stage(),"stage for test");
      Deny(()=>c.ApplyUpdate(staff,"install","18.0.1.0"));
      Deny(()=>c.ApplyUpdate(token,"install","18.0.5.0"));
      var altered=Path.Combine(c.UpdateFolder,c.ReadUpdate().Package);
      File.AppendAllText(altered,"extra");Deny(()=>c.ApplyUpdate(token,"install","18.0.1.0"));
      Make(altered,incoming,key,"tamper","app");Deny(()=>c.ApplyUpdate(token,"install","18.0.1.0"));
      Must(stage(),"restage");
      TestFailure=true;
      try{c.ApplyUpdate(token,"install","18.0.1.0");throw new Exception("Expected restore");}catch(IOException){}
      TestFailure=false;Must(FileHash(app)==before&&c.ReadUpdate().Status=="Failed and restored","failed validation restore");
      Must(stage(),"stage for interruption");TestInterruption=true;
      Must(c.ApplyUpdate(token,"install","18.0.1.0")=="Interrupted","interrupted");TestInterruption=false;
      c.state=null;c.Load();
      Must(!action("check")&&c.ApplyUpdate(token,"recover","18.0.1.0")=="Rolled back"&&FileHash(app)==before,"restart recovery");
      Must(stage(),"stage before success");
      Must(c.ApplyUpdate(token,"install","18.0.1.0")=="Installed"&&FileHash(app)==FileHash(incoming),"install");
      Must(FileHash(Path.Combine(c.ReadUpdate().Backup,"team.bin"))==FileHash(c.path),"protected backup");
      Must(c.ApplyUpdate(token,"rollback","18.0.1.0")=="Rolled back"&&FileHash(app)==before,"rollback");
      Deny(()=>c.ApplyUpdate(token,"rollback","18.0.1.0"));
      c.state=null;c.Load();
      Must(c.state.Data==evidence&&j.Serialize(c.state.Accounts)==accounts&&c.state.LocalAiEnabled&&c.state.PolicyVersion==4&&c.state.Privacy=="Maximum Privacy","data preservation");
      Console.WriteLine("Independent publisher fixture. Rejections "+rejected+". Staged, applied, forced failure restored, interrupted install recovered, rollback verified. Protected backup bytes, records, journal, accounts, policy and AI preferences retained.");
      if(args.Length==1){
        string model=ProductFile(RootFolder,"model");
        CopyChecked(args[0],model,FileHash(args[0]));
        Make(zip,model,key,"","model");
        Must(action("check")&&action("stage"),"model verified and staged");
        Must(c.ApplyUpdate(token,"install","1.0.1.0")=="Installed"&&c.ReadUpdate().ModelVersion=="1.0.1.0","model refresh");
        Must(c.ApplyUpdate(token,"rollback","1.0.1.0")=="Rolled back"&&FileHash(model)==FileHash(args[0])&&FileHash(app)==before,"model rollback");
        Console.WriteLine("Separate model channel staged, installed and rolled back an isolated byte-identical copy of the supplied Qwen file. Launcher hash unchanged.");
      }
    }
  }
}
