using System;
using System.Threading;
using System.Text;
using System.Collections.Generic;
using System.Web.Script.Serialization;

[assembly:System.Reflection.AssemblyVersion("18.0.0.0")]
internal static class UpdateConsole {
  static string Secret(){
    if(Console.IsInputRedirected)throw new InvalidOperationException();
    var pass=new StringBuilder();
    while(true){
      var key=Console.ReadKey(true);
      if(key.Key==ConsoleKey.Enter){Console.WriteLine();return pass.ToString();}
      if(key.Key==ConsoleKey.Backspace){if(pass.Length>0)pass.Length--;continue;}
      if(!Char.IsControl(key.KeyChar)&&pass.Length<256)pass.Append(key.KeyChar);
    }
  }
  static int Main(string[] args){
    if(args.Length!=2||!(args[0]=="install"||args[0]=="rollback"||args[0]=="recover")){
      Console.WriteLine("Quit Clarion first. Use Clarion-Update.exe install|rollback|recover VERSION with the exact version from Company.");return 2;}
    try{
      bool single;
      using(var mutex=new Mutex(true,@"Local\RelayOperationsOffline",out single)){
        if(!single){Console.Error.WriteLine("Quit Clarion in the tray before continuing.");return 2;}
        Console.Write("Company owner ID: ");string name=Console.ReadLine();
        Console.Write("Owner passphrase (hidden): ");string password=Secret();
        using(var c=new Company(47864,false)){
          var j=new JavaScriptSerializer();
          var result=(Dictionary<string,object>)j.DeserializeObject(c.Handle(j.Serialize(new {op="login",name,password}),""));
          if(!result.ContainsKey("token")||(string)result["role"]!="Owner")throw new InvalidOperationException();
          Console.WriteLine(c.ApplyUpdate((string)result["token"],args[0],args[1]));
        }
      }
      return 0;
    }catch{Console.Error.WriteLine("Update stopped. Check the owner, version, trust and available disk space. If installation was interrupted, run recover with the same version.");return 1;}
  }
}
