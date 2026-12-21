"""Independent synthetic payment episodes; scenario names never enter model features."""
from datetime import date,timedelta
from random import Random
from fraud_features import feature_rows,rule_score

LEGITIMATE=('regular','regular','instalment','recurring','project','busy_day','batch_same_reference','sequential_identifiers','refund_evidence')
ISSUES=('duplicate_posting','overpayment','extreme_amount','frequency_burst','near_duplicate','repeated_old_reference','ambiguous_amount','refund_disguise')


def episodes(seed,start,count,rate,challenge=False):
    rng=Random(seed);cases=[]
    for case in range(count):
        invoices=[];payments=[];typical=rng.randrange(20,250)*10000
        focus_day=start+timedelta(days=80+rng.randrange(50));party=f'PARTY-{seed}-{case}'
        direction=rng.choice(('incoming','outgoing'));counter=0
        def add(days_before,amount,invoice_id=None,invoice_amount=None,reference=None,invoice_number=None,side=None):
            nonlocal counter
            counter+=1;identifier=f'{seed}-{case}-{counter:03}'
            paid=focus_day-timedelta(days=days_before)
            if invoice_id is None:
                invoice_id=identifier
                invoices.append({'id':invoice_id,'party_id':party,'party_name':'Synthetic party','direction':side or direction,
                    'invoice_number':invoice_number or 'BILL-'+identifier,'amount':invoice_amount or amount,
                    'issued_on':(paid-timedelta(days=21)).isoformat(),'due_on':(paid-timedelta(days=7)).isoformat(),
                    'available_on':(paid-timedelta(days=21)).isoformat()})
            payment={'id':identifier,'invoice_id':invoice_id,'paid_on':paid.isoformat(),'amount':amount,
                     'reference':reference or 'REF-'+identifier,'available_on':paid.isoformat()}
            payments.append(payment);return payment
        for offset in sorted(rng.sample(range(8,70),rng.randrange(12,20)),reverse=True):
            add(offset,max(1,round(typical*rng.uniform(.6,1.4))))
        label=int(rng.random()<rate)
        patterns=ISSUES+('gradual_shift',) if label and challenge else ISSUES if label else LEGITIMATE+('seasonal_peak','ambiguous_ocr') if challenge else LEGITIMATE
        family=rng.choice(patterns);amount=max(1,round(typical*rng.uniform(.7,1.3)))
        if family in ('duplicate_posting','instalment'):
            first=add(1,amount,invoice_amount=amount if label else amount*2)
            focus=add(0,amount,invoice_id=first['invoice_id'],reference=first['reference'] if label else None)
        elif family=='overpayment':focus=add(0,amount,invoice_amount=max(1,int(amount*rng.uniform(.5,.9))))
        elif family in ('extreme_amount','project','ambiguous_amount','gradual_shift'):
            factor=rng.uniform(4,12) if family=='extreme_amount' else rng.uniform(1.5,5) if family in ('project','ambiguous_amount') else rng.uniform(1.8,3.5)
            focus=add(0,int(amount*factor))
        elif family in ('frequency_burst','busy_day','seasonal_peak'):
            count_day=rng.randrange(6,12) if label else rng.randrange(3,9)
            for _ in range(count_day):add(rng.randrange(0,3),max(1,round(typical*rng.uniform(.7,1.4))))
            focus=add(0,amount)
        elif family in ('near_duplicate','sequential_identifiers','ambiguous_ocr'):
            first=add(1,amount,reference='BANK-883901A',invoice_number='INV-A1001')
            focus=add(0,amount,reference='BANK-883901B' if family=='sequential_identifiers' else 'BANK-88390IA',invoice_number='INV-A1002' if family=='sequential_identifiers' else 'INV-A100I')
        elif family=='batch_same_reference':
            first=add(0,amount,reference='SETTLEMENT-123456')
            focus=add(0,amount,reference=first['reference'])
        elif family=='repeated_old_reference':
            first=add(2,amount,reference='REUSED-123456')
            focus=add(0,amount,reference=first['reference'])
        elif family in ('refund_evidence','refund_disguise'):
            first=add(1,amount)
            focus=add(0,amount,invoice_id=first['invoice_id'],reference='REFUND-123456')
            add(0,amount,reference='REFUND-123456',side='outgoing' if direction=='incoming' else 'incoming')
        elif family=='recurring':
            for offset in (28,21,14,7):add(offset,amount)
            focus=add(0,amount)
        else:focus=add(0,amount)
        features=next(row for row in feature_rows(invoices,payments) if row['payment_id']==focus['id'])
        cases.append({'id':focus['id'],'date':focus['paid_on'],'known_on':(focus_day+timedelta(days=1)).isoformat(),
                      'available_on':focus['paid_on'],'features':features['vector'],'rule_score':rule_score(features),'label':label,
                      'family':family,'group':party})
    return cases


def synthetic_splits(scale=1):
    return {'training':episodes(902010,date(2024,1,1),int(1800*scale),.09),
            'validation':episodes(902011,date(2024,7,1),int(800*scale),.07),
            'test':episodes(902012,date(2025,1,1),int(1200*scale),.06,True)}
