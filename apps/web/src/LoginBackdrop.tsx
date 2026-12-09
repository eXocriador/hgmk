/** Sign-in backdrop: isobars, the wavy lines of a weather map. */
export function LoginBackdrop() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%">
      <defs>
        <pattern id="hgmk-isobars" width="240" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(-6)">
          <path d="M0 22C40 8 80 8 120 22s80 14 120 0" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#hgmk-isobars)" />
    </svg>
  );
}
