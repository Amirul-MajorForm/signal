'use client'

import { ToolPage } from '@/components/ToolPage'
import { LandscapeForm, LandscapeView, ProfileForm, ProfileView } from '@/components/social'

export default function Tool() {
  return (
    <ToolPage
      tool="instagram"
      renderForm={(mode, launch, busy) =>
        mode === 'profile' ? <ProfileForm platform="instagram" launch={launch} busy={busy} /> : <LandscapeForm platform="instagram" launch={launch} busy={busy} />
      }
      renderResult={(run, launch) => (run.mode === 'profile' ? <ProfileView run={run} /> : <LandscapeView run={run} launch={launch} />)}
    />
  )
}
