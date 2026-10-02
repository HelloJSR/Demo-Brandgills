// Soft background glow accents for the auth screens (light theme only —
// hidden in dark mode by auth-light.css). Purely decorative.
export function AuthFloaties() {
  return (
    <div className="auth-floaties" aria-hidden="true">
      <span className="auth-blob b1" />
      <span className="auth-blob b2" />
    </div>
  );
}
