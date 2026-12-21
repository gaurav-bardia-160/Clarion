# Payment Watch AlgorithmTests subset. No database or company access.
import unittest,math,json
from unittest.mock import patch
from copy import deepcopy
from fraud_ml import *
from fraud_features import FEATURES,FEATURE_VERSION,digest
from fraud_synthetic import synthetic_splits
class AlgorithmTests(unittest.TestCase):
    def rows(self,count=60):
        return [[float((i*(j+1))%17)/17 for j in range(len(FEATURES))] for i in range(count)]

    def test_metrics_report_confusion_and_false_alerts_per_all_transactions(self):
        result=metrics([1,1,0,0],[1,0,1,0],[.9,.4,.6,.2])
        self.assertEqual([result[k] for k in ('tp','fn','fp','tn')],[1,1,1,1]);self.assertEqual(result['f1'],.5)
        self.assertEqual(result['false_alerts_per_1000'],250)

    def test_average_precision_groups_equal_scores_and_is_rank_based(self):
        self.assertAlmostEqual(average_precision([1,0,1,0],[.9,.8,.7,.6]),5/6)
        self.assertEqual(average_precision([1,0,1,0],[.5]*4),.5)
        self.assertIsNone(average_precision([0,0],[.9,.1]))

    def test_threshold_budget_can_choose_no_extra_alerts(self):
        threshold,result=threshold_for([0,0,1],[.9,.8,.7],budget=0)
        self.assertEqual(threshold,1.01);self.assertEqual(result['fp'],0)
        threshold,result=threshold_for([0,0,1],[.9,.8,.7],[1,0,0],budget=0)
        self.assertEqual(threshold,1.01);self.assertEqual(result['fp'],1) # rules cannot be erased by fusion

    def test_all_six_algorithms_serialize_finite_reproducible_predictions(self):
        x=self.rows();y=[int(i%5==0) for i in range(len(x))]
        for kind in ALGORITHMS:
            with self.subTest(kind=kind):
                model=fit_model(kind,x,y);validate_model(model);loaded=json.loads(json.dumps(model))
                scores=[predict_one(loaded,row) for row in x[:5]]
                self.assertTrue(all(math.isfinite(value) and 0<=value<=1 for value in scores))
                self.assertEqual(model,fit_model(kind,x,y))

    def test_identical_features_are_valid_for_lof_and_bias_only_boosting(self):
        x=[[0.0]*len(FEATURES) for _ in range(32)];y=[0,1]*16
        for kind in ('gradient_boosting','local_outlier_factor','isolation_forest'):
            model=fit_model(kind,x,y);validate_model(model);self.assertTrue(math.isfinite(predict_one(model,x[0])))
        self.assertEqual(fit_model('gradient_boosting',x,y)['trees'],[])

    def test_malformed_nan_infinite_and_mismatched_training_rows_are_rejected(self):
        for x,y in [(self.rows(10),[0]*10),(self.rows(),[0]),([[float('nan')]*len(FEATURES)]*30,[0]*30),([[float('inf')]*len(FEATURES)]*30,[0]*30)]:
            with self.assertRaises(ValueError):fit_model('random_forest',x,y)

    def test_model_payloads_reject_nonfinite_values_deep_trees_and_wrong_features(self):
        model=fit_model('statistical',self.rows(),[0]*60)
        for damaged in [{**model,'features':[]},{**model,'scales':[0]*len(FEATURES)},{**model,'centers':[float('nan')]*len(FEATURES)}]:
            with self.assertRaises(ValueError):validate_model(damaged)
        forest=fit_model('extra_trees',self.rows(),[0,1]*30);forest['trees']=[{'v':1.1}]
        with self.assertRaises(ValueError):validate_model(forest)
        tree={'v':.5}
        for _ in range(18):tree={'f':0,'t':0,'l':tree,'r':{'v':.5}}
        forest['trees']=[tree]
        with self.assertRaises(ValueError):validate_model(forest)

    def cohorts(self):
        result={}
        for key,month in [('training','01'),('validation','04'),('test','07')]:
            result[key]=[{'id':f'{key}-{i}','date':f'2025-{month}-{i//3+1:02}',
                'features':[i/30]+[0.0]*(len(FEATURES)-1),'label':int(i>=20),'rule_score':0,'available_on':f'2025-{month}-01'} for i in range(30)]
        return result

    def test_date_overlap_repeated_ids_and_late_labels_are_rejected(self):
        for issue in ('date','id','known','availability'):
            rows=self.cohorts()
            if issue=='date':rows['training'][0]['date']='2025-04-01'
            elif issue=='id':rows['test'][0]['id']=rows['training'][0]['id']
            elif issue=='known':rows['training'][0]['known_on']='2025-04-01'
            else:rows['training'][0]['available_on']='2026-01-01'
            with self.subTest(issue=issue),self.assertRaises(ValueError):compare_models(rows,'company')

    def test_test_outcomes_cannot_influence_algorithm_or_threshold_selection(self):
        rows=self.cohorts();changed=deepcopy(rows)
        for row in changed['test']:row['label']=1-row['label']
        model=fit_model('statistical',self.rows(),[0]*60)
        with patch('fraud_ml.fit_model',return_value=model),patch('fraud_ml.predict_one',side_effect=lambda m,x:x[0]):
            artifact,a=compare_models(rows);other,b=compare_models(changed)
        self.assertEqual(a['selected'],b['selected']);self.assertEqual(artifact['threshold'],other['threshold'])
        self.assertNotEqual(a['algorithms'][a['selected']]['test']['f1'],b['algorithms'][b['selected']]['test']['f1'])

    def test_unlabelled_exploration_has_no_fake_outcome_metrics_or_release(self):
        rows=[{'id':str(i),'date':f'2026-01-{i//5+1:02}','features':row} for i,row in enumerate(self.rows(120))]
        artifact,report=profile_unlabelled(rows)
        self.assertFalse(report['deployment_ready']);self.assertFalse(report['combined_allowed'])
        self.assertTrue(all(row['performance_metrics'] is None for row in report['algorithms'].values()))
        self.assertEqual(report['selected'],'isolation_forest');self.assertTrue(report['exploration'])

    def test_synthetic_episodes_have_independent_dates_and_no_labels_in_features(self):
        splits=synthetic_splits(.05)
        self.assertLess(max(row['date'] for row in splits['training']),min(row['date'] for row in splits['validation']))
        self.assertEqual(len({row['id'] for rows in splits.values() for row in rows}),sum(map(len,splits.values())))
        self.assertTrue(all(len(row['features'])==len(FEATURES) for rows in splits.values() for row in rows))
        self.assertTrue(any(row['label'] for row in splits['training']))

    def test_frozen_reference_feature_fingerprint_matches_the_current_protocol(self):
        reference={'dataset_hash': '57eca55fde2cac52c3978dce729b47e1cc0e21a1677188163f625a00159d2719'}
        splits=synthetic_splits()
        fingerprint=digest([[row['id'],row['date'],row['features'],row['label']] for rows in splits.values() for row in rows])
        self.assertEqual(reference['dataset_hash'],fingerprint)


if __name__=='__main__':unittest.main()
