# IrokoTV Churn Prediction — Next.js Frontend

This is the browser-based dashboard for the IrokoTV Customer Retention and Churn Prediction System.
It connects to the Flask backend (iroko_backend/) via a REST API.

---

## Three views

| View | What it does |
|---|---|
| **Overview** | KPI cards, risk distribution bar chart, pie chart, recent predictions table |
| **Predict** | Subscriber profile form → calls Flask → shows churn ring, probability bars, retention recommendations |
| **History** | All logged predictions, filterable by risk tier, with inline outcome recording (feedback loop) |

---

## Setup

### 1. Make sure the Flask backend is running first
```bash
cd ../iroko_backend
python app.py
# API now available at http://localhost:5000
```

### 2. Install dependencies
```bash
npm install
```

### 3. Run the dev server
```bash
npm run dev
# Dashboard available at http://localhost:3000
```

---

## Environment

The API URL is set in `.env.local`:
```
NEXT_PUBLIC_API_URL=http://localhost:5000
```

For production deployment, change this to your deployed Flask server URL.

---

## Project structure

```
src/
├── app/
│   ├── layout.tsx      ← Root layout, font imports
│   ├── page.tsx        ← Main dashboard (all three views)
│   └── globals.css     ← Design tokens, animations, component styles
└── lib/
    └── api.ts          ← All Flask API calls (predict, getStats, getPredictions, recordOutcome)
```

---

## How the prediction flow works

1. User fills in the subscriber profile form (Predict view)
2. On submit, `api.ts → predict()` sends a POST to `Flask /api/v1/predict`
3. Flask preprocesses the input (same pipeline as the notebook), runs the RF+XGB Ensemble, and returns:
   - `churn_prob`, `retain_prob`, `risk_tier`, `recommendations`
   - `prediction_id` and `customer_id` (already saved to SQLite)
4. The dashboard renders the animated churn ring, probability bars, and retention actions
5. Later, in History view, you can record what actually happened (churned/retained) against any prediction
   — this feeds the model accuracy validation loop described in Section 4.7.4
