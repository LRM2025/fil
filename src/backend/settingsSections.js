/* Settings' sections (Settings.jsx), in order down its left: each the id
   the menus, ⌘K and an “Add key” button open it on. */
export const SECTIONS = [
  { id: 'general', label: 'General', icon: 'sliders' },
  { id: 'keys', label: 'API keys', icon: 'key' },
  { id: 'agents', label: 'Agents', icon: 'spark' },
  { id: 'skills', label: 'Skills', icon: 'book' },
  { id: 'usage', label: 'Usage', icon: 'chart' },
  { id: 'about', label: 'About', icon: 'info' },
];

/** The section a request opens on: one of the ids, else General. */
export function sectionOf(to) {
  return SECTIONS.some((s) => s.id === to) ? to : 'general';
}
