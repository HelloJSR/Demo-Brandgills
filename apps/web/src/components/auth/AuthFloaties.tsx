// Playful floating accents for the auth screens (light theme only — hidden
// in dark mode by auth-light.css). Purely decorative.
const FLOATIES = [
  { emoji: "✨", className: "f1" },
  { emoji: "🎉", className: "f2" },
  { emoji: "💛", className: "f3" },
  { emoji: "📸", className: "f4" },
  { emoji: "⭐", className: "f5" },
];

export function AuthFloaties() {
  return (
    <div className="auth-floaties" aria-hidden="true">
      {FLOATIES.map((f) => (
        <span key={f.className} className={`auth-floaty ${f.className}`}>
          {f.emoji}
        </span>
      ))}
      <span className="auth-blob b1" />
      <span className="auth-blob b2" />
    </div>
  );
}
