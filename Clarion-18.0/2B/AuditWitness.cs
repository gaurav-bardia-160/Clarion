// Independent offline auditor tool. Never linked into the launcher.
using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Collections.Generic;
class AuditWitness {
  static readonly UTF8Encoding Utf=new UTF8Encoding(false,true);
  static string Hash(string text){
    using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(Utf.GetBytes(text))).Replace("-","").ToLowerInvariant();
  }
  static void Check(bool ok){if(!ok)throw new InvalidDataException("Receipt chain or expected checkpoint does not match.");}
  static string Public(RSACryptoServiceProvider signer){return Convert.ToBase64String(signer.ExportCspBlob(false));}
  static string Body(string company,long index,string previous,string commitment){
    return String.Join("|","Clareon-witness-v1",company,index.ToString(System.Globalization.CultureInfo.InvariantCulture),previous,commitment);
  }
  static string Next(RSACryptoServiceProvider signer,string company,long index,string previous,string commitment){
    var body=Body(company,index,previous,commitment);
    return body+"|"+Convert.ToBase64String(signer.SignData(Utf.GetBytes(body),"SHA256"));
  }
  static string Verify(string pub,string pin,string company,IList<string> rows,int expected,string checkpoint){
    Check(Hash(pub)==pin&&expected>=0&&rows.Count==expected);
    using(var rsa=new RSACryptoServiceProvider(2048)){
      rsa.PersistKeyInCsp=false;
      rsa.ImportCspBlob(Convert.FromBase64String(pub));Check(rsa.PublicOnly&&rsa.KeySize>=2048);
      string previous="start";
      for(int i=0;i<rows.Count;i++){
        string[] cols=rows[i].Split('|');
        Check(cols.Length==6&&Regex.IsMatch(cols[4],@"\A[a-f0-9]{64}\z"));
        string body=Body(company,i+1,previous,cols[4]);
        Check(rows[i]==body+"|"+cols[5]&&rsa.VerifyData(Utf.GetBytes(body),"SHA256",Convert.FromBase64String(cols[5])));
        previous=Hash(rows[i]);
      }
      Check(previous==checkpoint);
      return previous;
    }
  }
  static void Reject(Action action){
    try{action();}catch(InvalidDataException){return;}throw new Exception("Denial required");
  }
  static void Test(){
    using(var rsa=new RSACryptoServiceProvider(2048)){
      rsa.PersistKeyInCsp=false;
      string pub=Public(rsa),pin=Hash(pub),company=Hash("pilot");
      string a=Next(rsa,company,1,"start",Hash("one")),b=Next(rsa,company,2,Hash(a),Hash("two"));
      var lines=new[]{a,b};
      Verify(pub,pin,company,lines,2,Hash(b));
      Reject(()=>Verify(pub,pin,company,new[]{a},2,Hash(b)));
      Reject(()=>Verify(pub,pin,company,new[]{a,b.Replace(Hash("two"),Hash("other"))},2,Hash(b)));
      Reject(()=>Verify(pub,pin,company,new[]{b,a},2,Hash(b)));
      Reject(()=>Verify(pub,Hash("other key"),company,lines,2,Hash(b)));
      Reject(()=>Verify(pub,pin,Hash("other vault"),lines,2,Hash(b)));
      Reject(()=>Verify(pub,pin,company,lines,2,Hash(a)));
      Console.WriteLine("Two ephemeral test signatures verified. Truncation, forged digest, reorder, wrong key pin, vault and checkpoint rejected.");
    }
  }
  static RSACryptoServiceProvider Open(string company,bool existing){
    var p=new CspParameters(24){KeyContainerName="ClareonAudit-"+company,Flags=CspProviderFlags.UseNonExportableKey};
    if(existing)p.Flags|=CspProviderFlags.UseExistingKey;
    return new RSACryptoServiceProvider(2048,p);
  }
  static int Main(string[] args){
    try{
      if(args.Length==1&&args[0]=="test"){Test();return 0;}
      Check(args.Length==2||args.Length==5);
      var raw=File.ReadAllBytes(args[1]);Check(raw.Length<2048);
      var body=Utf.GetString(raw);
      var match=Regex.Match(body,@"\A\{""version"":1,""company"":""([0-9a-f]{64})"",""revision"":\d+,""policy"":\d+,""history"":""[0-9a-f]{64}"",""activity"":""[0-9a-f]{64}"",""audit"":""[0-9a-f]{64}"",""attempts"":\d+\}\z");
      Check(match.Success);
      string company=match.Groups[1].Value,ledger=company+".receipts",key=company+".public";
      if(args[0]=="init"&&args.Length==2){
        Check(!File.Exists(key)&&!File.Exists(ledger));
        using(var rsa=Open(company,false)){
          var value=Public(rsa);File.WriteAllText(key,value,Utf);
          Console.WriteLine("Keep independently: "+company+" "+Hash(value)+" 0 start");return 0;
        }
      }
      Check(args.Length==5);
      var pub=File.ReadAllText(key,Utf);
      using(var file=new FileStream(ledger,args[0]=="sign"?FileMode.OpenOrCreate:FileMode.Open,args[0]=="sign"?FileAccess.ReadWrite:FileAccess.Read,FileShare.None)){
        var rows=new List<string>();
        using(var reader=new StreamReader(file,Utf,false,4096,true)){
          string line;while((line=reader.ReadLine())!=null)rows.Add(line);
        }
        var last=Verify(pub,args[2],company,rows,Int32.Parse(args[3]),args[4]);
        if(args[0]=="verify"){
          Check(rows.Count>0&&rows.Last().Split('|')[4]==Hash(body));Console.WriteLine("Latest commitment matches.");return 0;
        }
        Check(args[0]=="sign");
        using(var signer=Open(company,true)){
          Check(pub==Public(signer));
          var row=Next(signer,company,rows.Count+1,last,Hash(body));byte[] bytes=Utf.GetBytes(row+"\n");
          file.Seek(0,SeekOrigin.End);file.Write(bytes,0,bytes.Length);file.Flush(true);
          Console.WriteLine("Keep independently: "+company+" "+args[2]+" "+(rows.Count+1)+" "+Hash(row));return 0;
        }
      }
    }catch(Exception e){Console.Error.WriteLine("Audit witness stopped: "+e.Message);return 1;}
  }
}
