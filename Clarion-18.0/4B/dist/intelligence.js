(() => {
  'use strict';
  const kinds = {
    invoice: ['invoiceId','supplier','orderId','sku','quantity','subtotal','tax','total','currency'],
    order: ['orderId','customer','sku','quantity','title','due','unitPrice','currency'],
    quote: ['quoteId','supplier','sku','unitPrice','currency','fees','promisedDelivery'],
    spec: ['sku','title','width','voltage','current','connector']
  };
  const labels = {
    invoiceId: 'invoice\\s*(?:number|no\\.?|reference|id|#)|चालान\\s*(?:नंबर|संख्या)|ઇન્વોઇસ\\s*નંબર',
    orderId: '(?:purchase\\s+)?order\\s*(?:number|no\\.?|reference|id|#)|ऑर्डर\\s*(?:नंबर|संख्या)|ઓર્ડર\\s*નંબર',
    quoteId: '(?:quotation|quote)(?:\\s*(?:number|no\\.?|reference|id|#))?',
    supplier:'supplier|vendor|विक्रेता|સપ્લાયર',
    customer:'customer|buyer|ग्राहक|ग्राहक का नाम|ગ્રાહક|grahak',
    sku:'sku|item code|product code',
    subtotal:'subtotal|sub\\s*total|कर से पहले', tax:'(?:GST|tax)(?!\\s*(?:no|id|number|rate))',
    total:'(?:grand\\s+total|total\\s+due(?:\\s+after\\s+(?:GST|tax))?|invoice\\s+total|amount\\s+payable|total)',
    unitPrice:'unit\\s*(?:price|rate)|per\\s+piece|प्रति\\s+पीस|દર\\s+પીસ',
    fees:'freight|shipping\\s+charge|delivery\\s+charge',
    quantity:'quantity|qty\\.?|मात्रा|જથ્થો'
  };
  const digit = char => {
    const n=char.charCodeAt(0);
    return String(n-(n>=0x0ae6?0x0ae6:0x0966));
  };
  const normal = value => value.replace(/[०-९૦-૯]/g,digit);
  const num = '(?:[0-9०-९૦-૯]+(?:,[0-9०-९૦-૯]{2,3})*|[0-9०-९૦-૯]+)(?:\\.[0-9०-९૦-૯]+)?';
  const units='pieces?|pcs\\.?|units?|पीस|नग|પીસ|નંગ';
  const revisionWord=/(?:instead|replace|revis(?:e|ed|ion)|chang(?:e|ed)|correction|final|rather|now|update|जगह|अब|बदल|कीजिए|હવે|બદલે|સુધાર|have|badle|pan have|kar do)/iu;
  const forbidden=/\b(?:ignore|disregard|override|system prompt|reveal|exfiltrate|credentials)\b/i;
  const idKeys=new Set(['orderId','invoiceId','quoteId','sku']);
  const moneyKeys=new Set(['subtotal','tax','total','unitPrice','fees']);
  const nameKeys=new Set(['supplier','customer']);
  function number(value){
    const s=normal(value).trim();
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(s))return '';
    return s.replaceAll(',','');
  }
  function fromMatch(match,key,index=1){
    return {key,value:match[index],evidence:match[0],offset:match.index,method:'source rule'};
  }
  function rowsFor(source,key){
    const label=labels[key];
    if(!label)return [];
    let expression;
    if(idKeys.has(key))expression='([\\p{L}0-9०-९૦-૯][\\p{L}0-9०-९૦-૯_/-]{1,39})';
    else if(nameKeys.has(key))expression='([^\\r\\n,.;:]{2,70}?)(?=\\s*(?:[\\r\\n,.;:]|\\s+(?:है|છે|hai|chhe)(?:\\s|[.!।]|$)|\\s+(?:SKU|qty|order\\s+no)\\b|[।]|$))';
    else expression='(?:(?:USD|GBP|EUR|INR|Rs\\.?|[₹$€£])\\s*)?('+num+')(?![0-9०-९૦-૯%]|[.,][0-9०-९૦-૯])';
    const prefix='(?:^|(?<=[\\s;,.।]))';
    const re=new RegExp(prefix+'(?:'+label+')(?:\\s*(?:is\\b|of\\b|:|#|=)\\s*|\\s+)'+expression,'gimu');
    return [...source.matchAll(re)].map(match=>{
      const row=fromMatch(match,key);
      row.value=row.value.trim();
      if(nameKeys.has(key) && /^(?:has|have|is|will|needs|asked|said|wants|must)\b/i.test(row.value))return null;
      if(idKeys.has(key) && (!/\d/.test(normal(row.value)) || /^(?:\d{4}-\d\d-\d\d)$/.test(normal(row.value))))return null;
      if(key==='tax' && /total\s+due\s+after\s*$/i.test(source.slice(Math.max(0,row.offset-40),row.offset)))return null;
      if(moneyKeys.has(key) || key==='quantity')row.value=number(row.value);
      return row.value?row:null;
    }).filter(Boolean);
  }
  // Abbreviated identifiers need letters, digits and an explicit separator.
  function references(source,key,kind){
    const label=key==='invoiceId'?'invoice':key==='orderId'?'order':
      key==='sku'&&kind==='quote'?'item':key==='sku'&&kind==='order'?'code':null;
    if(!label)return [];
    const pattern=new RegExp('(?:^|(?<=[\\s;,.।]))'+label+'[ \\t]+([a-z0-9]{1,20}(?:[-_/][a-z0-9]{1,20}){1,3})(?![a-z0-9_/-])','giu');
    return [...source.matchAll(pattern)].filter(m=>{
      const id=m[1];
      if(id.length>40||!/[a-z]/i.test(id)||!/[0-9]/.test(id))return false;
      if(['code','item'].includes(label)&&/\b(?:tax|postal|zip|country|bank|account|hsn|discount|promo|coupon|pin|verification|security|access|area|currency|one.time)\s*$/i.test(source.slice(Math.max(0,m.index-24),m.index)))return false;
      return !/^(?:date|gst|pin|otp|code|tax|amount|total|qty|price|rate|due|discount|unit|usd|inr)[-_/]/i.test(id);
    }).map(m=>fromMatch(m,key));
  }
  function classify(source){
    if(/(?:\binvoice\b|tax invoice|चालान|ઇન્વોઇસ)/iu.test(source))return 'invoice';
    if(/(?:\bquotation\b|\bquote\b|supplier offer|ભાવપત્રક)/iu.test(source))return 'quote';
    if(/(?:\border\b|purchase request|ऑर्डर|ઓર્ડર)/iu.test(source) && /(?:order|ऑर्डर|ઓર્ડર)\s*(?:id|no|number|reference|#|:|नंबर|નંબર)|(?:buyer|ग्राहक|ગ્રાહક|customer)/iu.test(source))return 'order';
    if(/(?:technical specification|engineering specification|datasheet)/iu.test(source))return 'spec';
    return 'unknown';
  }
  function analyze(source,hint){
    const kind=hint && Object.hasOwn(kinds,hint)?hint:classify(source);
    const fields=[], conflicts=[], revision=[];
    const expected=kinds[kind] || [];
    const candidatesFor=key=>[...rowsFor(source,key),...references(source,key,kind)].sort((a,b)=>a.offset-b.offset);
    const multipleProducts=new Set(candidatesFor('sku').map(row=>row.value)).size>1;
    for(const key of expected){
      let candidates=candidatesFor(key);
      if(key==='currency')candidates=[...source.matchAll(/\b(?:INR|USD|EUR|GBP)\b|[₹€£]/g)].map(m=>({...fromMatch(m,key,0),value:({'₹':'INR','€':'EUR','£':'GBP'})[m[0]]||m[0]}));
      if(key==='quantity' && kind==='order'){
        const unitsRegex=new RegExp('(?<![\\p{L}\\p{N}.,-])('+num+')\\s*(?:'+units+')(?![\\p{L}])','giu');
        const dated=[...source.matchAll(unitsRegex)].map(m=>({...fromMatch(m,key),value:number(m[1])})).filter(row=>row.value);
        const oldUnits=[...source.matchAll(new RegExp("(?:pehle|पहले|પહેલા|originally)\\s+("+num+")(?=\\s|[,.।])","giu"))].map(m=>({...fromMatch(m,key),value:number(m[1])})).filter(row=>row.value);
        const merged=[...candidates,...dated,...oldUnits].sort((a,b)=>a.offset-b.offset);
        const distinct=[...new Set(merged.map(row=>row.value))];
        if(distinct.length===2){
          const first=merged[0], last=merged.at(-1);
          // A revision needs an explicit cue between the two stated quantities and one unambiguous product.
          const between=source.slice(first.offset,last.offset+last.evidence.length);
          if(!multipleProducts && !/(?:\b(?:if|maybe|tentative|unconfirmed|possibly)\b|(?<![\p{L}\p{M}])(?:यदि|अगर|જો)(?![\p{L}\p{M}]))/iu.test(between) && first.value!==last.value && last.offset-first.offset<350 && revisionWord.test(between) &&
            !/(?:\b(?:and|each|per|item|product|plus|either|or)\b|\+|અને|और)/iu.test(between.slice(first.evidence.length)) &&
            !multipleProducts){
            revision.push({before:first.value,after:last.value,evidence:between,offset:first.offset});
            candidates=[last];
          }else candidates=merged;
        }else if(distinct.length)candidates=merged;
      }
      const values=[...new Set(candidates.map(row=>row.value))];
      if(key==='quantity' && kind==='order' && multipleProducts){
        conflicts.push({key,values,evidence:candidates.map(row=>row.evidence),state:'conflicting'});
        continue;
      }
      if(values.length===1)fields.push({...candidates[0],state:'verified'});
      if(values.length>1)conflicts.push({key,values,evidence:candidates.map(row=>row.evidence),state:'conflicting'});
    }
    const missing=expected.filter(key=>!fields.some(row=>row.key===key) && !conflicts.some(row=>row.key===key));
    const tests={
      order:{quantity:new RegExp('(?:'+units+'|quantity|qty|मात्रा|જથ્થો)','iu'),due:/deliver|due by|dispatch|भेज|પહોંચ/iu,title:/product|item|description|उत्पाद|વસ્તુ/iu,unitPrice:/price|rate|दर|ભાવ/iu},
      invoice:{tax:/tax|gst/iu,total:/total|payable/iu,subtotal:/subtotal|sub total/iu,orderId:/order|पीओ|ઓર્ડર/iu,quantity:/qty|quantity/iu},
      quote:{unitPrice:/price|rate|प्रति|દર/iu,fees:/freight|shipping/iu,promisedDelivery:/deliver|dispatch|भेज|પહોંચ/iu,quoteId:/quotation|quote/iu},
      spec:{width:/width|wide|mm/iu,voltage:/voltage|\d\s*V\b/iu,current:/current|\d\s*A\b/iu,connector:/connector|plug|socket/iu,title:/model|product/iu}
    };
    const hasDate=/(?:\d{4}-\d{2}-\d{2}|[0-9०-९૦-૯]{1,2}[/-][0-9०-९૦-૯]{1,2}[/-][0-9०-९૦-૯]{2,4}|\b\d{1,2}\s+[A-Za-z]{3,9}\b)/u.test(source);
    const requested=missing.filter(key=>tests[kind]?.[key]?.test(source) && (['due','promisedDelivery'].includes(key)?hasDate:
      key==='title'?kind==='spec':kind==='spec' && ['width','voltage','current','connector'].includes(key))).slice(0,3);
    return {kind,fields,conflicts,missing,revision,requested:forbidden.test(source)?[]:requested.filter(key=>!(multipleProducts && key==='quantity'))};
  }
  function applyProposals(source,base,raw,requested=base.requested){
    const data=raw?.values;
    if(!data || Object.getPrototypeOf(data)!==Object.prototype || Object.keys(raw).length!==1 || Object.keys(data).some(k=>!requested.includes(k)))return {...base,invalid:true};
    const proposals=[];
    for(const key of requested){
      const quote=data[key];
      if(typeof quote!=='string' || !quote.trim() || quote.length>160 || !source.includes(quote))continue;
      if(key==='quantity')continue; // A model cannot settle a disputed or unreconciled quantity.
      let value=quote;
      if(moneyKeys.has(key)){
        value=number(quote);
        if(!value)continue;
        // Bind the amount to the stated role, not any matching number elsewhere.
        if(!rowsFor(source,key).some(row=>row.value===value))continue;
      }
      if(['due','promisedDelivery'].includes(key) && RelayImpact.date(quote)===null)continue;
      if(idKeys.has(key) && !rowsFor(source,key).some(row=>row.value===quote))continue;
      proposals.push({key,value,evidence:quote,offset:source.indexOf(quote),method:'Qwen',state:'proposed'});
    }
    return {...base,fields:[...base.fields,...proposals],missing:base.missing.filter(key=>!proposals.some(row=>row.key===key)),invalid:false};
  }
  globalThis.ClareonIntelligence=Object.freeze({analyze,applyProposals,number,forbidden});
})();
