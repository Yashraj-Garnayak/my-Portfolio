// The hero's own sphere render, miniature (made by source/make_logo.py). Plain img: next/image would re-encode the animation.
// Reduced motion gets the still; hover swaps in the 3x file via CSS (.brand:hover .logo).
export default function Logo() {
  return (
    <picture>
      <source srcSet="/logo/sphere-still.webp" media="(prefers-reduced-motion: reduce)" />
      <img className="logo" src="/logo/sphere.webp" alt="" width="34" height="34" decoding="async" />
    </picture>
  );
}
