// Viewer IDs listed here are always VIP and never see ads, regardless of their stored row.
const COMPLIMENTARY_VIP_VIEWER_IDS = new Set(['72e0db1f-e79a-471c-8190-e4d3dd4b8292'])

export function isComplimentaryVip(viewerId: string | null | undefined): boolean {
  return typeof viewerId === 'string' && COMPLIMENTARY_VIP_VIEWER_IDS.has(viewerId.toLowerCase())
}
