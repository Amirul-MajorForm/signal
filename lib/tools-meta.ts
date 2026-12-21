// Tool registry for the UI: names, routes and modes. Add a tool here to put it in the sidebar.
import type { ToolId } from './types'

export interface ToolMode { id: string; label: string; hint: string }
export interface ToolMeta { id: ToolId; name: string; href: string; description: string; platform?: string; modes: ToolMode[]; /** Not a single tool: kept out of the tools menu */ composite?: boolean }

export const TOOLS: ToolMeta[] = [
  {
    id: 'reviews', name: 'Google Reviews', href: '/reviews',
    description: 'What real customers praise and complain about, with pitch angles backed by quotes.',
    platform: 'google',
    modes: [{ id: 'scan', label: 'Reviews', hint: 'Google Maps reviews for a keyword and location' }],
  },
  {
    id: 'search', name: 'Google Search', href: '/search',
    description: 'Who ranks for a keyword, how they position themselves, and the gaps a client can own.',
    platform: 'google',
    modes: [{ id: 'serp', label: 'Search results', hint: 'Organic and paid results for a keyword' }],
  },
  {
    id: 'trends', name: 'Google Trends', href: '/trends',
    description: 'How search interest moves over time, where it is highest, and the searches rising fastest.',
    platform: 'google',
    modes: [{ id: 'explore', label: 'Trends', hint: 'Search interest for up to 5 terms, compared on one scale' }],
  },
  {
    id: 'tiktok', name: 'TikTok', href: '/tiktok',
    description: 'What is getting views for a hashtag, keyword or account, or a deep dive into one profile.',
    platform: 'tiktok',
    modes: [
      { id: 'landscape', label: 'Landscape', hint: 'Up to 100 videos for a #hashtag, keyword or @account in one market' },
      { id: 'profile', label: 'Profile deep-dive', hint: 'Content pillars, hooks and verdict for one @account' },
    ],
  },
  {
    id: 'instagram', name: 'Instagram', href: '/instagram',
    description: 'Caption patterns and themes across a hashtag, or a deep dive into one profile.',
    platform: 'instagram',
    modes: [
      { id: 'landscape', label: 'Landscape', hint: 'Up to 50 posts for a #hashtag or @account in one market' },
      { id: 'profile', label: 'Profile deep-dive', hint: 'Content pillars, hooks and verdict for one @account' },
    ],
  },
  {
    id: 'ads', name: 'Competitor Ads', href: '/ads',
    description: 'Competitor creative on Meta and Google, scored and summarised into a strategy read.',
    platform: 'meta',
    modes: [
      { id: 'meta-brand', label: 'Meta: brand', hint: 'All ads from one Facebook page, scored' },
      { id: 'meta-category', label: 'Meta: category', hint: 'Every advertiser running ads for a keyword' },
      { id: 'google-ads', label: 'Google', hint: 'Ads from one advertiser on Google Ads Transparency Center' },
    ],
  },
  {
    id: 'brand', name: 'Brand reports', href: '/brand', composite: true,
    description: 'Runs every tool you have inputs for, then Claude writes one consolidated report for pitch prep.',
    modes: [{ id: 'report', label: 'Brand report', hint: 'Brand report' }],
  },
]

/** The single tools, for the sidebar and Overview */
export const SINGLE_TOOLS = TOOLS.filter(t => !t.composite)

export const toolById = (id: string) => TOOLS.find(t => t.id === id)
export const modeLabel = (tool: string, mode: string) => toolById(tool)?.modes.find(m => m.id === mode)?.label ?? mode
