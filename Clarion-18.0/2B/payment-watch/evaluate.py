'''Offline Payment Watch comparison. Synthetic features only. Never writes an activation.'''
from pathlib import Path
import json,time,sys,subprocess
from fraud_ml import compare_models,metrics
from fraud_synthetic import synthetic_splits
from risk import load_model,score,payment_signals
def run():
    t=time.perf_counter()
    splits=synthetic_splits()
    assert len(set(r['group'] for cohort in splits.values() for r in cohort))==3800
    model,report=compare_models(splits)
    for name,row in report['algorithms'].items():
        m=row['test']
        m.update(fpr=m['fp']/(m['fp']+m['tn']),fnr=m['fn']/(m['tp']+m['fn']),alerts=m['tp']+m['fp'])
        print(name,m['tp'],m['fp'],m['fn'],m['tn'],round(m['f1'],4),flush=True)
    legacy=load_model()
    assert legacy and legacy['version']=='synthetic-logistic-v1'
    invoices=[dict(id=i,party_id='fixture',direction='outgoing',invoice_number='X-'+str(i),amount=10000) for i in range(1,9)]
    payments=[dict(id=i,invoice_id=min(i,8),amount=10000 if i!=9 else 20000,paid_on='2026-01-%02d'%min(i,8),reference='R-'+str(min(i,8))) for i in range(1,10)]
    report['parity']=[dict(vector=v,score=score(legacy,v)) for _,_,v,_,_ in payment_signals(invoices,payments)]
    report['duration']=time.perf_counter()-t
    if sys.platform=='win32':
        import ctypes
        mem=(ctypes.c_size_t*12)()
        mem[0]=ctypes.sizeof(mem)
        if not ctypes.windll.psapi.GetProcessMemoryInfo(ctypes.c_void_p(-1),ctypes.byref(mem),ctypes.sizeof(mem)):raise ctypes.WinError()
        report['peakWorkingSetBytes']=mem[1]
    output=Path(sys.argv[1]) if len(sys.argv)>1 else Path('synthetic-results.json')
    output.write_text(json.dumps(report,indent=2,allow_nan=False),encoding='utf8')
    print('Rules',report['rules_test'],'Selected by validation',report['selected'],'Combined eligible',report['combined_allowed'])
if __name__=='__main__':run()
