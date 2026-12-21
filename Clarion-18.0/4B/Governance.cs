using System;
using System.Collections.Generic;
using System.Linq;
using System.Globalization;
using Map=System.Collections.Generic.Dictionary<string,object>;

// A held change cannot update the workspace until a separate Manager signs the
// precise proposal and the original Owner confirms while both sessions are live.
internal sealed partial class Company {
  sealed class Proposal {
    public string Owner,Reviewer,Required,Body,Digest,Summary;
    public int Revision;
    public DateTime Until;
  }
  Proposal proposal;
  static object Value(Map row,string key){object value;return row!=null && row.TryGetValue(key,out value)?value:null;}
  string FieldJson(Map row,string key){return json.Serialize(Value(row,key));}
  static bool ExpiredDate(string date){
    DateTime parsed;
    return !DateTime.TryParseExact(date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out parsed)||parsed.Date<DateTime.Today;
  }
  static bool Whole(Map map,string key,long min,long max){
    var raw=Value(map,key);
    if(!(raw is int || raw is long))return false;
    long n=Convert.ToInt64(raw);
    return n>=min && n<=max;
  }
  static string SupplierIdentity(string value){
    string name=System.Text.RegularExpressions.Regex.Replace(value.Normalize(System.Text.NormalizationForm.FormKD).ToLowerInvariant(),@"[\u0300-\u036f]","");
    name=System.Text.RegularExpressions.Regex.Replace(name,@"[^a-z0-9]+"," ");
    return System.Text.RegularExpressions.Regex.Replace(name,@"\b(private|pvt|limited|ltd|llc|llp|inc|incorporated)\b","").Replace(" ","");
  }
  static bool ValidInvoiceRule(Map rule){
    DateTime date;
    return rule!=null && !rule.Keys.Except(new[]{"id","cents","currency","effective","manager","author","approvedBy","at"}).Any() &&
      new[]{"author","approvedBy","manager","effective","currency"}.All(k=>Value(rule,k) is string) && Whole(rule,"cents",1,9007199254740991L) &&
      new[]{"INR","USD","EUR","GBP"}.Contains(Get(rule,"currency")) &&
      DateTime.TryParseExact(Get(rule,"effective"),"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out date) &&
      new[]{"author","approvedBy","manager"}.All(k=>Get(rule,k).Trim()!=""&&Get(rule,k).Length<=80) &&
      !String.Equals(Get(rule,"author").Trim(),Get(rule,"approvedBy").Trim(),StringComparison.OrdinalIgnoreCase);
  }
  static bool ValidRules(Map rules){
    if(rules==null||rules.Keys.Except(new[]{"billingEvidence","authorised","supplierReview","priceLock","acknowledge","reviewStart","reviewEnd","outgoing","adjustments","quality","blocked","maxPurchase","delivery","terms","plans","revision","grace","units","limit","currency","manager","substitute","author","note","confirm","trade","quotes","at"}).Any())return false;
    if(rules.ContainsKey("billingEvidence")&&!new[]{"optional","confirmed","received"}.Contains(Get(rules,"billingEvidence")))return false;
    if(new[]{"author","note","manager","substitute","currency","reviewStart","reviewEnd","at"}.Any(k=>rules.ContainsKey(k)&&(!(rules[k] is string)||Get(rules,k).Length>(k=="note"?1000:150))))return false;
    if(!Whole(rules,"revision",1,Int32.MaxValue)||Get(rules,"author").Trim()==""||Get(rules,"note").Trim()=="")return false;
    string start=Get(rules,"reviewStart"),end=Get(rules,"reviewEnd");
    DateTime parsed;
    foreach(var date in new[]{start,end})if(date!="" && !DateTime.TryParseExact(date,"yyyy-MM-dd",CultureInfo.InvariantCulture,DateTimeStyles.None,out parsed))return false;
    if(end!="" && String.CompareOrdinal(start,end)>0)return false;
    var manager=Get(rules,"manager").Trim();
    foreach(var field in new[]{"units","maxPurchase","limit"})if(Value(rules,field)!=null&&!Whole(rules,field,1,9007199254740991L))return false;
    if(Value(rules,"limit")!=null && (manager==""||!new[]{"INR","USD","EUR","GBP"}.Contains(Get(rules,"currency"))))return false;
    if(rules.ContainsKey("grace")&&!Whole(rules,"grace",0,90))return false;
    var alternate=Get(rules,"substitute").Trim();
    if(alternate!="" && (manager=="" || String.Equals(alternate,manager,StringComparison.OrdinalIgnoreCase)))return false;
    foreach(var key in new[]{"supplierReview","outgoing","adjustments","quality","priceLock","acknowledge","terms","delivery","quotes","plans","trade","confirm"}){
      if(rules.ContainsKey(key) && !(rules[key] is bool))return false;
      if(new[]{"supplierReview","outgoing","adjustments","quality"}.Contains(key) && Equals(Value(rules,key),true) && manager=="")return false;
    }
    var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
    foreach(var key in new[]{"blocked","authorised"}){
      if(!rules.ContainsKey(key))continue;
      var list=rules[key] as object[];
      if(list==null || list.Length>100)return false;
      foreach(var item in list){
        var name=item as string;
        if(String.IsNullOrWhiteSpace(name)||name.Length>150||SupplierIdentity(name)==""||!names.Add(SupplierIdentity(name)))return false;
      }
    }
    return true;
  }
  object StageGovernance(Map next,string raw,string token){
    var old=state.Data==null?new Map():(Map)json.DeserializeObject(state.Data);
    var fields=new[]{"operatingRules","operatingHistory","invoicePolicy","invoicePolicyHistory"};
    bool policies=fields.Any(k=>FieldJson(old,k)!=FieldJson(next,k));
    var prior=Rows(old,"resolutions").ToArray();
    var updated=Rows(next,"resolutions").ToArray();
    if(prior.Length>updated.Length || json.Serialize(prior)!=json.Serialize(updated.Take(prior.Length).ToArray()))
      return Fail("Preserve the existing investigation history.");
    var exceptions=updated.Skip(prior.Length).Where(r=>Get(r,"stage")=="Authorised exception").ToArray();
    if(Value(next,"resolutions")!=null && (!(next["resolutions"] is object[]) || ((object[])next["resolutions"]).Length!=updated.Length))return Fail("Check investigation history.");
    if(exceptions.Length>0 && (state.Data==null || updated.Length!=prior.Length+1 || policies))
      return Fail("Submit one exception separately against existing records and an approved policy.");
    var scope=new[]{"documents","documentSettings","seller","deliveryProofs"};
    bool documents=scope.Any(k=>FieldJson(old,k)!=FieldJson(next,k));
    if(documents&&SignedRestore(raw,token)&&!policies&&exceptions.Length==0)return null;
    if(documents&&!policies&&exceptions.Length==0){
      var previousDocs=new HashSet<string>(Rows(old,"documents").Select(r=>json.Serialize(r)));
      var proposedDocs=new HashSet<string>(Rows(next,"documents").Select(r=>json.Serialize(r)));
      var summaryData=json.Serialize(new {
        kind="Document or customer delivery evidence",priorRevision=state.Revision,
        changes=scope.Where(k=>FieldJson(old,k)!=FieldJson(next,k)).ToArray(),
        documents=Rows(next,"documents").Where(d=>!previousDocs.Contains(json.Serialize(d))).ToArray(),
        removed=Rows(old,"documents").Where(d=>!proposedDocs.Contains(json.Serialize(d))).ToArray(),
        settings=FieldJson(old,"documentSettings")==FieldJson(next,"documentSettings")?null:Value(next,"documentSettings"),
        seller=FieldJson(old,"seller")==FieldJson(next,"seller")?null:Value(next,"seller"),
        proof=Rows(next,"deliveryProofs").Skip(Rows(old,"deliveryProofs").Count()).ToArray(),
        relatedChanges=old.Keys.Union(next.Keys).Except(scope).Where(k=>FieldJson(old,k)!=FieldJson(next,k)).ToArray()
      });
      if(summaryData.Length>64000)return Fail("Split the document review into smaller changes.");
      proposal=new Proposal{Owner=token,Required="",Revision=state.Revision,Body=raw,
        Digest=HybridProvider.Hash(state.Vault+"|"+state.Revision+"|"+raw),Summary=summaryData,Until=DateTime.UtcNow.AddMinutes(10)};
      Save("Held document change / "+proposal.Digest);
      return Fail("Held for independent review. A Manager must inspect and sign the exact change in Company before owner confirmation.");
    }
    if(!policies && exceptions.Length==0)return null;
    var rules=Value(next,"operatingRules") as Map;
    if(FieldJson(old,"operatingRules")!=FieldJson(next,"operatingRules") && !ValidRules(rules))
      return Fail("Check conflicting suppliers, reviewers and effective dates.");
    if(FieldJson(old,"invoicePolicy")!=FieldJson(next,"invoicePolicy") && !ValidInvoiceRule(Value(next,"invoicePolicy") as Map))
      return Fail("Check invoice threshold, currency, date and independent reviewers.");
    foreach(var history in new[]{"operatingHistory","invoicePolicyHistory"}){
      if(!next.ContainsKey(history))continue;
      var list=Value(next,history) as object[];
      if(list==null||list.Length!=Rows(next,history).Count())return Fail("Invalid policy history.");
      bool operating=history=="operatingHistory";
      var changes=Rows(next,history).ToArray();
      var dates=new Dictionary<string,string>();
      for(int i=0;i<changes.Length;i++){
        var item=changes[i];
        if(operating){
          if(!ValidRules(item)||Get(item,"revision")!=(i+1).ToString())return Fail("Invalid operating policy history.");
        }else{
          if(!ValidInvoiceRule(item))return Fail("Invalid invoice threshold history.");
          string c=Get(item,"currency"),d=Get(item,"effective");
          if(dates.ContainsKey(c)&&String.CompareOrdinal(dates[c],d)>=0)return Fail("Conflicting effective date in invoice history.");
          dates[c]=d;
        }
      }
      var current=operating?"operatingRules":"invoicePolicy";
      if(json.Serialize(changes.LastOrDefault())!=FieldJson(next,current))return Fail("Policy history does not match the current policy.");
    }
    bool initial=state.Data==null;
    if(initial&&(rules!=null&&!next.ContainsKey("operatingHistory")||Value(next,"invoicePolicy")!=null&&!next.ContainsKey("invoicePolicyHistory")))return Fail("Include the complete policy history.");
    if(!initial){
      var permitted=policies?fields.Concat(new[]{"invoicePolicyDraft"}).ToArray():new[]{"resolutions"};
      if(old.Keys.Union(next.Keys).Except(permitted).Any(k=>FieldJson(old,k)!=FieldJson(next,k)))
        return Fail("Review the policy or exception separately from other changes.");
      foreach(string pair in new[]{"operating","invoicePolicy"}){
        string key=pair=="operating"?"operatingRules":pair,history=pair+"History";
        if(FieldJson(old,key)==FieldJson(next,key)&&FieldJson(old,history)==FieldJson(next,history))continue;
        var before=Rows(old,history).ToArray();var after=Rows(next,history).ToArray();
        if(after.Length!=before.Length+1 || json.Serialize(before)!=json.Serialize(after.Take(before.Length).ToArray()) ||
           json.Serialize(after.Last())!=FieldJson(next,key))return Fail("Append one reviewed policy version and preserve earlier policies.");
        if(key=="operatingRules"){
          int rev;
          if(!int.TryParse(Get(rules,"revision"),out rev) || rev!=after.Length ||
             Get(rules,"note").Trim()=="" || Get(rules,"author").Trim()=="")return Fail("Check the operating policy revision and evidence.");
        }else if(before.Any(p=>Get(p,"currency")==Get(after.Last(),"currency") && String.CompareOrdinal(Get(p,"effective"),Get(after.Last(),"effective"))>=0))
          return Fail("A policy for this currency already covers that effective date or a later date.");
      }
    }
    var required=Get(rules,"manager").Trim().ToLowerInvariant();
    if(exceptions.Length>0 && !initial){
      var ids=Value(exceptions[0],"ids") as object[];
      var revisions=Rows(next,"records").ToDictionary(r=>Get(r,"id"),r=>Value(r,"revision"));
      string expectedBasis=ids==null?null:json.Serialize(ids.Where(id=>id is string && revisions.ContainsKey((string)id)).Select(id=>new object[]{id,revisions[(string)id]}).ToArray());
      if(ids==null || ids.Length==0 || ids.Any(id=>!(id is string)||!revisions.ContainsKey((string)id)) ||
         ids.Distinct().Count()!=ids.Length || Get(exceptions[0],"id")=="" ||
         Get(exceptions[0],"basis")!=expectedBasis)
        return Fail("Review the current records for this exception.");
      if(exceptions.Length!=1 || required=="" || Get(exceptions[0],"author").ToLowerInvariant()!=required ||
         Get(exceptions[0],"policy")!=Get(rules,"revision") || ExpiredDate(Get(exceptions[0],"until")) ||
         Get(exceptions[0],"note").Trim()=="" || Get(exceptions[0],"signature")=="")
        return Fail("Check the named Manager, policy, evidence and exception expiry.");
    }
    var summary=json.Serialize(new {initial,documents=documents?Rows(next,"documents").ToArray():null,operating=rules,invoice=Value(next,"invoicePolicy"),exceptions});
    if(summary.Length>64000)return Fail("Split this proposal into smaller changes.");
    proposal=new Proposal{Owner=token,Required=initial||exceptions.Length==0?"":required,Revision=state.Revision,Body=raw,
      Digest=HybridProvider.Hash(state.Vault+"|"+state.Revision+"|"+raw),Summary=summary,Until=DateTime.UtcNow.AddMinutes(10)};
    Save("Held protected change / "+proposal.Digest);
    return Fail("Held for independent review. Open Company. A Manager with a changed passphrase signs the pending proposal in a separate session. Then refresh and confirm as owner within ten minutes.");
  }
  object Governance(Map input,Account user,string token){
    bool owner=user.Role=="Owner";
    if(!owner && (user.Role!="Manager" || !user.PersonalPassword))return Denied();
    var p=proposal;
    if(p!=null && (p.Until<=DateTime.UtcNow || p.Revision!=state.Revision || !sessions.ContainsKey(p.Owner)))proposal=p=null;
    bool visible=p!=null && (owner?p.Owner==token:p.Required==""||p.Required==user.Name);
    if(Get(input,"op")=="govern-view"){
      if(!visible)return new {pending=false};
      return new {pending=true,summary=p.Summary,digest=p.Digest,expires=p.Until.ToString("o"),
        signed=p.Reviewer!=null && sessions.ContainsKey(p.Reviewer)?sessions[p.Reviewer].Name:""};
    }
    if(!visible || !Shape(input,"digest") || Get(input,"digest")!=p.Digest)return Denied();
    if(Get(input,"op")=="govern-reject"){proposal=null;Save(user.Name+" / Declined change / "+p.Digest);return new {ok=true};}
    if(!owner && Get(input,"op")=="govern-sign" && p.Reviewer==null){
      p.Reviewer=token;Save(user.Name+" / Signed protected change / "+p.Digest);return new {ok=true};
    }
    if(!owner || Get(input,"op")!="govern-apply" || p.Reviewer==null || !sessions.ContainsKey(p.Reviewer) ||
       !state.Accounts.Any(a=>a.Name==sessions[p.Reviewer].Name && !a.Disabled && a.Role=="Manager" && a.PersonalPassword) ||
       p.Digest!=HybridProvider.Hash(state.Vault+"|"+state.Revision+"|"+p.Body))return Denied();
    var next=json.DeserializeObject(p.Body) as Map;
    if(!ValidCashChange(next) && !SignedRestore(p.Body,token))return Denied();
    if(!SignedRestore(p.Body,token)&&(CheckIssuedInvoices(next)!=null||CheckChanges(next)!=null))return Denied();
    if(p.Required!="" && ExpiredDate(Get(Rows(next,"resolutions").Last(),"until")))return Denied();
    state.Data=p.Body;state.Revision++;Invalidate();
    Save(user.Name+" / Confirmed change with "+sessions[p.Reviewer].Name+" / "+p.Digest);
    return new {ok=true,revision=state.Revision};
  }
}
