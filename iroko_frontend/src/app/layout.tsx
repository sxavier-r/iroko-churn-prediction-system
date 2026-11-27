import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'IrokoTV — Churn Prediction System',
  description: 'Customer Retention and Churn Prediction Dashboard',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
