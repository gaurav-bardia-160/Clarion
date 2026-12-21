"""Date-batched transaction features, with strictly earlier personal baselines."""
from collections import defaultdict,deque,Counter
from datetime import date
from hashlib import sha256
from math import log1p
from statistics import median
import json
from risk import normalized

FEATURE_VERSION='payment-evidence-v2'
FEATURES=('over_invoice_ratio','amount_ratio_log','amount_robust_z','recent_count_log','frequency_ratio',
          'same_day_count_log','equal_recent_count_log','exact_reference_match','fuzzy_reference_match',
          'fuzzy_invoice_match','instalment_context','recurring_context','history_count_log','opposite_direction_context','ocr_identifier_collision')
GENERIC={'','cash','upi','payment','transfer','banktransfer','cashpayment','unknown','receipt','na','none'}


def digest(value):
    return sha256(json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()


def meaningful(value):
    value=normalized(value)
    return value if len(value)>=6 and value not in GENERIC else ''


def ocr_key(value):
    return normalized(value).translate(str.maketrans({'o':'0','i':'1','l':'1','s':'5','b':'8','z':'2'}))


def near(left,right):
    """At most one insertion/deletion/substitution/transposition; bounded identifier lengths."""
    if left==right:return bool(left)
    if not left or not right or min(len(left),len(right))<6 or max(len(left),len(right))>100 or abs(len(left)-len(right))>1:return False
    if len(left)==len(right):
        positions=[i for i,(a,b) in enumerate(zip(left,right)) if a!=b]
        return len(positions)==1 or len(positions)==2 and positions[1]==positions[0]+1 and left[positions[0]]==right[positions[1]] and left[positions[1]]==right[positions[0]]
    if len(left)>len(right):left,right=right,left
    i=j=0
    while i<len(left) and left[i]==right[j]:i+=1;j+=1
    return left[i:]==right[j+1:]


def source_hash(payment,invoice):
    return digest([[payment.get(key) for key in ('id','invoice_id','paid_on','amount','reference','paid_at')],
                   [invoice.get(key) for key in ('id','party_id','party_name','direction','invoice_number','issued_on','due_on','amount')]])


def source_dataset(db,as_of,strict_availability=False):
    """Original ledger entries, including later voids; no review decisions are model features."""
    authors={(row['kind'],row['record_id']):row['created_at'][:10] for row in db.execute("SELECT kind,record_id,created_at FROM record_provenance WHERE kind IN ('invoice','payment')")}
    baselines={(row['kind'],row['record_id']):row['captured_at'][:10] for row in db.execute("SELECT kind,record_id,captured_at FROM fraud_record_baselines WHERE kind IN ('invoice','payment')")}
    invoices=[];payments=[]
    for row in db.execute('SELECT * FROM invoices WHERE issued_on<=?',(as_of,)):
        item=dict(row);item['available_on']=authors.get(('invoice',item['id'])) or baselines.get(('invoice',item['id']))
        invoices.append(item)
    for row in db.execute('SELECT * FROM payments WHERE paid_on<=? ORDER BY paid_on,id',(as_of,)):
        item=dict(row);item['available_on']=max(authors.get(('payment',item['id'])) or '',item['imported_at'][:10]) or baselines.get(('payment',item['id']))
        payments.append(item)
    return feature_rows(invoices,payments,strict_availability)


def feature_rows(invoices,payments,strict_availability=False):
    invoice_map={item['id']:item for item in invoices}
    invoice_keys={item['id']:meaningful(item['invoice_number']) for item in invoices}
    invoice_ocr={item['id']:ocr_key(item['invoice_number']) for item in invoices}
    reference_keys={item['id']:meaningful(item['reference']) for item in payments}
    reference_ocr={item['id']:ocr_key(item['reference']) for item in payments}
    by_day=defaultdict(list)
    for payment in payments:
        if payment['invoice_id'] in invoice_map:by_day[payment['paid_on']].append(payment)
    histories=defaultdict(lambda:deque(maxlen=200))
    invoice_paid=defaultdict(int)
    result=[]
    for paid_on,entries in sorted(by_day.items()):
        ordinal=date.fromisoformat(paid_on).toordinal()
        groups=defaultdict(list);day_invoice=defaultdict(int);day_counts=Counter();opposite=defaultdict(list)
        for payment in entries:
            invoice=invoice_map[payment['invoice_id']]
            if strict_availability and max(payment.get('available_on') or '9999-12-31',invoice.get('available_on') or '9999-12-31')>paid_on:continue
            groups[invoice['party_id'],invoice['direction']].append(payment)
            day_invoice[invoice['id']]+=payment['amount']
            day_counts[invoice['id']]+=1
            ref=reference_keys[payment['id']]
            if ref:opposite[invoice['party_id'],ref,payment['amount'],invoice['direction']].append(payment)
        for key,group in sorted(groups.items()):
            history=[p for p in histories[key] if not strict_availability or (p.get('available_on') or '9999-12-31')<=paid_on]
            prior_amounts=[p['amount'] for p in history]
            baseline=median(prior_amounts) if len(history)>=8 else None
            deviation=median(abs(value-baseline) for value in prior_amounts) if baseline else 0
            recent=[p for p in history if ordinal-p['_day']<=6]
            span=ordinal-history[0]['_day'] if history else 0
            usual_week=len(history)*7/max(7,span) if len(history)>=12 and span>=21 else None
            # Only same-value, same-party candidates need string comparisons; cap pathological buckets.
            buckets=defaultdict(lambda:deque(maxlen=64))
            for previous in history:
                if ordinal-previous['_day']<=3:buckets[previous['amount']].append(previous)
            for payment in sorted(group,key=lambda item:item['id']):
                invoice=invoice_map[payment['invoice_id']];amount=payment['amount']
                ref=reference_keys[payment['id']];number=invoice_keys[invoice['id']]
                candidates=list(buckets[amount])
                exact=[p for p in candidates if ref and reference_keys[p['id']]==ref]
                fuzzy_ref=[p for p in candidates if ref and reference_keys[p['id']]!=ref and near(ref,reference_keys[p['id']])]
                fuzzy_invoice=[p for p in candidates if p['invoice_id']!=invoice['id'] and number and near(number,invoice_keys[p['invoice_id']])]
                total=invoice_paid[invoice['id']]+day_invoice[invoice['id']]
                instalment=bool(not exact and total<=invoice['amount'] and (invoice_paid[invoice['id']]>0 or day_counts[invoice['id']]>1))
                same_values=[p for p in history if abs(p['amount']-amount)<=max(1,amount*.02)]
                recurring=False
                if len(same_values)>=3:
                    dates=sorted({p['_day'] for p in same_values[-5:]})
                    gaps=[b-a for a,b in zip(dates,dates[1:])]
                    if len(gaps)>=2:
                        gap=median(gaps)
                        recurring=gap>=6 and max(abs(value-gap) for value in gaps)<=2 and abs(ordinal-dates[-1]-gap)<=2
                reverse=opposite.get((invoice['party_id'],ref,amount,'outgoing' if invoice['direction']=='incoming' else 'incoming'),[]) if ref else []
                ocr_ids=[p['id'] for p in candidates if p['invoice_id']!=invoice['id'] and ref and number
                         and reference_ocr[p['id']]==reference_ocr[payment['id']] and invoice_ocr[p['invoice_id']]==invoice_ocr[invoice['id']]
                         and reference_keys[p['id']]!=ref]
                ratio=amount/baseline if baseline else 1
                robust=max(0,(amount-baseline)/max(1,deviation*1.4826,baseline*.1)) if baseline else 0
                vector=[min(10,max(0,(total-invoice['amount'])/invoice['amount'])),log1p(min(50,max(0,ratio-1))),min(50,robust),
                        log1p(len(recent)),min(20,(len(recent)+len(group))/max(1,usual_week)) if usual_week else 1,
                        log1p(len(group)-1),log1p(len(candidates)),float(bool(exact)),float(bool(fuzzy_ref)),float(bool(fuzzy_invoice)),
                        float(instalment),float(recurring),log1p(len(history)),float(bool(reverse)),float(bool(ocr_ids))]
                available=max(payment.get('available_on') or '9999-12-31',invoice.get('available_on') or '9999-12-31')
                result.append({'payment_id':payment['id'],'paid_on':paid_on,'vector':vector,'source_hash':source_hash(payment,invoice),
                    'feature_hash':digest([FEATURE_VERSION,vector,source_hash(payment,invoice)]),'available_on':available,
                    'history_cases':len(history),'median_amount':int(baseline) if baseline else None,'amount_ratio':ratio,
                    'recent_count':len(recent),'day_count':len(group),'frequency_ratio':vector[4],
                    'exact_ids':[p['id'] for p in exact],'fuzzy_reference_ids':[p['id'] for p in fuzzy_ref],
                    'ocr_ids':ocr_ids,
                    'fuzzy_invoice_ids':[p['id'] for p in fuzzy_invoice],'opposite_ids':[p['id'] for p in reverse[:64]],
                    'instalment':instalment,'recurring':recurring,'candidate_limited':len(candidates)==64 or len(reverse)>64})
                buckets[amount].append({**payment,'_day':ordinal})
            histories[key].extend({**payment,'_day':ordinal} for payment in group)
        for identifier,amount in day_invoice.items():invoice_paid[identifier]+=amount
    return result


def rule_score(row):
    v=row['vector']
    scores=[0]
    if v[0]>0:scores.append(88)
    if v[7]:scores.append(55)
    if v[14] and not row['instalment']:scores.append(78)
    if v[9] and not row['instalment']:scores.append(55)
    if row['history_cases']>=8 and v[2]>=8 and row['amount_ratio']>=5 and not row['recurring']:scores.append(70)
    if row['history_cases']>=12 and row['frequency_ratio']>=4 and row['day_count']>=3 and row['recent_count']+row['day_count']>=10:scores.append(65)
    return max(scores)
