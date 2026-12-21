using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Text;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Map=System.Collections.Generic.Dictionary<string,object>;

// The tray and the companion utility share the company store, role checks and release state.
internal sealed partial class Company {
  internal sealed class UpdateRecord {
    public string Status="No local check",Kind,From,To,Digest,Before,Package,ArchiveHash,Pin,Backup,Folder;
    public string ModelVersion="1.0.0.0";
    public List<string> History=new List<string>();
  }
  const string ReleaseFile="Clareon-Hybrid.exe";
  const string ModelFile="Qwen_Qwen3.5-2B-Q4_K_M.gguf";
  string UpdateFolder {get{return Path.Combine(dir,"Updates");}}
  string JournalPath {get{return Path.Combine(UpdateFolder,"status.bin");}}
  static string FileHash(string filename){
    CompanyStorage.Plain(filename);
    using(var stream=File.OpenRead(filename))using(var alg=SHA256.Create())
      return BitConverter.ToString(alg.ComputeHash(stream)).Replace("-","").ToLowerInvariant();
  }
  static void Ensure(bool test){if(!test)throw new InvalidDataException("Release validation failed.");}
  static void NoLink(string folder){
    for(var d=new DirectoryInfo(Path.GetFullPath(folder));d!=null;d=d.Parent)CompanyStorage.Plain(d.FullName);
  }
  static byte[] Small(ZipArchiveEntry e,int limit){
    Ensure(e.Length>0&&e.Length<=limit);
    using(var s=e.Open()){
      var a=new byte[(int)e.Length];int n=0;
      while(n<a.Length){int count=s.Read(a,n,a.Length-n);Ensure(count>0);n+=count;}
      Ensure(s.ReadByte()==-1);return a;
    }
  }
  static void CopyChecked(string source,string destination,string digest){
    CompanyStorage.Plain(source);
    using(var src=File.OpenRead(source))
    using(var dst=new FileStream(destination,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
      src.CopyTo(dst);dst.Flush(true);
    }
    Ensure(FileHash(destination)==digest);
  }
  void UpdateStorage(){
    NoLink(dir);
    if(!Directory.Exists(UpdateFolder))Directory.CreateDirectory(UpdateFolder);
    NoLink(UpdateFolder);
  }
  byte[] UpdateEntropy(){return Encoding.UTF8.GetBytes("Clareon updates v1 "+state.Vault);}
  UpdateRecord ReadUpdate(){
    if(!Directory.Exists(UpdateFolder))return new UpdateRecord();
    NoLink(UpdateFolder);
    if(!File.Exists(JournalPath))return new UpdateRecord();
    CompanyStorage.Plain(JournalPath);Ensure(Bytes(JournalPath)<131072);
    return json.Deserialize<UpdateRecord>(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(JournalPath),UpdateEntropy(),DataProtectionScope.CurrentUser)));
  }
  void SaveUpdate(UpdateRecord r,string status){
    UpdateStorage();r.Status=status;
    r.History.Insert(0,DateTime.UtcNow.ToString("s")+"Z / "+status+" / "+r.Kind+" "+r.To);
    r.History=r.History.Take(30).ToList();
    var clear=Encoding.UTF8.GetBytes(json.Serialize(r));
    var b=ProtectedData.Protect(clear,UpdateEntropy(),DataProtectionScope.CurrentUser);
    var temp=JournalPath+"."+Guid.NewGuid().ToString("N");
    using(var file=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){file.Write(b,0,b.Length);file.Flush(true);}
    Ensure(ProtectedData.Unprotect(File.ReadAllBytes(temp),UpdateEntropy(),DataProtectionScope.CurrentUser).SequenceEqual(clear));
    if(File.Exists(JournalPath)){CompanyStorage.Plain(JournalPath);File.Replace(temp,JournalPath,null);}
    else File.Move(temp,JournalPath);
  }
  object UpdateSummary(){
    try{
      var x=ReadUpdate();
      return new {status=x.Status,kind=x.Kind,version=x.To,model=x.ModelVersion,history=x.History,folder=UpdateFolder};
    }catch{return new {status="Update journal unavailable. Preserve existing files.",folder=UpdateFolder};}
  }
  object SigningAuthority(Map input,Account actor){
    var pin=Get(input,"pin").Trim().ToLowerInvariant();
    if(!Shape(input,"pin","current","revision")||Get(input,"revision")!=state.AdminRevision.ToString()||
       pin!=""&&!Regex.IsMatch(pin,@"\A[0-9a-f]{64}\z")||!ConfirmPass(actor,Get(input,"current")))return Denied();
    try{
      var r=ReadUpdate();
      if(r.Status=="Installing"||r.Status=="Rolling back")return Fail("Recover the pending release first.");
      if(new[]{"Staged","Available"}.Contains(r.Status))SaveUpdate(r,"Cancelled by trust change");
      UpdateStorage();
    }catch{return Fail("Cannot validate the local update journal.");}
    state.ProfileInfo.SigningPin=pin;state.AdminRevision++;Invalidate();
    Save(actor.Name+" / Update trust "+(pin==""?"revoked":"changed / "+pin));return new {ok=true};
  }
  static string ProductFile(string folder,string kind){
    Ensure(kind=="app"||kind=="model");
    // Keep the assembly identity, signed package schema and previous filename valid.
    string path=Path.Combine(folder,"models",ModelFile);
    if(kind=="app"){
      string current=Path.Combine(folder,"Clarion-Hybrid.exe"),legacy=Path.Combine(folder,ReleaseFile);
      Ensure(!(File.Exists(current)&&File.Exists(legacy)));
      path=File.Exists(current)?current:legacy;
    }
    NoLink(Path.GetDirectoryName(path));return path;
  }
  static string AppVersion(string file){
    CompanyStorage.Plain(file);
    var a=System.Reflection.AssemblyName.GetAssemblyName(file);
    Ensure(a.Name=="Clareon-Hybrid");return a.Version.ToString();
  }
  static void ValidateInstalled(string file,string kind,string version,string expected){
    Ensure(FileHash(file)==expected);
    if(kind=="app")Ensure(AppVersion(file)==version);
    else Ensure(Bytes(file)==1396198496&&expected=="57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8");
  }
  static string Pin(byte[] key){
    using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(key)).Replace("-","").ToLowerInvariant();
  }
  // Only four exact, non-executable archive names are read. Never extract an archive path.
  static UpdateRecord VerifyPackage(string zip,string root,string pin,UpdateRecord current,string output){
    Ensure(!String.IsNullOrEmpty(pin));CompanyStorage.Plain(zip);
    Ensure(Bytes(zip)>0&&Bytes(zip)<1500000000L);
    using(var file=File.OpenRead(zip))
    using(var z=new ZipArchive(file,ZipArchiveMode.Read)){
      Ensure(z.Entries.Count==4&&z.Entries.Select(entry=>entry.FullName).OrderBy(s=>s,StringComparer.Ordinal)
        .SequenceEqual(new[]{"manifest.txt","payload.bin","public.blob","signature.bin"}));
      var key=Small(z.GetEntry("public.blob"),2048);
      Ensure(Pin(key)==pin);
      var body=Small(z.GetEntry("manifest.txt"),512);
      using(var rsa=new RSACryptoServiceProvider(2048)){
        rsa.PersistKeyInCsp=false;
        Ensure(key[0]==6);rsa.ImportCspBlob(key);
        Ensure(rsa.PublicOnly&&rsa.KeySize>=2048&&rsa.VerifyData(body,"SHA256",Small(z.GetEntry("signature.bin"),1024)));
      }
      var line=new UTF8Encoding(false,true).GetString(body);
      string[] parts=line.Split('|');
      Ensure(parts.Length==7&&parts[0]=="Clareon-Hybrid-v1"&&parts[1]=="windows-x64"&&Environment.Is64BitOperatingSystem);
      var kind=parts[2];var target=ProductFile(root,kind);
      var from=kind=="app"?AppVersion(target):current.ModelVersion;
      Version next=null;
      Ensure(parts[3]==from&&Version.TryParse(parts[4],out next)&&next.Revision>=0&&next.ToString()==parts[4]&&
        next>Version.Parse(from)&&next.Major==Version.Parse(from).Major);
      var e=z.GetEntry("payload.bin");string digest=parts[6];
      Ensure(e.Length>0&&parts[5]==e.Length.ToString(System.Globalization.CultureInfo.InvariantCulture)&&
        e.Length<=(kind=="app"?64000000L:1396198496L)&&Regex.IsMatch(digest,@"\A[0-9a-f]{64}\z"));
      if(kind=="model")Ensure(e.Length==1396198496L&&digest=="57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8");
      using(var source=e.Open())
      using(var dest=output==null?Stream.Null:(Stream)new FileStream(output,FileMode.CreateNew,FileAccess.Write,FileShare.None))
      using(var hash=SHA256.Create()){
        var chunk=new byte[65536];long n=0;int size;
        while((size=source.Read(chunk,0,chunk.Length))>0){
          n+=size;Ensure(n<=e.Length);hash.TransformBlock(chunk,0,size,chunk,0);dest.Write(chunk,0,size);
        }
        hash.TransformFinalBlock(new byte[0],0,0);
        Ensure(n==e.Length&&BitConverter.ToString(hash.Hash).Replace("-","").ToLowerInvariant()==digest);
        if(dest is FileStream)((FileStream)dest).Flush(true);
      }
      if(output!=null)ValidateInstalled(output,kind,parts[4],digest);
      return new UpdateRecord{Kind=kind,From=from,To=parts[4],Digest=digest,Pin=pin,Before=FileHash(target),Folder=Path.GetFullPath(root),
        History=current.History,ModelVersion=current.ModelVersion};
    }
  }
  object CheckLocal(Map input,Account actor){
    if(!Shape(input,"mode")||!new[]{"check","stage"}.Contains(Get(input,"mode")))return Denied();
    bool stage=Get(input,"mode")=="stage";
    if(String.IsNullOrEmpty(state.ProfileInfo.SigningPin))return Fail("No trusted publisher configured. Remote checks are disabled.");
    try{
      UpdateStorage();var old=ReadUpdate();
      if(old.Status=="Installing"||old.Status=="Rolling back")return Fail("Recover the pending update first.");
      var source=Path.Combine(UpdateFolder,"package.zip");
      if(!File.Exists(source))return Fail("No local package.zip in the Updates folder.");
      Ensure(Bytes(source)>0&&Bytes(source)<1500000000L);
      var pack=FileHash(source);
      if(stage){
        Ensure(old.Status=="Available"&&old.Package==pack&&old.Pin==state.ProfileInfo.SigningPin);
        var copy=Path.Combine(UpdateFolder,"stage-"+Guid.NewGuid().ToString("N")+".zip");
        CopyChecked(source,copy,pack);source=copy;
      }
      var r=VerifyPackage(source,RootFolder,state.ProfileInfo.SigningPin,old,null);
      Ensure(FileHash(source)==pack);
      if(stage)Ensure(old.Digest==r.Digest&&old.Before==r.Before&&old.To==r.To);
      r.ArchiveHash=pack;r.Package=stage?Path.GetFileName(source):pack;
      SaveUpdate(r,stage?"Staged":"Available");
      Save(actor.Name+" / Local release "+r.Status+" / "+r.Kind+" "+r.To);return new {ok=true};
    }catch{
      Save(actor.Name+" / Update rejected");return Fail("Local package unavailable, incompatible or untrusted. Nothing installed.");
    }
  }
  static void RestoreBytes(UpdateRecord r,string target){
    var hash=FileHash(target);
    if(hash==r.Before)return;
    var old=Path.Combine(r.Backup,"original.bin");
    Ensure(FileHash(old)==r.Before);
    var temp=target+"."+Guid.NewGuid().ToString("N")+".restore";
    CopyChecked(old,temp,r.Before);File.Replace(temp,target,null);Ensure(FileHash(target)==r.Before);
  }
  internal string ApplyUpdate(string token,string mode,string expected){
    lock(gate){
      Load();Ensure(AiOwner(token)!=null&&!state.RecoveryHold&&Intact());UpdateStorage();
      var r=ReadUpdate();
      Ensure(r.Folder==Path.GetFullPath(RootFolder)&&r.To==expected);
      string target=ProductFile(RootFolder,r.Kind);
      if(mode=="recover"||mode=="rollback"){
        Ensure(mode=="recover"?r.Status=="Installing"||r.Status=="Rolling back":r.Status=="Installed"&&FileHash(target)==r.Digest);
        NoLink(r.Backup);SaveUpdate(r,"Rolling back");
        RestoreBytes(r,target);
        if(r.Kind=="model")r.ModelVersion=r.From;
        SaveUpdate(r,"Rolled back");return r.Status;
      }
      Ensure(mode=="install"&&r.Status=="Staged"&&state.ProfileInfo.SigningPin==r.Pin&&!String.IsNullOrEmpty(r.Pin));
      Ensure(Regex.IsMatch(r.Package,@"\Astage-[a-f0-9]{32}\.zip\z"));
      var source=Path.Combine(UpdateFolder,r.Package);
      var tempFile=target+"."+Guid.NewGuid().ToString("N")+".pending";
      Ensure(FileHash(source)==r.ArchiveHash);
      try{
      var verified=VerifyPackage(source,RootFolder,r.Pin,r,tempFile);
      Ensure(FileHash(source)==r.ArchiveHash&&verified.Digest==r.Digest&&verified.Kind==r.Kind&&verified.From==r.From&&verified.To==r.To&&verified.Before==r.Before);
      r.Backup=Path.Combine(UpdateFolder,"backup-"+Guid.NewGuid().ToString("N"));
      Directory.CreateDirectory(r.Backup);NoLink(r.Backup);
      CopyChecked(target,Path.Combine(r.Backup,"original.bin"),r.Before);
      CopyChecked(path,Path.Combine(r.Backup,"team.bin"),FileHash(path));
      if(File.Exists(path+".bak"))CopyChecked(path+".bak",Path.Combine(r.Backup,"team.bin.bak"),FileHash(path+".bak"));
      SaveUpdate(r,"Installing");
      try{
        Ensure(FileHash(target)==r.Before&&FileHash(tempFile)==r.Digest);
        File.Replace(tempFile,target,null);
#if UPDATE_TEST
        if(TestInterruption)return "Interrupted";
        if(TestFailure)throw new IOException();
#endif
        ValidateInstalled(target,r.Kind,r.To,r.Digest);
        if(r.Kind=="model")r.ModelVersion=r.To;
        SaveUpdate(r,"Installed");return r.Status;
      }catch{
        RestoreBytes(r,target);if(r.Kind=="model")r.ModelVersion=r.From;
        SaveUpdate(r,"Failed and restored");throw;
      }
      }finally{if(File.Exists(tempFile)){CompanyStorage.Plain(tempFile);File.Delete(tempFile);}}
    }
  }
}
