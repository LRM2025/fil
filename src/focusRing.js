/* Focus rings show only while the person moves with Tab: html[data-tabbing]
   is set when a Tab moves focus and cleared at the next pointer press. On
   its own, Chrome's :focus-visible also turns on for any key pressed after a
   click (a shortcut, Space or an arrow that scrolls, Escape, Delete) and for
   focus a script moves after a key, which drew rings over buttons, tabs and
   scroll areas mid-shortcut. Text fields never take the ring: they show
   their own focus. The CSS gates every ring with :where(html[data-tabbing]).

   Self-contained, so static pages inline it: `(${trackTabbing})(document)`. */
export function trackTabbing(doc) {
  var root = doc.documentElement;
  var tab = null;
  doc.addEventListener(
    'keydown',
    function (e) {
      tab = e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey ? e : null;
    },
    true,
  );
  // Capture, so the attribute is there before the element's own focus
  // listeners run. A Tab a handler took (indenting, cycling layers) moves
  // no focus by itself.
  doc.addEventListener(
    'focus',
    function () {
      if (tab && !tab.defaultPrevented) root.setAttribute('data-tabbing', '');
      tab = null;
    },
    true,
  );
  doc.addEventListener(
    'pointerdown',
    function () {
      root.removeAttribute('data-tabbing');
      tab = null;
    },
    true,
  );
}
