const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000'

export interface PredictionInput {
  age: number
  gender: string
  tenure: number
  usage_frequency: number
  support_calls: number
  payment_delay: number
  subscription_type: string
  contract_length: string
  total_spend: number
  last_interaction: number
}

export interface PredictionResult {
  prediction_id: number
  customer_id: number
  prediction: number
  churn_prob: number
  retain_prob: number
  risk_tier: 'HIGH' | 'MEDIUM' | 'LOW'
  description: string
  recommendations: string[]
  model_version: string
  predicted_at: string
}

export interface LoggedPrediction {
  id: number
  customer_id: number
  churn_probability: number
  retention_rate: number
  risk_tier: string
  predicted_at: string
  actual_outcome: number | null
  gender: string
  age: number
  tenure: number
  subscription_type: string
  contract_length: string
  usage_frequency: number
  last_interaction: number
  support_calls: number
  payment_delay: number
  total_spend: number
}

export interface Stats {
  total_predictions: number
  high_risk: number
  medium_risk: number
  low_risk: number
  avg_churn_prob: number
  avg_retention_rate: number
  model_accuracy: number | null
  model_version: string
}

export async function predict(input: PredictionInput): Promise<PredictionResult> {
  const res = await fetch(`${BASE}/api/v1/predict`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function getPredictions(
  limit = 50,
  risk_tier?: string
): Promise<{ predictions: LoggedPrediction[] }> {
  const params = new URLSearchParams({ limit: String(limit) })
  if (risk_tier) params.append('risk_tier', risk_tier)
  const res = await fetch(`${BASE}/api/v1/predictions?${params}`)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function getStats(): Promise<Stats> {
  const res = await fetch(`${BASE}/api/v1/stats`)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function recordOutcome(
  predictionId: number,
  actuallyChrned: number,
  interventionType: string,
  notes?: string
) {
  const res = await fetch(`${BASE}/api/v1/outcome/${predictionId}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      actually_churned: actuallyChrned,
      intervention_type: interventionType,
      notes: notes || '',
    }),
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}
