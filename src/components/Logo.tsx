/**
 * Amphora logo: a thick, upright outline amphora (rim, neck band, round belly
 * with two bands, footed base, looped handles). Uses currentColor so it follows the theme.
 * The favicon is the Aquarius glyph ♒ instead: public/favicon.svg.
 */
export default function Logo({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="logo"
      fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      {/* rim */}
      <path d="M10 3 H22" />
      {/* body: flared neck into a round belly */}
      <path d="M11 3 Q13.6 5.4 13.1 9 C12.6 11.6 6.4 13.4 6.4 19.6 C6.4 24 9.8 27 12.6 27.5 H19.4 C22.2 27 25.6 24 25.6 19.6 C25.6 13.4 19.4 11.6 18.9 9 Q18.4 5.4 21 3" />
      {/* neck band */}
      <path d="M13.1 9.2 H18.9" />
      {/* belly bands */}
      <path d="M6.8 17.2 Q16 18.3 25.2 17.2" />
      <path d="M7.3 21.6 Q16 22.7 24.7 21.6" />
      {/* handles */}
      <path d="M12.7 6 C9.2 4.4 5.9 6.4 7.1 9.6 C7.8 11.4 9.2 12.4 10 13.2" />
      <path d="M19.3 6 C22.8 4.4 26.1 6.4 24.9 9.6 C24.2 11.4 22.8 12.4 22 13.2" />
      {/* foot */}
      <path d="M13.6 27.6 L13.1 29.4 M18.4 27.6 L18.9 29.4" />
      <path d="M10.6 29.4 H21.4" />
    </svg>
  );
}
