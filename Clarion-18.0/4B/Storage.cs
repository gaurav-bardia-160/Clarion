using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Security.Cryptography;
using System.Security.AccessControl;
using System.Security.Principal;

// A profile is always a direct child of this Windows account's local Clareon directory.
// No network drives, symlinks, arbitrary destinations or separate database copies.
internal static class CompanyStorage {
  internal static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Clareon");
  internal static void Plain(string path){
    if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException("Choose a local folder without links.");
  }
  static string Folder(string root,string name){
    if(!System.Text.RegularExpressions.Regex.IsMatch(name??"",@"\A(?:Company|Company-[a-zA-Z0-9][a-zA-Z0-9_-]{0,39})\z"))
      throw new InvalidDataException("Use 1 to 40 letters, digits, underscores or hyphens, starting with a letter or number.");
    return Path.Combine(root,name);
  }
  internal static void Private(string path){
    var user=WindowsIdentity.GetCurrent().User;
    var acl=new DirectorySecurity();
    acl.SetOwner(user);
    acl.SetAccessRuleProtection(true,false);
    foreach(var sid in new[]{user,new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null)})
      acl.AddAccessRule(new FileSystemAccessRule(sid,FileSystemRights.FullControl,InheritanceFlags.ObjectInherit|InheritanceFlags.ContainerInherit,PropagationFlags.None,AccessControlType.Allow));
    var info=new DirectoryInfo(path);
    if(!info.Exists)info.Create(acl);
    Plain(path);
    info.SetAccessControl(acl);
    var actual=info.GetAccessControl();
    if(!actual.AreAccessRulesProtected||actual.GetAccessRules(true,true,typeof(SecurityIdentifier)).Cast<FileSystemAccessRule>()
      .Any(r=>!r.IdentityReference.Equals(user)&&!r.IdentityReference.Equals(new SecurityIdentifier(WellKnownSidType.LocalSystemSid,null))))
      throw new UnauthorizedAccessException("Private company folder permissions required.");
  }
  static string Unseal(string path){
    Plain(path);
    return Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(path),null,DataProtectionScope.CurrentUser));
  }
  internal static string Resolve(string root){
    if(!Directory.Exists(root))return Folder(root,"Company");
    Plain(root);
    var marker=Path.Combine(root,"company.location");
    var journal=marker+".pending";
    var name=File.Exists(marker)?Unseal(marker):"Company";
    var active=Folder(root,name);
    if(File.Exists(journal)){
      var pair=Unseal(journal).Split('|');
      if(pair.Length!=2||!(name==pair[0]||name==pair[1]))throw new InvalidDataException("Check the company migration journal.");
      var before=Folder(root,pair[0]);var after=Folder(root,pair[1]);
      if(Directory.Exists(before)==Directory.Exists(after))throw new IOException("Ambiguous company migration. Preserve both locations for review.");
      if(!Directory.Exists(active)){
        var other=name==pair[0]?after:before;
        Plain(other);
        Directory.Move(other,active);
      }
      File.Delete(journal);
    }
    if(File.Exists(marker)&&!Directory.Exists(active))throw new IOException("The selected company folder is unavailable. Restore it before continuing.");
    if(Directory.Exists(active))Plain(active);
    return active;
  }
  internal static string Select(string root,string suffix,Action verify){
    Directory.CreateDirectory(root);
    var source=Resolve(root);
    var name=suffix==""?"Company":"Company-"+suffix;
    var target=Folder(root,name);
    if(String.Equals(source,target,StringComparison.OrdinalIgnoreCase))return source;
    if(Directory.Exists(target)||File.Exists(target))throw new IOException("Choose a new, unused company folder.");
    Private(source);
    var file=Path.Combine(source,"team.bin");
    if(File.Exists(file)){
      Plain(file);
      var plain=ProtectedData.Unprotect(File.ReadAllBytes(file),null,DataProtectionScope.CurrentUser);
      if(plain.Length==0)throw new InvalidDataException("Empty protected workspace.");
    }else if(File.Exists(file+".bak")||File.Exists(file+".new"))throw new IOException("Resolve the interrupted save before moving.");
    foreach(var entry in Directory.EnumerateFileSystemEntries(source)){
      Plain(entry);
      if(Directory.Exists(entry)){
        if(Path.GetFileName(entry)!="Incoming")throw new IOException("Unexpected company subfolder.");
        foreach(var child in Directory.EnumerateFileSystemEntries(entry)){
          Plain(child);
          if(Directory.Exists(child))throw new IOException("Unexpected inbox subfolder.");
        }
      }
    }
    var marker=Path.Combine(root,"company.location");
    var journal=marker+".pending";
    var temp=marker+".new";
    Write(temp,name);
    Write(journal,Path.GetFileName(source)+"|"+name);
    try{
      Directory.Move(source,target);
      Plain(target);
      verify();
      if(File.Exists(marker))File.Replace(temp,marker,null);else File.Move(temp,marker);
    }catch{
      Resolve(root);
      throw;
    }
    return Resolve(root);
  }
  static void Write(string path,string value){
    if(File.Exists(path)){Plain(path);File.Delete(path);}
    var data=ProtectedData.Protect(Encoding.UTF8.GetBytes(value),null,DataProtectionScope.CurrentUser);
    using(var stream=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
      stream.Write(data,0,data.Length);stream.Flush(true);
    }
    if(Unseal(path)!=value)throw new IOException("Folder selection could not be verified.");
  }
}
