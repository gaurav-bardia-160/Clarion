"""Bounded portable ML for offline research/inference. Models are data-only JSON."""
from bisect import bisect_left
from math import exp,log,sqrt,isfinite,ceil
from random import Random
from statistics import mean,median
from time import perf_counter
from fraud_features import FEATURES,FEATURE_VERSION,digest

ALGORITHMS=('statistical','isolation_forest','local_outlier_factor','random_forest','extra_trees','gradient_boosting')
RISK_DIMS=tuple(range(10))


def metrics(labels,calls,scores=None):
    tp=sum(bool(y) and bool(c) for y,c in zip(labels,calls));fp=sum(not y and bool(c) for y,c in zip(labels,calls))
    fn=sum(bool(y) and not c for y,c in zip(labels,calls));tn=len(labels)-tp-fp-fn
    result={'cases':len(labels),'positives':sum(labels),'tp':tp,'fp':fp,'fn':fn,'tn':tn,
            'precision':tp/(tp+fp) if tp+fp else 0,'recall':tp/(tp+fn) if tp+fn else 0,
            'f1':2*tp/(2*tp+fp+fn) if 2*tp+fp+fn else 0,
            'false_alerts_per_1000':1000*fp/len(labels) if labels else 0}
    if scores is not None:result['average_precision']=average_precision(labels,scores)
    return result


def average_precision(labels,scores):
    positives=sum(labels)
    if not positives:return None
    buckets={}
    for y,s in zip(labels,scores):
        p,n=buckets.get(s,(0,0));buckets[s]=(p+int(bool(y)),n+1)
    tp=seen=0;ap=0
    for score in sorted(buckets,reverse=True):
        p,n=buckets[score];tp+=p;seen+=n;ap+=(p/positives)*(tp/seen)
    return ap


def threshold_for(labels,scores,rule_calls=None,budget=25):
    """Pick the best feasible validation cutoff, treating tied scores as one decision."""
    if len(labels) != len(scores) or (rule_calls is not None and len(rule_calls) != len(scores)):
        raise ValueError('Threshold evaluation needs one label and score per decision.')
    if type(budget) not in (int, float) or not 0 <= budget <= 1000:
        raise ValueError('Use a false-alert budget between 0 and 1,000.')

    rules = [False] * len(labels) if rule_calls is None else rule_calls
    positives = 0
    true_calls = false_calls = 0
    additions = {}
    for label, score, rule in zip(labels, scores, rules):
        if label not in (0, 1) or type(score) not in (int, float) or not 0 <= score <= 1:
            raise ValueError('Use binary outcomes and finite scores between 0 and 1.')
        positives += int(label)
        if rule:
            true_calls += int(label)
            false_calls += int(not label)
        else:
            counts = additions.setdefault(score, [0, 0])
            counts[0] += int(label)
            counts[1] += int(not label)

    # The sentinel retains rule calls even when the rules already exceed the budget.
    best_threshold = 1.01
    def rank(tp, fp, cutoff):
        return (2 * tp / (positives + tp + fp) if positives + tp + fp else 0,
                tp / (tp + fp) if tp + fp else 0, -fp, cutoff)

    best = rank(true_calls, false_calls, best_threshold)
    for cutoff in sorted(additions, reverse=True):
        extra_true, extra_false = additions[cutoff]
        true_calls += extra_true
        false_calls += extra_false
        if 1000 * false_calls > budget * len(labels):
            break
        candidate = rank(true_calls, false_calls, cutoff)
        if candidate > best:
            best, best_threshold = candidate, cutoff

    calls = [bool(rule) or score >= best_threshold for rule, score in zip(rules, scores)]
    ranking = [1.0 if rule else score for rule, score in zip(rules, scores)]
    return best_threshold, metrics(labels, calls, ranking)


def center_scale(rows):
    columns=list(zip(*rows));centers=[mean(values) for values in columns]
    scales=[max(.05,sqrt(mean((value-center)**2 for value in values))) for values,center in zip(columns,centers)]
    return centers,scales


def path_normalizer(n):
    return 0 if n<=1 else 1 if n==2 else 2*(log(n-1)+.5772156649015329)-2*(n-1)/n


def fit_isolation(rows,rng):
    sample_size=min(128,len(rows));depth_limit=ceil(log(max(2,sample_size),2))
    def tree(points,depth=0):
        if len(points)<=1 or depth>=depth_limit:return {'v':len(points)}
        features=list(RISK_DIMS);rng.shuffle(features)
        for feature in features:
            low=min(row[feature] for row in points);high=max(row[feature] for row in points)
            if low==high:continue
            threshold=rng.uniform(low,high)
            left=[row for row in points if row[feature]<=threshold];right=[row for row in points if row[feature]>threshold]
            if left and right:return {'f':feature,'t':threshold,'l':tree(left,depth+1),'r':tree(right,depth+1)}
        return {'v':len(points)}
    return {'kind':'isolation_forest','sample_size':sample_size,'trees':[tree(rng.sample(rows,sample_size)) for _ in range(40)]}


def fit_forest(rows,labels,rng,extra=False):
    def tree(indices,depth=0):
        positive=sum(labels[i] for i in indices);n=len(indices)
        leaf={'v':(positive+1)/(n+2)}
        if depth>=6 or n<20 or positive in (0,n):return leaf
        baseline=2*positive*(n-positive)/n
        best=None
        for feature in rng.sample(range(len(FEATURES)),max(1,int(sqrt(len(FEATURES))))):
            ordered=sorted({rows[i][feature] for i in indices})
            if len(ordered)<2:continue
            thresholds=[rng.uniform(ordered[0],ordered[-1])] if extra else [(ordered[max(0,int(j*len(ordered)/9)-1)]+ordered[min(len(ordered)-1,int(j*len(ordered)/9))])/2 for j in range(1,9)]
            for threshold in thresholds:
                left=[i for i in indices if rows[i][feature]<=threshold];right=[i for i in indices if rows[i][feature]>threshold]
                if min(len(left),len(right))<6:continue
                p=sum(labels[i] for i in left);q=positive-p
                gain=baseline-2*p*(len(left)-p)/len(left)-2*q*(len(right)-q)/len(right)
                if best is None or gain>best[0]:best=(gain,feature,threshold,left,right)
        if not best or best[0]<=1e-9:return leaf
        _,feature,threshold,left,right=best
        return {'f':feature,'t':threshold,'l':tree(left,depth+1),'r':tree(right,depth+1)}
    count=min(768,len(rows))
    return {'kind':'extra_trees' if extra else 'random_forest',
            'trees':[tree(rng.sample(range(len(rows)),count) if extra else [rng.randrange(len(rows)) for _ in range(count)]) for _ in range(36)]}


def sigmoid(value):return 1/(1+exp(-max(-40,min(40,value))))


def fit_boosting(rows,labels):
    fraction=max(.001,min(.999,sum(labels)/len(labels)));bias=log(fraction/(1-fraction));predictions=[bias]*len(rows)
    bins=[]
    for feature in range(len(FEATURES)):
        values=sorted({row[feature] for row in rows})
        for j in range(1,9):
            if len(values)>1:
                threshold=values[min(len(values)-1,int(j*len(values)/9))]
                left=[i for i,row in enumerate(rows) if row[feature]<=threshold]
                if 8<=len(left)<=len(rows)-8:bins.append((feature,threshold,left))
    trees=[];rate=.15
    for _ in range(48):
        probabilities=[sigmoid(value) for value in predictions]
        gradients=[y-p for y,p in zip(labels,probabilities)];hessians=[p*(1-p) for p in probabilities]
        total_g=sum(gradients);total_h=sum(hessians);best=None
        for feature,threshold,left in bins:
            g=sum(gradients[i] for i in left);h=sum(hessians[i] for i in left)
            gain=g*g/(h+5)+(total_g-g)**2/(total_h-h+5)
            if best is None or gain>best[0]:best=(gain,feature,threshold,g/(h+5),(total_g-g)/(total_h-h+5))
        if not best:break
        _,feature,threshold,left_value,right_value=best
        tree={'f':feature,'t':threshold,'l':{'v':left_value},'r':{'v':right_value}}
        trees.append(tree)
        predictions=[value+rate*(left_value if row[feature]<=threshold else right_value) for value,row in zip(predictions,rows)]
    return {'kind':'gradient_boosting','bias':bias,'learning_rate':rate,'trees':trees}


def distance(left,right):return sqrt(sum((a-b)**2 for a,b in zip(left,right)))


def fit_lof(rows,rng):
    centers,scales=center_scale(rows)
    references=rng.sample(rows,min(192,len(rows)))
    references=[[(row[i]-centers[i])/scales[i] for i in RISK_DIMS] for row in references]
    k=min(15,len(references)-1);neighbors=[];kd=[]
    for i,row in enumerate(references):
        nearest=sorted((distance(row,other),j) for j,other in enumerate(references) if i!=j)[:k]
        neighbors.append(nearest);kd.append(nearest[-1][0])
    density=[k/max(1e-9,sum(max(value,kd[j]) for value,j in nearest)) for nearest in neighbors]
    return {'kind':'local_outlier_factor','centers':centers,'scales':scales,'references':references,'k':k,'kdist':kd,'density':density}


def fit_statistical(rows):
    columns=list(zip(*rows));centers=[median(values) for values in columns]
    scales=[max(.25,median(abs(value-center) for value in values)*1.4826) for values,center in zip(columns,centers)]
    return {'kind':'statistical','centers':centers,'scales':scales}


def fit_model(kind,rows,labels,seed=117):
    rng=Random(seed)
    if not 20<=len(rows)<=10000 or len(labels)!=len(rows) or any(label not in (0,1) for label in labels) or any(
            not isinstance(row,(list,tuple)) or len(row)!=len(FEATURES) or any(type(value) not in (int,float) or not isfinite(value) or abs(value)>1e12 for value in row) for row in rows):raise ValueError('Use 20-10,000 complete finite feature rows with matching binary labels.')
    if kind=='statistical':model=fit_statistical(rows)
    elif kind=='isolation_forest':model=fit_isolation(rows,rng)
    elif kind=='local_outlier_factor':model=fit_lof(rows,rng)
    elif kind in ('random_forest','extra_trees'):model=fit_forest(rows,labels,rng,kind=='extra_trees')
    elif kind=='gradient_boosting':model=fit_boosting(rows,labels)
    else:raise ValueError('Unsupported offline algorithm.')
    return {**model,'features':list(FEATURES),'feature_version':FEATURE_VERSION,'implementation':'bounded-python-v1'}


def tree_value(tree,row,path=False):
    depth=0
    while 'v' not in tree:
        tree=tree['l'] if row[tree['f']]<=tree['t'] else tree['r'];depth+=1
    return depth+path_normalizer(tree['v']) if path else tree['v']


def predict_one(model,row):
    kind=model['kind']
    if kind in ('random_forest','extra_trees'):return mean(tree_value(tree,row) for tree in model['trees'])
    if kind=='gradient_boosting':return sigmoid(model['bias']+model['learning_rate']*sum(tree_value(tree,row) for tree in model['trees']))
    if kind=='isolation_forest':
        denominator=max(1e-12,path_normalizer(model['sample_size']))
        return 2**(-mean(tree_value(tree,row,True) for tree in model['trees'])/denominator)
    if kind=='statistical':
        z=max(0,max((row[i]-model['centers'][i])/model['scales'][i] for i in RISK_DIMS))
        return 1-exp(-min(40,z)/3)
    scaled=[(row[i]-model['centers'][i])/model['scales'][i] for i in RISK_DIMS]
    nearest=sorted((distance(scaled,other),index) for index,other in enumerate(model['references']))[:model['k']]
    density=model['k']/max(1e-9,sum(max(value,model['kdist'][index]) for value,index in nearest))
    lof=mean(model['density'][index] for _,index in nearest)/max(1e-12,density)
    return max(0,min(1,1-1/max(1,lof)))


def validate_model(model):
    if not isinstance(model,dict) or model.get('kind') not in ALGORITHMS or model.get('features')!=list(FEATURES) or model.get('feature_version')!=FEATURE_VERSION:
        raise ValueError('Fraud model uses an unsupported algorithm or feature schema.')
    count=0
    def finite(value,bound=1e12):return type(value) in (int,float) and isfinite(value) and abs(value)<=bound
    def tree(node,depth=0):
        nonlocal count
        count+=1
        if count>100000 or depth>16 or not isinstance(node,dict):raise ValueError('Model tree exceeds bounded limits.')
        if set(node)=={'v'}:
            if not finite(node['v']) or model['kind'] in ('random_forest','extra_trees') and not 0<=node['v']<=1:raise ValueError('Invalid tree leaf.')
            if model['kind']=='isolation_forest' and (type(node['v']) is not int or not 1<=node['v']<=256):raise ValueError('Invalid isolation leaf.')
        elif set(node)=={'f','t','l','r'} and type(node['f']) is int and 0<=node['f']<len(FEATURES) and finite(node['t']):
            tree(node['l'],depth+1);tree(node['r'],depth+1)
        else:raise ValueError('Invalid tree node.')
    kind=model['kind']
    if kind in ('random_forest','extra_trees','isolation_forest','gradient_boosting'):
        minimum=0 if kind=='gradient_boosting' else 1
        if not isinstance(model.get('trees'),list) or not minimum<=len(model['trees'])<=128:raise ValueError('Invalid forest size.')
        for node in model['trees']:tree(node)
    if kind=='gradient_boosting' and (not finite(model.get('bias')) or not finite(model.get('learning_rate')) or not 0<model['learning_rate']<=1):raise ValueError('Invalid boosting parameters.')
    if kind=='isolation_forest' and (type(model.get('sample_size')) is not int or not 2<=model['sample_size']<=256):raise ValueError('Invalid isolation sample size.')
    if kind in ('statistical','local_outlier_factor'):
        for field in ('centers','scales'):
            if not isinstance(model.get(field),list) or len(model[field])!=len(FEATURES) or not all(finite(v) for v in model[field]):raise ValueError('Invalid scaling values.')
        if any(v<1e-12 for v in model['scales']):raise ValueError('Invalid model scales.')
    if kind=='local_outlier_factor':
        references=model.get('references')
        if not isinstance(references,list) or not 2<=len(references)<=256 or type(model.get('k')) is not int or not 1<=model['k']<len(references):raise ValueError('Invalid LOF reference sample.')
        if any(not isinstance(row,list) or len(row)!=len(RISK_DIMS) or not all(finite(v) for v in row) for row in references):raise ValueError('Invalid LOF features.')
        for field in ('density','kdist'):
            if not isinstance(model.get(field),list) or len(model[field])!=len(references) or not all(finite(v) and v>=0 for v in model[field]):raise ValueError('Invalid LOF density.')
    return model


def compare_models(splits,scope='synthetic',budget=25,progress=None):
    if scope not in ('synthetic','company') or not isinstance(splits,dict) or set(splits)!= {'training','validation','test'}:raise ValueError('Use a supported scope and three chronological cohorts.')
    train,validation,test=[splits[key] for key in ('training','validation','test')]
    for name,rows in splits.items():
        if not rows or len(rows)>10000 or any(not isinstance(row,dict) or not isinstance(row.get('features'),list) or len(row['features'])!=len(FEATURES) or row.get('label') not in (0,1)
                or any(type(value) not in (int,float) or not isfinite(value) or abs(value)>1e12 for value in row['features']) for row in rows):raise ValueError('All chronological cohorts need complete finite features and binary outcomes.')
        if not any(row['label'] for row in rows) or all(row['label'] for row in rows):raise ValueError('Both outcomes are required in every evaluation cohort.')
    validation_start = min(row['date'] for row in validation)
    test_start = min(row['date'] for row in test)
    if max(row['date'] for row in train)>=validation_start or max(row['date'] for row in validation)>=test_start:raise ValueError('Chronological cohorts must not overlap.')
    if any(row.get('known_on',row['date'])>=validation_start for row in train):raise ValueError('A training outcome was unavailable before validation began.')
    if any(row.get('known_on',row['date'])>=test_start for row in validation):raise ValueError('A validation outcome was unavailable before test began.')
    if scope=='company' and any(not row.get('available_on') or row['available_on']>row['date'] for rows in splits.values() for row in rows):raise ValueError('Company replay requires source availability on the target date.')
    if len({row['id'] for rows in splits.values() for row in rows})!=sum(len(rows) for rows in splits.values()):raise ValueError('Repeated target IDs across evaluation cohorts.')
    x=[row['features'] for row in train];y=[row['label'] for row in train]
    val_y=[row['label'] for row in validation];test_y=[row['label'] for row in test]
    val_rules=[row['rule_score']>=60 for row in validation];test_rules=[row['rule_score']>=60 for row in test]
    rule_val=metrics(val_y,val_rules,[row['rule_score']/100 for row in validation]);rule_test=metrics(test_y,test_rules,[row['rule_score']/100 for row in test])
    results={};models={};test_cache={}
    for kind in ALGORITHMS:
        if progress:progress(kind)
        began=perf_counter();model=fit_model(kind,x,y);validate_model(model);fit_seconds=perf_counter()-began
        val_scores=[predict_one(model,row['features']) for row in validation]
        threshold,validation_metrics=threshold_for(val_y,val_scores,budget=budget)
        combined_threshold,combined_validation=threshold_for(val_y,val_scores,val_rules,budget)
        began=perf_counter();test_scores=[predict_one(model,row['features']) for row in test];predict_seconds=perf_counter()-began
        model_test=metrics(test_y,[score>=threshold for score in test_scores],test_scores)
        combined_test=metrics(test_y,[rule or score>=combined_threshold for rule,score in zip(test_rules,test_scores)],
                              [max(float(rule),score) for rule,score in zip(test_rules,test_scores)])
        combined_allowed=(combined_validation['f1']>=rule_val['f1']+.02 and combined_validation['false_alerts_per_1000']<=budget and combined_validation['precision']>=.6)
        results[kind]={'validation':validation_metrics,'test':model_test,'combined_validation':combined_validation,'combined_test':combined_test,
                       'threshold':threshold,'combined_threshold':combined_threshold,'combined_improved_on_validation':combined_allowed,
                       'fit_seconds':round(fit_seconds,4),'prediction_seconds_per_1000':round(predict_seconds*1000/max(1,len(test)),4)}
        models[kind]=model
        test_cache[kind]=test_scores
    # Selection is sealed using validation only. Test results are reported after this choice and never tune it.
    eligible = [name for name in results if results[name]['combined_improved_on_validation']]
    comparison = 'combined_validation' if eligible else 'validation'
    selected = max(eligible or results, key=lambda name: (
        results[name][comparison]['f1'], results[name][comparison]['precision'],
        -results[name][comparison]['false_alerts_per_1000'], name))
    result=results[selected]
    report={'scope':scope,'feature_version':FEATURE_VERSION,'implementation':'bounded-python-v1','rules_validation':rule_val,'rules_test':rule_test,
        'algorithms':results,'selected':selected,'false_alert_budget_per_1000':budget,'combined_allowed':result['combined_improved_on_validation'],
        'splits':{key:{'cases':len(rows),'positives':sum(row['label'] for row in rows),'from':min(row['date'] for row in rows),'through':max(row['date'] for row in rows)} for key,rows in splits.items()},
        'dataset_hash':digest([[row['id'],row['date'],row['features'],row['label']] for rows in (train,validation,test) for row in rows]),
        'cohort_hash':digest([[phase,row['id'],row['date'],row.get('available_on'),row.get('known_on'),row['rule_score']] for phase in ('training','validation','test') for row in splits[phase]]),
        'threshold_protocol':'exact-validation-cutoffs-v1','algorithm_selection':comparison,
        'deployment_ready':False,'selection_basis':'Every distinct validation decision cutoff is evaluated with equal scores kept together. Select a qualifying combined method on validation when available, otherwise the best stand-alone method on validation. Held-out test results are used for the final assessment.',
        'limitations':['Synthetic results do not validate company fraud detection.','Scores are not calibrated fraud probabilities.','The screening benchmark does not measure bank/relationship/integrity investigations.',
                      'Implementations are bounded standard-library versions, not scikit-learn estimators.','False alerts per 1,000 uses all evaluated transactions as its denominator.']}
    family_groups={}
    for index,row in enumerate(test):family_groups.setdefault(row.get('family','unspecified'),[]).append(index)
    report['test_by_family']={family:{'rules':metrics([test_y[i] for i in indices],[test_rules[i] for i in indices]),
        'model':metrics([test_y[i] for i in indices],[test_cache[selected][i]>=result['threshold'] for i in indices],[test_cache[selected][i] for i in indices])}
        for family,indices in family_groups.items()}
    artifact={'model':models[selected],'threshold':result['threshold'],'combined_threshold':result['combined_threshold'],'scope':scope,'report_hash':digest(report),
              'reference_vector':[median(column) for column in zip(*x)]}
    return artifact,report


def profile_unlabelled(rows,progress=None):
    if not isinstance(rows,list) or len(rows)>10000 or any(not isinstance(row,dict) or not isinstance(row.get('features'),list) or len(row['features'])!=len(FEATURES)
        or any(type(value) not in (int,float) or not isfinite(value) or abs(value)>1e12 for value in row['features']) for row in rows):raise ValueError('Use at most 10,000 complete finite original feature rows.')
    if len({row['id'] for row in rows})!=len(rows):raise ValueError('An outlier profile cannot contain duplicate target IDs.')
    if len(rows)<100:raise ValueError('An outlier profile needs at least 100 original payment records.')
    ordered=sorted(rows,key=lambda row:(row['date'],row['id']))
    days=sorted({row['date'] for row in ordered})
    if len(days)<5:raise ValueError('An outlier profile needs at least five payment dates.')
    cutoff=days[max(0,int(len(days)*.7)-1)]
    train=[row for row in ordered if row['date']<=cutoff];heldout=[row for row in ordered if row['date']>cutoff]
    if len(train)<50 or len(heldout)<20:raise ValueError('Outlier profile needs 50 earlier and 20 later records.')
    results={};models={};scores_by_model={}
    x=[row['features'] for row in train]
    for kind in ('statistical','isolation_forest','local_outlier_factor'):
        if progress:progress(kind)
        began=perf_counter();model=fit_model(kind,x,[0]*len(x));validate_model(model)
        scores=[predict_one(model,row['features']) for row in heldout]
        results[kind]={'heldout_cases':len(scores),'median_score':median(scores),'p95_score':sorted(scores)[min(len(scores)-1,int(.95*len(scores)))],
                       'seconds':round(perf_counter()-began,4),'performance_metrics':None}
        models[kind]=model;scores_by_model[kind]=scores
    # Fixed exploration algorithm; there are no labels with which to select the "best fraud detector".
    chosen='isolation_forest';scores=scores_by_model[chosen];threshold=sorted(scores)[min(len(scores)-1,int(.98*len(scores)))]
    exploration=sorted(zip(scores,heldout),key=lambda pair:(-pair[0],pair[1]['id']))[:30]
    report={'scope':'company_unsupervised','feature_version':FEATURE_VERSION,'implementation':'bounded-python-v1','selected':chosen,
        'algorithms':results,'deployment_ready':False,'combined_allowed':False,'training_cases':len(train),'heldout_cases':len(heldout),
        'training_through':cutoff,'heldout_from':min(row['date'] for row in heldout),
        'training_fingerprint':digest([[row['id'],row['date'],row['features'],row.get('source_hash')] for row in train]),
        'exploration':[{'payment_id':row['id'],'paid_on':row['date'],'anomaly_score':score} for score,row in exploration],
        'dataset_hash':digest([[row['id'],row['date'],row['features']] for row in ordered]),
        'limitations':['No confirmed outcomes: precision, recall, F1, average precision and false-alert rates cannot be measured.',
                      'This is retrospective ledger-date exploration, not a historical deployment replay.','Anomaly scores are not fraud probabilities.',
                      'No risk fusion or activation is allowed from this profile.']}
    artifact={'model':models[chosen],'threshold':threshold,'combined_threshold':threshold,'scope':'company_unsupervised','report_hash':digest(report),
              'reference_vector':[median(column) for column in zip(*x)]}
    return artifact,report
