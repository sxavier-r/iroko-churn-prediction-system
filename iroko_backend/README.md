# IrokoTV Churn Prediction — Flask Backend

This is the Python backend for the IrokoTV Customer Retention and Churn Prediction System.
It loads the trained RF+XGB Soft Voting Ensemble from the Jupyter notebook, serves predictions
via a REST API, and stores all results in a SQLite database.

---

## Folder Structure

```
iroko_backend/
├── app.py                  ← Flask app (this file)
├── requirements.txt        ← Python dependencies
├── model.pkl               ← Copy here from notebook output
├── scaler.pkl              ← Copy here from notebook output
├── feature_names.json      ← Copy here from notebook output
└── iroko_churn.db          ← Auto-created on first run (SQLite)
```

---

## Setup (one time)

### 1. Copy model artefacts from the notebook folder

After running the Jupyter notebook, three files are generated in the same folder as the notebook:
- `model.pkl`
- `scaler.pkl`
- `feature_names.json`

Copy all three into this `iroko_backend/` folder.

### 2. Create a virtual environment

```bash
python -m venv venv

# Windows
venv\Scripts\activate

# Mac / Linux
source venv/bin/activate
```

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Run the server

```bash
python app.py
```

The API will be available at: **http://localhost:5000**

---

## API Endpoints

### Health check
```
GET /api/v1/health
```

### Predict churn for a subscriber
```
POST /api/v1/predict
Content-Type: application/json

{
  "gender": "Male",
  "age": 34,
  "region": "Africa",
  "subscription_type": "Basic",
  "watch_hours": 12,
  "last_login_days": 45,
  "device": "Mobile",
  "monthly_fee": 5.99,
  "payment_method": "Debit Card",
  "number_of_profiles": 1,
  "avg_watch_time_per_day": 0.4,
  "favorite_genre": "Drama"
}
```

**Response:**
```json
{
  "prediction_id": 1,
  "customer_id": 1,
  "prediction": 1,
  "churn_prob": 0.7823,
  "retain_prob": 0.2177,
  "risk_tier": "HIGH",
  "description": "This subscriber is at high risk of cancelling.",
  "recommendations": [...],
  "model_version": "RF+XGB-Ensemble-v1",
  "predicted_at": "2026-05-17T10:00:00"
}
```

### Get all logged predictions (dashboard feed)
```
GET /api/v1/predictions?limit=50&risk_tier=HIGH
```

### Record actual outcome (feedback loop)
```
PUT /api/v1/outcome/1
Content-Type: application/json

{
  "actually_churned": 1,
  "intervention_type": "discount",
  "notes": "Offered 20% discount — subscriber still cancelled."
}
```

### Dashboard KPI stats
```
GET /api/v1/stats
```

---

## SQL Database Schema (Section 4.3.3)

Three tables are created automatically on first run:

| Table | Purpose |
|---|---|
| `customers` | Subscriber profile snapshot at time of prediction |
| `prediction_log` | Every prediction with churn probability, retention rate, risk tier |
| `retention_outcomes` | Actual outcome recorded ~30 days post-prediction (feedback loop) |

---

## How it connects to the Next.js frontend

The Next.js frontend calls this API using `fetch()`:

```js
// In your Next.js component or API route:
const res = await fetch('http://localhost:5000/api/v1/predict', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(formData)
})
const result = await res.json()
```

For production, replace `localhost:5000` with your deployed Flask server URL.
