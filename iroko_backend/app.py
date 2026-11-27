"""
IrokoTV Customer Retention & Churn Prediction System
Flask Backend — Section 4.7.3 (API Endpoint Specification)

Serves the trained RF+XGB Soft Voting Ensemble via a REST API.
All predictions are logged to SQLite (prediction_log table — Section 4.3.3).

Run:
    python app.py

Endpoints:
    POST /api/v1/predict        — generate a churn prediction
    GET  /api/v1/predictions    — retrieve logged predictions (dashboard feed)
    PUT  /api/v1/outcome/<id>   — record actual outcome (feedback loop)
    GET  /api/v1/stats          — aggregate stats for dashboard KPI cards
    GET  /api/v1/health         — health check

Feature set (from feature_names.json — 15 features):
    Numerical  : Age, Tenure, Usage Frequency, Support Calls, Payment Delay,
                 Total Spend, Last Interaction
    Engineered : SpendPerMonth, EngagementScore, TenureGroup
    Encoded    : Gender_Male, Subscription Type_Premium, Subscription Type_Standard,
                 Contract Length_Monthly, Contract Length_Quarterly
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import json
import numpy as np
import pandas as pd
import sqlite3
import os
from datetime import datetime

# ── App setup ──────────────────────────────────────────────────────────────
app = Flask(__name__)
CORS(app)

# ── Paths ──────────────────────────────────────────────────────────────────
BASE_DIR      = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH    = os.path.join(BASE_DIR, 'model.pkl')
SCALER_PATH   = os.path.join(BASE_DIR, 'scaler.pkl')
FEATURES_PATH = os.path.join(BASE_DIR, 'feature_names.json')
DB_PATH       = os.path.join(BASE_DIR, 'iroko_churn.db')

# ── Load model artefacts (Table 4.3) ──────────────────────────────────────
print("Loading model artefacts...")

model = joblib.load(MODEL_PATH)
scaler = joblib.load(SCALER_PATH)

with open(FEATURES_PATH) as f:
    FEATURE_NAMES = json.load(f)

print(f"  model.pkl loaded          ({type(model).__name__})")
print(f"  scaler.pkl loaded")
print(f"  feature_names.json loaded ({len(FEATURE_NAMES)} features)")
print(f"  Features: {FEATURE_NAMES}")


# ── Database setup (Section 4.3.3) ────────────────────────────────────────
def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """
    SQL schema — Section 4.3.3.
    Tables: customers, prediction_log, retention_outcomes
    """
    conn = get_db()
    cur  = conn.cursor()

    # ── customers ──────────────────────────────────────────────────────────
    cur.execute("""
        CREATE TABLE IF NOT EXISTS customers (
            id                  INTEGER PRIMARY KEY AUTOINCREMENT,
            age                 INTEGER,
            gender              TEXT,
            tenure              INTEGER,
            usage_frequency     INTEGER,
            support_calls       INTEGER,
            payment_delay       INTEGER,
            subscription_type   TEXT,
            contract_length     TEXT,
            total_spend         REAL,
            last_interaction    INTEGER,
            spend_per_month     REAL,       -- engineered: Total Spend / Tenure
            engagement_score    REAL,       -- engineered: Usage Frequency / Last Interaction
            tenure_group        INTEGER,    -- engineered: 0-3 loyalty bucket
            created_at          TEXT DEFAULT (datetime('now'))
        )
    """)

    # ── prediction_log ─────────────────────────────────────────────────────
    cur.execute("""
        CREATE TABLE IF NOT EXISTS prediction_log (
            id                  INTEGER PRIMARY KEY AUTOINCREMENT,
            customer_id         INTEGER REFERENCES customers(id),
            churn_probability   REAL NOT NULL,
            retention_rate      REAL NOT NULL,
            risk_tier           TEXT NOT NULL,
            model_version       TEXT DEFAULT 'RF+XGB-Ensemble-v1',
            predicted_at        TEXT DEFAULT (datetime('now')),
            actual_outcome      INTEGER DEFAULT NULL,
            outcome_recorded_at TEXT DEFAULT NULL
        )
    """)

    # ── retention_outcomes ─────────────────────────────────────────────────
    cur.execute("""
        CREATE TABLE IF NOT EXISTS retention_outcomes (
            id                INTEGER PRIMARY KEY AUTOINCREMENT,
            prediction_id     INTEGER REFERENCES prediction_log(id),
            customer_id       INTEGER REFERENCES customers(id),
            intervention_type TEXT,
            actually_churned  INTEGER,
            recorded_at       TEXT DEFAULT (datetime('now')),
            notes             TEXT
        )
    """)

    conn.commit()
    conn.close()
    print("Database initialised — tables: customers, prediction_log, retention_outcomes")


# ── Numerical features that need scaling (indices 0–9 in FEATURE_NAMES) ───
NUMERICAL_FEATURES = [
    'Age', 'Tenure', 'Usage Frequency', 'Support Calls', 'Payment Delay',
    'Total Spend', 'Last Interaction', 'SpendPerMonth', 'EngagementScore', 'TenureGroup'
]


# ── Preprocessing helper ───────────────────────────────────────────────────
def preprocess_input(raw: dict) -> pd.DataFrame:
    """
    Replicates the notebook preprocessing pipeline exactly:

    Input fields (from the frontend form):
        age, gender, tenure, usage_frequency, support_calls,
        payment_delay, subscription_type, contract_length,
        total_spend, last_interaction

    Steps:
        1. Build raw row with correct column names
        2. Compute engineered features (SpendPerMonth, EngagementScore, TenureGroup)
        3. Manual binary encoding — matches notebook's drop_first=True exactly
           (get_dummies on a single row silently drops all categories — do NOT use it)
        4. Reindex to FEATURE_NAMES (fills any missing columns with 0)
        5. Apply StandardScaler to all 15 columns — model was trained on scaled data
    """
    # Step 1 — raw row (matching notebook column names exactly)
    row = {
        'Age'               : int(raw.get('age', 30)),
        'Gender'            : raw.get('gender', 'Male'),
        'Tenure'            : int(raw.get('tenure', 12)),
        'Usage Frequency'   : int(raw.get('usage_frequency', 10)),
        'Support Calls'     : int(raw.get('support_calls', 0)),
        'Payment Delay'     : int(raw.get('payment_delay', 0)),
        'Subscription Type' : raw.get('subscription_type', 'Basic'),
        'Contract Length'   : raw.get('contract_length', 'Annual'),
        'Total Spend'       : float(raw.get('total_spend', 100.0)),
        'Last Interaction'  : int(raw.get('last_interaction', 30)),
    }

    df = pd.DataFrame([row])

    # Step 2 — engineered features (Section 4.2.3)
    tenure = row['Tenure']
    df['SpendPerMonth'] = round(
        row['Total Spend'] / tenure if tenure > 0 else 0.0, 4
    )

    last = row['Last Interaction']
    raw_engagement = row['Usage Frequency'] / last if last > 0 else 0.0
    df['EngagementScore'] = round(min(raw_engagement, 10.0), 4)

    def tenure_bucket(months):
        if months <= 6:   return 0   # New
        if months <= 12:  return 1   # Developing
        if months <= 24:  return 2   # Established
        return 3                     # Loyal

    df['TenureGroup'] = tenure_bucket(tenure)

    # Step 3 — manual binary encoding (matches notebook's drop_first=True exactly)
    # FIX: pd.get_dummies with drop_first=True on a single-row DataFrame silently
    # drops ALL categories (nothing to compare against), so every binary column
    # becomes 0 regardless of actual input. Manual encoding avoids this.
    df['Gender_Male']                = 1 if row['Gender'] == 'Male'              else 0
    df['Subscription Type_Premium']  = 1 if row['Subscription Type'] == 'Premium'  else 0
    df['Subscription Type_Standard'] = 1 if row['Subscription Type'] == 'Standard' else 0
    df['Contract Length_Monthly']    = 1 if row['Contract Length'] == 'Monthly'    else 0
    df['Contract Length_Quarterly']  = 1 if row['Contract Length'] == 'Quarterly'  else 0
    df.drop(columns=['Gender', 'Subscription Type', 'Contract Length'], inplace=True)

    # Step 4 — align to training feature set (fills any missing columns with 0)
    df = df.reindex(columns=FEATURE_NAMES, fill_value=0)

    # Step 5 — scale all 15 columns using the fitted StandardScaler
    # The scaler was fitted on all 15 columns and the model was trained on
    # that scaled output, so we must match exactly here.
    df = pd.DataFrame(
        scaler.transform(df),
        columns=FEATURE_NAMES
    )

    return df


# ── Risk tier logic (Section 3.4) ─────────────────────────────────────────
def assign_risk_tier(prob: float) -> dict:
    if prob >= 0.70:
        return {
            'risk_tier': 'HIGH',
            'description': 'This subscriber is at high risk of cancelling.',
            'recommendations': [
                'Immediate personalised outreach — contact within 24 hours.',
                'Offer a tailored discount or temporary subscription upgrade.',
                'Assign a dedicated retention agent if CLV warrants it.',
            ]
        }
    elif prob >= 0.40:
        return {
            'risk_tier': 'MEDIUM',
            'description': 'This subscriber shows early disengagement signals.',
            'recommendations': [
                'Trigger an automated personalised re-engagement email.',
                'Surface new Nollywood releases aligned with their viewing history.',
                'Send a satisfaction survey to identify pain points.',
            ]
        }
    else:
        return {
            'risk_tier': 'LOW',
            'description': 'This subscriber is currently engaged and stable.',
            'recommendations': [
                'No active intervention needed at this time.',
                'Continue standard platform quality and content investment.',
                'Monitor for changes in usage frequency at next scoring cycle.',
            ]
        }


# ── Routes ─────────────────────────────────────────────────────────────────

@app.route('/api/v1/health', methods=['GET'])
def health():
    return jsonify({'status': 'ok', 'model': 'RF+XGB-Ensemble-v1'}), 200


@app.route('/api/v1/predict', methods=['POST'])
def predict():
    """
    POST /api/v1/predict
    Body (JSON):
        age, gender, tenure, usage_frequency, support_calls,
        payment_delay, subscription_type, contract_length,
        total_spend, last_interaction
    Returns:
        prediction, churn_prob, retain_prob, risk_tier, recommendations
    Also logs customer + prediction to SQLite.
    """
    raw = request.get_json(force=True)
    if not raw:
        return jsonify({'error': 'Request body must be JSON.'}), 400

    try:
        # Preprocess input
        X = preprocess_input(raw)

        # Predict
        churn_prob  = round(float(model.predict_proba(X)[0][1]), 4)
        retain_prob = round(1 - churn_prob, 4)
        prediction  = int(model.predict(X)[0])

        # Risk tier + recommendations
        tier_info = assign_risk_tier(churn_prob)

        # Persist to DB
        conn = get_db()
        cur  = conn.cursor()

        tenure = int(raw.get('tenure', 1))
        last   = int(raw.get('last_interaction', 1))

        spend_per_month  = round(float(raw.get('total_spend', 0)) / tenure if tenure > 0 else 0.0, 4)
        engagement_score = round(int(raw.get('usage_frequency', 0)) / last if last > 0 else 0.0, 4)

        def tenure_bucket(m):
            return 0 if m <= 6 else (1 if m <= 12 else (2 if m <= 24 else 3))

        tenure_group = tenure_bucket(tenure)

        # Insert customer snapshot
        cur.execute("""
            INSERT INTO customers
              (age, gender, tenure, usage_frequency, support_calls,
               payment_delay, subscription_type, contract_length,
               total_spend, last_interaction,
               spend_per_month, engagement_score, tenure_group)
            VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
        """, (
            raw.get('age'),
            raw.get('gender'),
            raw.get('tenure'),
            raw.get('usage_frequency'),
            raw.get('support_calls'),
            raw.get('payment_delay'),
            raw.get('subscription_type'),
            raw.get('contract_length'),
            raw.get('total_spend'),
            raw.get('last_interaction'),
            spend_per_month,
            engagement_score,
            tenure_group,
        ))
        customer_id = cur.lastrowid

        # Insert prediction log
        cur.execute("""
            INSERT INTO prediction_log
              (customer_id, churn_probability, retention_rate, risk_tier)
            VALUES (?,?,?,?)
        """, (customer_id, churn_prob, retain_prob, tier_info['risk_tier']))
        prediction_id = cur.lastrowid

        conn.commit()
        conn.close()

        return jsonify({
            'prediction_id'  : prediction_id,
            'customer_id'    : customer_id,
            'prediction'     : prediction,
            'churn_prob'     : churn_prob,
            'retain_prob'    : retain_prob,
            'risk_tier'      : tier_info['risk_tier'],
            'description'    : tier_info['description'],
            'recommendations': tier_info['recommendations'],
            'model_version'  : 'RF+XGB-Ensemble-v1',
            'predicted_at'   : datetime.utcnow().isoformat(),
        }), 200

    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/v1/predictions', methods=['GET'])
def get_predictions():
    """
    GET /api/v1/predictions?limit=50&risk_tier=HIGH
    Returns logged predictions for the dashboard table.
    """
    limit     = int(request.args.get('limit', 50))
    risk_tier = request.args.get('risk_tier', None)

    conn = get_db()
    cur  = conn.cursor()

    if risk_tier:
        cur.execute("""
            SELECT p.id, p.customer_id, p.churn_probability, p.retention_rate,
                   p.risk_tier, p.model_version, p.predicted_at, p.actual_outcome,
                   c.gender, c.age, c.tenure, c.subscription_type,
                   c.usage_frequency, c.last_interaction, c.support_calls,
                   c.payment_delay, c.contract_length, c.total_spend
            FROM prediction_log p
            JOIN customers c ON c.id = p.customer_id
            WHERE p.risk_tier = ?
            ORDER BY p.predicted_at DESC
            LIMIT ?
        """, (risk_tier.upper(), limit))
    else:
        cur.execute("""
            SELECT p.id, p.customer_id, p.churn_probability, p.retention_rate,
                   p.risk_tier, p.model_version, p.predicted_at, p.actual_outcome,
                   c.gender, c.age, c.tenure, c.subscription_type,
                   c.usage_frequency, c.last_interaction, c.support_calls,
                   c.payment_delay, c.contract_length, c.total_spend
            FROM prediction_log p
            JOIN customers c ON c.id = p.customer_id
            ORDER BY p.predicted_at DESC
            LIMIT ?
        """, (limit,))

    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return jsonify({'count': len(rows), 'predictions': rows}), 200


@app.route('/api/v1/outcome/<int:prediction_id>', methods=['PUT'])
def record_outcome(prediction_id):
    """
    PUT /api/v1/outcome/<prediction_id>
    Body: { "actually_churned": 1, "intervention_type": "discount", "notes": "..." }
    Records the real-world outcome — feeds the feedback loop (Section 4.7.4).
    """
    body = request.get_json(force=True)
    if body is None or 'actually_churned' not in body:
        return jsonify({'error': 'Body must include actually_churned (0 or 1).'}), 400

    actually_churned  = int(body['actually_churned'])
    intervention_type = body.get('intervention_type', 'none')
    notes             = body.get('notes', '')

    conn = get_db()
    cur  = conn.cursor()

    cur.execute("""
        UPDATE prediction_log
        SET actual_outcome = ?, outcome_recorded_at = datetime('now')
        WHERE id = ?
    """, (actually_churned, prediction_id))

    cur.execute("SELECT customer_id FROM prediction_log WHERE id = ?", (prediction_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        return jsonify({'error': f'Prediction {prediction_id} not found.'}), 404

    cur.execute("""
        INSERT INTO retention_outcomes
          (prediction_id, customer_id, intervention_type, actually_churned, notes)
        VALUES (?,?,?,?,?)
    """, (prediction_id, row['customer_id'], intervention_type, actually_churned, notes))

    conn.commit()
    conn.close()

    return jsonify({
        'message'         : 'Outcome recorded successfully.',
        'prediction_id'   : prediction_id,
        'actually_churned': actually_churned,
    }), 200


@app.route('/api/v1/stats', methods=['GET'])
def get_stats():
    """
    GET /api/v1/stats
    Returns aggregate KPI stats for the dashboard summary cards.
    """
    conn = get_db()
    cur  = conn.cursor()

    cur.execute("SELECT COUNT(*) as total FROM prediction_log")
    total = cur.fetchone()['total']

    cur.execute("SELECT COUNT(*) as n FROM prediction_log WHERE risk_tier = 'HIGH'")
    high = cur.fetchone()['n']

    cur.execute("SELECT COUNT(*) as n FROM prediction_log WHERE risk_tier = 'MEDIUM'")
    medium = cur.fetchone()['n']

    cur.execute("SELECT COUNT(*) as n FROM prediction_log WHERE risk_tier = 'LOW'")
    low = cur.fetchone()['n']

    cur.execute("SELECT AVG(churn_probability) as avg_churn FROM prediction_log")
    avg_churn = cur.fetchone()['avg_churn'] or 0.0

    cur.execute("SELECT AVG(retention_rate) as avg_retain FROM prediction_log")
    avg_retain = cur.fetchone()['avg_retain'] or 0.0

    cur.execute("""
        SELECT COUNT(*) as n,
               SUM(CASE WHEN actual_outcome = ROUND(churn_probability) THEN 1 ELSE 0 END) as correct
        FROM prediction_log
        WHERE actual_outcome IS NOT NULL
    """)
    resolved = cur.fetchone()
    model_accuracy = (
        round(resolved['correct'] / resolved['n'], 4)
        if resolved['n'] > 0 else None
    )

    conn.close()

    return jsonify({
        'total_predictions' : total,
        'high_risk'         : high,
        'medium_risk'       : medium,
        'low_risk'          : low,
        'avg_churn_prob'    : round(avg_churn, 4),
        'avg_retention_rate': round(avg_retain, 4),
        'model_accuracy'    : model_accuracy,
        'model_version'     : 'RF+XGB-Ensemble-v1',
    }), 200


# ── Boot ───────────────────────────────────────────────────────────────────
if __name__ == '__main__':
    init_db()
    print("\nIrokoTV Churn Prediction API running at http://localhost:5000")
    print("Endpoints:")
    print("  POST /api/v1/predict")
    print("  GET  /api/v1/predictions")
    print("  PUT  /api/v1/outcome/<id>")
    print("  GET  /api/v1/stats")
    print("  GET  /api/v1/health\n")
    app.run(debug=True, port=5000)