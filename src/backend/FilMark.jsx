/** Fil's cube, as in public/favicon.svg. */
export default function FilMark(props) {
  return (
    <svg
      viewBox="4 3 24 27"
      width="18"
      height="18"
      aria-hidden="true"
      {...props}
    >
      <path d="m16 5 10 6-10 6-10-6z" fill="#efb36c" />
      <path d="m6 11 10 6v11L6 22z" fill="#ef7d9b" />
      <path d="m26 11-10 6v11l10-6z" fill="#82c1ee" />
    </svg>
  );
}
