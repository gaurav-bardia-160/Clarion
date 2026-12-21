using System;
using System.IO;
using System.Threading.Tasks;
using System.Threading;
using System.Web.Script.Serialization;

internal static class GmailFixtures
{
    public static void Main()
    {
        var serializer = new JavaScriptSerializer();
        var message = serializer.Deserialize<Gmail.Message>(@"{""id"":""M220"",""labelIds"":[""Purchasing""],""payload"":{""headers"":[{""name"":""From"",""value"":""Accounts <ops@test.example>""},{""name"":""Subject"",""value"":""RE: QUOTE""}],""parts"":[{""mimeType"":""text/plain"",""body"":{""data"":""SGk"",""size"":2}}]}}");
        var schedule=new Gmail.Settings{Page="held"};
        try{Gmail.QueueState(schedule,true,c=>{throw new IOException();});throw new Exception("Missing storage failure");}catch(IOException){}
        if(schedule.Pending)throw new Exception("Failed save changed queue");
        string savedQueue=null;
        Gmail.QueueState(schedule,true,c=>{savedQueue=serializer.Serialize(c);});
        schedule=serializer.Deserialize<Gmail.Settings>(savedQueue);
        if(schedule.Page!="held" || Gmail.Due(schedule,false,false)||Gmail.Due(schedule,true,true)||!Gmail.Due(schedule,true,false)||
           !Gmail.LinkStatus(schedule,false).Contains("queued"))throw new Exception("Incorrect offline scheduling");
        schedule.Paused=true;if(Gmail.Due(schedule,true,false)||Gmail.LinkStatus(schedule,true)!="Paused")throw new Exception("Paused task started");
        schedule.Paused=false;Gmail.QueueState(schedule,false,c=>{});
        if(Gmail.Due(schedule,true,false)||!Gmail.LinkStatus(schedule,true).Contains("unverified"))throw new Exception("False service status");
        Console.WriteLine("Gmail pending check, failed persistence rollback, restart, offline, pause, reconnect and busy suppression passed.");
        var rules = new Gmail.Settings { Sender = "ops@test.example", Subject = "quote", Label = "Purchasing" };
        if (!Gmail.Matches(rules,message)) throw new Exception("Expected sender was rejected.");
        message.payload.headers[0].value = "ops@test.example <other@test.example>";
        if (Gmail.Matches(rules,message)) throw new Exception("Display name matched instead of sender.");
        message.payload.headers[0].value = "ops@test.example";
        message.labelIds = new[] { "Private" };
        if (Gmail.Matches(rules,message)) throw new Exception("Wrong label accepted.");
        message.labelIds = new[] { "Purchasing" };
        message.payload.headers[1].value = "Other";
        if (Gmail.Matches(rules,message)) throw new Exception("Wrong subject accepted.");
        rules.Sender = "other@domain.example, @test.example";
        rules.Subject = null;
        rules.Thread = message.threadId = "TH-77";
        rules.Recipient = "user@a.example";
        message.payload.headers[1].name = "To";
        message.payload.headers[1].value = "Buyer <user@a.example>, other@b.example";
        rules.After = rules.Before = "1970-01-02";
        message.internalDate = "86400000";
        if (!Gmail.Matches(rules,message)) throw new Exception("Exact domain and date filter failed.");
        message.internalDate = "172800000";
        if (Gmail.Matches(rules,message)) throw new Exception("Date outside the selected range.");
        message.internalDate = "86400001";
        message.payload.headers[0].value = "ops@sub.test.example";
        if (Gmail.Matches(rules,message)) throw new Exception("Unapproved subdomain accepted.");
        message.payload.headers[0].value = "ops@test.example";
        message.threadId = "TH-78";
        if (Gmail.Matches(rules,message)) throw new Exception("Wrong thread accepted.");
        rules.Thread="TH-22, TH-78";
        rules.Recipient="nobody@example.net,user@a.example";
        message.payload.headers[1].name="Cc";
        if(Gmail.Matches(rules,message))throw new Exception("Unapproved Cc");
        rules.IncludeCc=true;
        if(!Gmail.Matches(rules,message))throw new Exception("Selected Cc or thread");
        message.payload.headers[1].value="user@a.example <different@a.example>";
        if(Gmail.Matches(rules,message))throw new Exception("Display name accepted");
        rules.Types="png, pdf";
        var part=new Gmail.Part {mimeType="application/pdf"};
        if(Gmail.AcceptAttachment(rules,part))throw new Exception("Disabled media");
        rules.Attachments=true;
        if(!Gmail.AcceptAttachment(rules,part))throw new Exception("PDF rejected");
        part.mimeType="image/jpeg";
        if(Gmail.AcceptAttachment(rules,part))throw new Exception("Unselected JPEG accepted");
        rules.Query="has:attachment -subject:personal &labelIds=evil";
        rules.Page="expired";rules.Seen.Add("M1");
        int calls=0,stored=0;
        var page=Gmail.Next(rules,q=>{
            if(q.Contains("&labelIds=evil")||!q.Contains("has%3Aattachment"))throw new Exception("Unescaped search");
            if(++calls==1)throw new Gmail.ExpiredPage();
            if(q.Contains("pageToken"))throw new Exception("Stale cursor");
            return System.Threading.Tasks.Task.FromResult(new Gmail.Page());
        },s=>stored++).GetAwaiter().GetResult();
        if(calls!=2||stored!=1||rules.Seen.Count!=1)throw new Exception("Lost progress");
        rules.Page="expired-again";
        try{Gmail.Next(rules,q=>{throw new Gmail.ExpiredPage();},s=>{throw new System.IO.IOException();}).GetAwaiter().GetResult();throw new Exception("Expected checkpoint failure");}
        catch(System.IO.IOException){}
        if(rules.Page!="expired-again")throw new Exception("Unsaved cursor cleared");
        rules.Page="saved";
        try{Gmail.Next(rules,q=>{throw new System.IO.IOException();},s=>stored++).GetAwaiter().GetResult();throw new Exception("Unexpected success");}
        catch(System.IO.IOException){}
        if(rules.Page!="saved"||stored!=1)throw new Exception("Lost pending sync");
        var folder=Path.Combine(Path.GetTempPath(),"Clareon-mail-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        var sync=new Gmail.Settings{Sender="@test.example",Folder=folder,Page="initial"};
        int reads=0,full=0;
        Func<string,Task<Gmail.Page>> list=q=>Task.FromResult(new Gmail.Page{messages=new[]{new Gmail.Message{id="M220"},new Gmail.Message{id="M220"},new Gmail.Message{id="other"}},nextPageToken="next"});
        Func<string,Task<Gmail.Message>> fetch=q=>{
          reads++;
          var copy=serializer.Deserialize<Gmail.Message>(serializer.Serialize(message));
          if(q.StartsWith("/other")){copy.id="other";copy.payload.headers[0].value="outsider@other.example";}
          if(q.Contains("format=full"))full++;
          return Task.FromResult(copy);
        };
        Func<Action<Gmail.Settings>,int> collect=store=>Gmail.CollectPage(sync,CancellationToken.None,list,fetch,q=>{throw new Exception("Unapproved attachment request");},store).GetAwaiter().GetResult();
        try{collect(s=>{throw new IOException();});throw new Exception("Expected interrupted checkpoint");}catch(IOException){}
        if(sync.Seen.Count!=0||sync.Page!="initial")throw new Exception("Failed checkpoint advanced state");
        var target=Path.Combine(folder,"gmail-M220.clareon-mail.json");
        if(!File.Exists(target)||collect(s=>{})!=0||sync.Seen.Count!=1||sync.Page!="next")throw new Exception("Failed interrupted replay");
        int prior=reads;
        if(collect(s=>{})!=0||reads!=prior+1||full!=2)throw new Exception("Previously saved body retrieved twice or unrelated body read");
        sync.Paused=true;collect(s=>{});if(reads!=prior+1)throw new Exception("Read while paused");
        sync.Paused=false;sync.Seen.Clear();
        File.WriteAllText(target,"different package");
        try{collect(s=>{});throw new Exception("Conflicting file accepted");}catch(IOException){}
        if(File.ReadAllText(target)!="different package"||sync.Seen.Count!=0)throw new Exception("Existing file lost");
        if(Gmail.Cadence(2)!=5||Gmail.Cadence(13)!=13||Gmail.Cadence(2000)!=1440)throw new Exception("Cadence");
        foreach(int code in new[]{400,401,403}){
            try{Gmail.CheckGrant(code,true);throw new Exception("Grant denial ignored");}catch(Gmail.GrantExpired){}
        }
        Gmail.CheckGrant(200,true);
        var mail=new Gmail.Settings{Folder=folder,Sender="@test.example",Types="pdf",Attachments=true};
        message.id="M221";
        message.payload.parts=new[]{new Gmail.Part{filename="approved.pdf",mimeType="application/pdf",body=new Gmail.Body{size=5,attachmentId="p1"}}};
        int parts=0;
        Func<Task<int>> run=()=>Gmail.CollectPage(mail,CancellationToken.None,
          q=>Task.FromResult(new Gmail.Page{messages=new[]{new Gmail.Message{id="M221"}}}),
          q=>Task.FromResult(serializer.Deserialize<Gmail.Message>(serializer.Serialize(message))),
          q=>{if(q!="/M221/attachments/p1")throw new Exception("Wrong scope");parts++;if(parts==1)throw new Gmail.GrantExpired();
            return Task.FromResult(new Gmail.Body{size=5,data="JVBERi0="});},s=>{});
        try{run().GetAwaiter().GetResult();throw new Exception("Revoked");}catch(Gmail.GrantExpired){}
        if(mail.Seen.Count!=0||File.Exists(Path.Combine(folder,"gmail-M221.clareon-mail.json")))throw new Exception("Revocation advanced mail");
        if(run().GetAwaiter().GetResult()!=1||run().GetAwaiter().GetResult()!=0||parts!=2)throw new Exception("Attachment replay");
        Console.WriteLine("Cadence, revoked attachment, reconnect and repeated delivery passed.");
        Console.WriteLine("Passed local read-only Gmail page replay, crash before cursor commit, paused state, metadata exclusion and package collision.");
        Console.WriteLine("Passed selected threads, explicit Cc, recipient lists, MIME limits, encoded search, restart after expired cursor and interrupted synchronisation.");
        Console.WriteLine("Passed native Gmail metadata selection, label, display name and subject tests.");
    }
}
