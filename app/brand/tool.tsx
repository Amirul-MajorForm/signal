'use client'

import { ToolPage } from '@/components/ToolPage'
import { BrandForm, BrandProgress, BrandReportView } from '@/components/brand'

export default function Tool() {
  return (
    <ToolPage
      tool="brand"
      formTitle="New brand report"
      renderForm={(_m, launch, busy) => <BrandForm launch={launch} busy={busy} />}
      renderRunning={run => <BrandProgress run={run} />}
      renderResult={run => <BrandReportView run={run} />}
    />
  )
}
