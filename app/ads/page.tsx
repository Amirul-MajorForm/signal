import { Suspense } from 'react'
import Tool from './tool'

export default function Page() {
  return (
    <Suspense>
      <Tool />
    </Suspense>
  )
}
