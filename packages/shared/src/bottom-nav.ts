/** What the phone's bottom bar offers between "Start" and "Menü"; each user picks one. */
export const BOTTOM_NAVS = ['inventory', 'explore'] as const
export type BottomNav = (typeof BOTTOM_NAVS)[number]
