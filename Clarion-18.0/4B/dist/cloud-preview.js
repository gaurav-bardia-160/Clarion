(() => {
  'use strict';
  const modes=['Strict Local','Maximum Privacy','Approval Required','Controlled Hybrid'];
  const aliases=new Set(['supplier','customer','invoiceId','orderId','quoteId','receiptId','paymentId','sku']);
  const caps={timeoutMS:5000,maxRequests:1,maxInputBytes:2048,maxOutputBytes:160};
  // The only transport exposed here is an in-process fixture. No endpoint or network client exists.
  function evaluate(request,settings){
    if(!modes.includes(settings?.mode) || settings.disabled || settings.mode==='Strict Local')
      throw Error('External reasoning is disabled by the privacy setting.');
    if(!ClareonOperations.validRequest(request) || !request.records.length || request.records.length>5 ||
      new TextEncoder().encode(JSON.stringify(request)).length>caps.maxInputBytes)
      throw Error('The request exceeds the structured preview limits.');
    let measurable=0;
    for(const {fields} of request.records){
      for(const key of Object.keys(fields)){
        if(aliases.has(key))continue;
        if(settings.mode==='Maximum Privacy' || !['quantity','accepted','rejected'].includes(key) || ++measurable>1)
          throw Error('The combination of business measurements cannot be disclosed safely.');
      }
    }
    return request;
  }
  function exercise(file,id,settings,signal){
    signal?.throwIfAborted();
    const binding=ClareonOperations.bindReview(file,id);
    const request=evaluate(binding.request,settings);
    const sample=JSON.stringify({index:0,signal:'check-evidence'});
    signal?.throwIfAborted();
    const validated=binding.resolve(file,sample);
    return {kind:'Synthetic transport test',request,validated,externalRequests:0};
  }
  function demo(mode){
    const row=RelayImpact.makeRecord('invoice',{invoiceId:'SYNTHETIC-879',supplier:'Synthetic Parts',currency:'USD',total:'51.20'});
    const original=RelayMemory.save(RelayMemory.blank(),[row]);
    const projected=ClareonOperations.saveReview(original,{revision:0,record:row.id,references:'on'});
    const accepted=ClareonOperations.decide(projected,{reviewer:'Synthetic reviewer',verdict:'Accepted',version:projected.version,
      links:0,revision:1,sequence:0,record:row.id});
    return exercise(accepted,row.id,{mode,disabled:false});
  }
  if(typeof document!=='undefined')document.addEventListener('submit',event=>{
    if(!event.target.matches('[data-cloud-fixture]'))return;
    event.preventDefault();
    const output=event.target.querySelector('output');
    try{
      const result=demo(event.target.elements.mode.value);
      output.textContent=result.kind+' · structured request and result validated locally.';
    } catch(error){output.textContent=error.message;}
  });
  const panel=()=>'<details><summary>Synthetic cloud transport test</summary><form class="business-form edit-form" data-cloud-fixture>'+
    '<p>This test uses an isolated synthetic invoice. External inference continues to be disabled.</p>'+
    '<label>Test privacy mode<select name="mode">'+modes.map(x=>'<option>'+x+'</option>').join('')+'</select></label>'+
    '<button class="button button-outline button-small">Run local transport test</button><output aria-live="polite"></output></form></details>';
  globalThis.ClareonCloudPreview=Object.freeze({evaluate,exercise,demo,panel,caps:Object.freeze(caps)});
})();
