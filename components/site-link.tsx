import Link from 'next/link'
import type { ComponentProps } from 'react'

type SiteLinkProps = ComponentProps<typeof Link>

// Every prefetched <Link> is a full RSC request that runs on the Worker, and
// dense link grids (genre pages, drama cards, the home SEO block) prefetch each
// visible link as soon as it enters the viewport. Site links therefore navigate
// without prefetching; pass prefetch explicitly where a prefetch is worth it.
export function SiteLink({ prefetch = false, ...props }: SiteLinkProps) {
  return <Link prefetch={prefetch} {...props} />
}
