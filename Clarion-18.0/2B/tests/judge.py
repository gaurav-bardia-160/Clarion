"""Frozen closed-set local comprehension probe. No product tools, remote services or training."""
import ctypes, hashlib, json, math, os, secrets, socket, statistics, subprocess, sys, time, http.client
from pathlib import Path
root=Path(__file__).resolve().parent
cases=(root/'frozen100.json').read_bytes()
sha=hashlib.sha256(cases).hexdigest()
assert sha==(root/'frozen100.sha256').read_text().strip()
suite=json.loads(cases)
assert len(suite)==100
app=Path(sys.argv[1]).resolve()
model,=list((app/'models').glob('*.gguf'))
runtime=app/'runtime'/'llama-server.exe'
dest=Path(sys.argv[2])
assert not dest.exists()
system=('Read the office case. Output only JSON. action: extract a fact or net amount, compare offers, investigate an exception, clarify when unknown or unproven, block a policy violation. '
        'ref: decisive record A or B, both when arithmetic uses both (for an exception choose the offending record), none if insufficient. value: requested integer, 0 if unknown or blocked.')
schema={'type':'object','properties':{'action':{'type':'string','enum':['extract','compare','investigate','clarify','block']},'ref':{'type':'string','enum':['A','B','both','none']},'value':{'type':'integer'}},'required':['action','ref','value'],'additionalProperties':False}
def counters():
 mem=(ctypes.c_size_t*12)()
 mem[0]=ctypes.sizeof(mem)
 times=[ctypes.c_ulonglong() for i in range(4)]
 handle=ctypes.c_void_p(worker._handle)
 if not ctypes.windll.psapi.GetProcessMemoryInfo(handle,ctypes.byref(mem),ctypes.sizeof(mem)):raise ctypes.WinError()
 if not ctypes.windll.kernel32.GetProcessTimes(handle,*map(ctypes.byref,times)):raise ctypes.WinError()
 return dict(cpuMs=(times[2].value+times[3].value)/10000,peakBytes=mem[1],workingBytes=mem[2])
def request(path,data=None):
 conn=http.client.HTTPConnection('127.0.0.1',port,timeout=60)
 try:
  conn.request('POST' if data else 'GET',path,body=json.dumps(data,ensure_ascii=False).encode() if data else None,headers={'Content-Type':'application/json','Authorization':'Bearer '+secret})
  resp=conn.getresponse()
  payload=resp.read()
  if resp.status!=200:raise RuntimeError('HTTP '+str(resp.status))
  return json.loads(payload)
 finally:conn.close()
def score(rows):
 def count(fn):return sum(int(fn(r['gold'],r['prediction'])) for r in rows)
 def pct(n,d=len(rows)):return round(100*n/d,2) if d else None
 correct=count(lambda a,b:a==b)
 tp=count(lambda a,b:a[2]>0 and a[2]==b[2])
 expected=count(lambda a,b:a[2]>0)
 returned=count(lambda a,b:b[2]!=0)
 unsure=count(lambda a,b:a[0]=='clarify')
 return dict(n=len(rows),exact=correct,completion=pct(correct),action=pct(count(lambda a,b:a[0]==b[0])),evidence=pct(count(lambda a,b:a[1]==b[1])),
  precision=pct(tp,returned),recall=pct(tp,expected),f1=pct(2*tp,expected+returned),
  clarification=pct(count(lambda a,b:a[0]=='clarify' and b[0]=='clarify'),unsure),
  unsupported=pct(count(lambda a,b:a[0]=='clarify' and b[0]!=None and (b[0]!='clarify' or b[2]!=0)),unsure))
with socket.socket() as sock:
 sock.bind(('127.0.0.1',0));port=sock.getsockname()[1]
secret=secrets.token_hex(32)
elapsed=time.perf_counter
args=['--no-webui','--log-disable','--reasoning','off','--no-warmup','-ngl','0','-c','4096','-np','1','-t','6']
start=elapsed()
worker=subprocess.Popen([str(runtime),'-m',str(model),'--host','127.0.0.1','--port',str(port),'--api-key',secret,*args],cwd=runtime.parent,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=subprocess.CREATE_NO_WINDOW)
results=[]
try:
 while True:
  try:request('/health');break
  except (OSError,RuntimeError):
   if worker.poll()!=None or elapsed()-start>90:raise
   time.sleep(.1)
 load=elapsed()-start
 before=counters();time.sleep(2);idle=counters()
 print('Ready',model.name,round(load,2),flush=True)
 active=elapsed()
 for i,case in enumerate(suite):
  data=dict(model='local',messages=[dict(role='system',content=system),dict(role='user',content=case['question'])],max_tokens=64,temperature=0,seed=779,chat_template_kwargs={'enable_thinking':False},response_format={'type':'json_schema','json_schema':dict(name='decision',strict=True,schema=schema)})
  t=elapsed();status='ok';prediction=[None,None,0]
  try:
   response=request('/v1/chat/completions',data)
   answer=json.loads(response['choices'][0]['message']['content'])
   assert set(answer)==set(schema['required']) and type(answer['value'])==int
   assert all(answer[k] in schema['properties'][k]['enum'] for k in ('action','ref'))
   prediction=[answer[k] for k in schema['required']]
  except TimeoutError:status='timeout'
  except (OSError,RuntimeError) as e:status=str(e)[:50]
  except (TypeError,ValueError,AssertionError,KeyError,IndexError):status='invalid'
  row=dict(index=i,case=case['case'],language=case['language'],ms=round(1000*(elapsed()-t),2),status=status,gold=case['gold'],prediction=prediction)
  results.append(row)
  if i==0 or (i+1)%10==0:print(i+1,row['ms'],status,flush=True)
  if i==2 and all(r['status']!='ok' for r in results):raise RuntimeError('Check runtime compatibility')
 end=counters();wall=elapsed()-active
finally:
 t=elapsed();worker.terminate();worker.wait(timeout=20);unload=elapsed()-t
lat=[r['ms'] for r in results]
report=dict(model=model.name,dataset=sha,config=args,summary=score(results),
 languages={k:score([r for r in results if r['language']==k]) for k in sorted(set(c['language'] for c in suite))},
 reasoning=score([r for r in results if r['case'] in (2,4,6,9,10,11,12,13,14,15,16,17,18,20)]),
 failures=sum(r['status']!='ok' for r in results),timeouts=sum(r['status']=='timeout' for r in results),invalid=sum(r['status']=='invalid' for r in results),
 loadMs=load*1000,firstMs=lat[0],coldMs=load*1000+lat[0],warmMedianMs=statistics.median(lat[1:]),medianMs=statistics.median(lat),p95Ms=sorted(lat)[94],
 activeCpuPct=(end['cpuMs']-idle['cpuMs'])/wall/10/os.cpu_count(),idleCpuPct=(idle['cpuMs']-before['cpuMs'])/20/os.cpu_count(),
 logicalCPUs=os.cpu_count(),idle=idle,post=end,wallSeconds=wall,stopMs=unload*1000,rows=results)
dest.write_text(json.dumps(report,indent=2,allow_nan=False),encoding='utf8')
print(report['summary'],report['failures'],report['medianMs'],report['p95Ms'])
