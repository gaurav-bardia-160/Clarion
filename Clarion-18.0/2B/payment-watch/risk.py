"""Shared feature extraction and offline inference for unusual payments."""
from collections import defaultdict, deque
from datetime import date
import json
from math import exp, log1p, isfinite
from pathlib import Path
from statistics import median
import unicodedata

FEATURE_NAMES = ('above_invoice', 'unusual_amount', 'recent_count', 'matching_amount',
                 'reference_reused', 'near_invoice_match', 'same_day_count')
MODEL_PATH = Path(__file__).with_name('model').joinpath('payment-risk.json')


def normalized(value):
    return ''.join(c for c in unicodedata.normalize('NFKC', value).casefold() if c.isalnum())


def payment_signals(invoices, payments):
    """Open each day with frozen baselines. Dates alone do not order same-day payments."""
    parties = defaultdict(lambda: deque(maxlen=50))
    recent_dates = defaultdict(deque)
    references = defaultdict(dict)
    reference_amounts = defaultdict(dict)
    latest_matches = defaultdict(dict)
    paid = defaultdict(int)
    invoice_by_id = {invoice['id']: invoice for invoice in invoices}
    by_day = defaultdict(list)
    for payment in payments:
        by_day[payment['paid_on']].append(payment)

    for paid_on, entries in sorted(by_day.items()):
        today = date.fromisoformat(paid_on).toordinal()
        daily = defaultdict(list)
        for payment in entries:
            invoice = invoice_by_id[payment['invoice_id']]
            daily[invoice['party_id'], invoice['direction']].append((payment, invoice))

        for key, group in daily.items():
            party_history = parties[key]
            recent = recent_dates[key]
            while recent and recent[0] < today - 7:
                recent.popleft()
            baseline = median(party_history) if len(party_history) >= 5 else None
            for payment, invoice in sorted(group, key=lambda row: row[0]['id']):
                amount = payment['amount']
                invoice_key = normalized(invoice['invoice_number'])
                # For same-day ties, stable ID order makes comparison reproducible.
                # "Earlier" in the baseline always means a strictly earlier date.
                previous = latest_matches[key].get((amount, invoice_key)) if invoice_key else None
                previous_ref = references[key].get(payment['reference'])
                previous_equal_ref = reference_amounts[key].get((payment['reference'], amount))
                near_invoice = bool(previous and today - previous[0] <= 3)
                near_ref = bool(previous_equal_ref and today - previous_equal_ref[0] <= 3)
                near_matches = [match for valid, match in ((near_invoice, previous), (near_ref, previous_equal_ref)) if valid]
                matched = near_matches[0][1] if near_matches else None
                paid_before = paid[invoice['id']]
                paid[invoice['id']] += amount
                features = (
                    min(4.0, max(0.0, (amount + paid_before - invoice['amount']) / invoice['amount'])),
                    min(4.0, log1p(max(0.0, amount / baseline - 1))) if baseline else 0.0,
                    log1p(len(recent)),
                    float(amount in party_history),
                    float(previous_ref is not None),
                    float(near_invoice or near_ref),
                    log1p(len(group) - 1),
                )
                yield payment, invoice, features, matched, previous_ref[1] if previous_ref else None
                references[key][payment['reference']] = (today, payment)
                reference_amounts[key][payment['reference'], amount] = (today, payment)
                if invoice_key:
                    latest_matches[key][amount, invoice_key] = (today, payment)
            party_history.extend(payment['amount'] for payment, _ in group)
            recent.extend([today] * len(group))


def score(model, features):
    total = model['bias'] + sum(weight * (value - mean) / spread for weight, value, mean, spread in
                                zip(model['weights'], features, model['means'], model['scales']))
    return 1 / (1 + exp(-max(-50, min(50, total))))


def load_model():
    if not MODEL_PATH.is_file():
        return None
    if MODEL_PATH.stat().st_size > 2_000_000:
        raise ValueError('The optional model exceeds the 2 MB limit.')
    model = json.loads(MODEL_PATH.read_text(encoding='utf-8'))
    if not isinstance(model, dict) or model.get('features') != list(FEATURE_NAMES):
        raise ValueError('The model uses a different feature list. Retrain it with python train_model.py.')
    for field in ('weights', 'means', 'scales'):
        values = model.get(field)
        if not isinstance(values, list) or len(values) != len(FEATURE_NAMES) or any(type(value) not in (int, float) or not isfinite(value) or abs(value) > 1e6 for value in values):
            raise ValueError('Model coefficients are invalid. Regenerate the model with python train_model.py.')
    if any(value < 1e-12 for value in model['scales']):
        raise ValueError('Model scales must be positive and at least 1e-12.')
    if type(model.get('bias')) not in (int, float) or not isfinite(model['bias']) or abs(model['bias']) > 1e6:
        raise ValueError('Model bias is invalid.')
    if type(model.get('threshold')) not in (int, float) or not isfinite(model['threshold']) or not 0 <= model['threshold'] <= 1:
        raise ValueError('Model threshold must be between zero and one.')
    if not isinstance(model.get('version'), str) or not model['version'].strip():
        raise ValueError('Model version is required.')
    evaluation = model.get('evaluation')
    try:
        test = evaluation['splits']['test']
        metrics = evaluation['test_metrics']
        if type(test['cases']) is not int or type(test['positives']) is not int or not isinstance(metrics, dict):
            raise ValueError('Invalid evaluation metadata.')
        for metric in metrics.values():
            if any(type(metric[key]) not in (int, float) or not isfinite(metric[key]) for key in ('accuracy', 'precision', 'recall', 'false_alerts_per_1000')):
                raise ValueError('Invalid evaluation metric.')
    except (KeyError, TypeError, ValueError, OverflowError):
        model['evaluation'] = None
    return model


def model_reasons(model, features):
    descriptions = {
        1: 'Larger than this party’s typical payment across recent earlier dates',
        2: 'Several other payments for this party in the preceding seven days',
        3: 'This amount matches a payment in the party’s recent history',
        6: 'Several other payments for this party on the same date',
    }
    ranked = []
    for i, description in descriptions.items():
        contribution = model['weights'][i] * (features[i] - model['means'][i]) / model['scales'][i]
        if contribution > 0 and features[i] > 0 and model['weights'][i] > 0:
            ranked.append((contribution, description))
    return [description for _, description in sorted(ranked, reverse=True)[:2]] or [
        'The combination of amount and recent payment activity scored above the review threshold']
