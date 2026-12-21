using System;
using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;

static class ReleaseCheck {
  static string Digest(byte[] data) {
    using(var sha=SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(data)).Replace("-","");
  }
  static void Main(string[] args){
    string exe=Path.GetFullPath(args[0]);
    string dist=Path.GetFullPath(args[1]).TrimEnd('\\')+"\\";
    var assembly=Assembly.LoadFile(exe);
    bool witness=args.Length==4&&args[3]=="witness";
    int assets=0;
    bool updater=args.Length==4&&args[3]=="updater";
    if(updater){
      if(assembly.GetName().Version.ToString()!="18.0.0.0"||assembly.GetName().Name!="Clarion-Update"||assembly.GetType("UpdateConsole")==null||assembly.GetManifestResourceNames().Length!=0)throw new InvalidDataException("Unexpected update tool");
    }else if(witness){
      if(assembly.GetName().Name!="AuditWitness"||assembly.GetType("AuditWitness")==null)throw new InvalidDataException("Unexpected auditor tool");
    }else{
    if(assembly.GetName().Name!="Clareon-Hybrid")throw new InvalidDataException("Unexpected launcher");
    if(assembly.GetName().Version.ToString()!="18.0.0.0")throw new InvalidDataException("Unexpected assembly version");
    var files=Directory.GetFiles(dist,"*",SearchOption.AllDirectories).ToDictionary(p=>p.Substring(dist.Length).Replace('\\','/'));
    assets=files.Count;
    using(var zip=new ZipArchive(assembly.GetManifestResourceStream("ClareonAssets.zip"),ZipArchiveMode.Read)){
      foreach(var e in zip.Entries){
        if(e.Name=="")continue;
        var key=e.FullName.Replace('\\','/');
        if(!files.ContainsKey(key))throw new InvalidDataException(key);
        using(var s=e.Open())using(var data=new MemoryStream()){
          s.CopyTo(data);
          if(!data.ToArray().SequenceEqual(File.ReadAllBytes(files[key])))throw new InvalidDataException(key);
        }
        files.Remove(key);
      }
    }
    if(files.Count!=0)throw new InvalidDataException("Missing assets");
    }
    var flags=BindingFlags.DeclaredOnly|BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.Static;
    var lines=new SortedDictionary<int,string>();
    foreach(var t in assembly.GetTypes()){
      foreach(var m in t.GetMethods(flags).Cast<MethodBase>().Concat(t.GetConstructors(flags))){
        var body=m.GetMethodBody();
        if(body==null)continue;
        lines.Add(m.MetadataToken,m.MetadataToken+" "+t.FullName+"."+m.Name+" "+Digest(body.GetILAsByteArray()));
      }
    }
    if(lines.Count<(witness?9:updater?100:1000))throw new InvalidDataException("Incomplete assembly");
    File.WriteAllLines(args[2],lines.Values);
    Console.WriteLine(assembly.GetName().Name+" "+assembly.GetName().Version+" / "+assets+" embedded files matched / "+lines.Count+" method bodies");
  }
}
