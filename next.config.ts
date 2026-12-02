import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  // Remote thumbnails go through /api/proxy, so no remote image config is needed.
  poweredByHeader: false,
}

export default nextConfig
