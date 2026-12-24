// The preset icons a canvas section can show before its name (names from
// src/data/icons.js), in the order its icon picker lists them. The server
// takes the same names over MCP (add_section, update_node).
export const SECTION_ICONS = [
  ['star', 'Star'],
  ['heart', 'Heart'],
  ['bolt', 'Bolt'],
  ['spark', 'Spark'],
  ['bulb', 'Idea'],
  ['trophy', 'Trophy'],
  ['calendar', 'Calendar'],
  ['clock', 'Clock'],
  ['list-checks', 'Tasks'],
  ['kanban', 'Board'],
  ['history', 'Log'],
  ['chart', 'Chart'],
  ['users', 'People'],
  ['user', 'Person'],
  ['comment', 'Chat'],
  ['mail', 'Mail'],
  ['send', 'Send'],
  ['globe', 'Web'],
  ['book', 'Book'],
  ['file', 'File'],
  ['folder', 'Folder'],
  ['database', 'Data'],
  ['receipt', 'Money'],
  ['key', 'Key'],
  ['image', 'Picture'],
  ['film', 'Video'],
  ['music', 'Sound'],
  ['cube', '3D'],
  ['code', 'Code'],
  ['palette', 'Design'],
  ['camera', 'Camera'],
  ['puzzle', 'Puzzle'],
  ['bot', 'Agent'],
  ['map', 'Map'],
  ['compass', 'Compass'],
  ['home', 'Home'],
];
const NAMES = new Set(SECTION_ICONS.map(([k]) => k));
/** The icon a section shows with none picked: the toolbar's Section. */
export const SECTION_ICON = 'frame';
/** Whether `name` is one of the preset icons. */
export const isSectionIcon = (name) => NAMES.has(name);
