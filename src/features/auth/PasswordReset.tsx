import { useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";

export function PasswordReset({ onCancel }: { onCancel: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const origin = window.location.origin;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(
        email,
        { redirectTo: `${origin}/` },
      );
      if (resetError) setError(resetError.message);
      else
        setMessage(
          "If an account exists for that email, a password-reset link is on its way.",
        );
    } catch {
      setError(
        "Could not request a password reset. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="password-reset panel">
      <div className="section-heading">
        <div>
          <span className="eyebrow">ACCOUNT RECOVERY</span>
          <h2>Reset password</h2>
        </div>
      </div>
      <form onSubmit={(event) => void submit(event)}>
        <label>
          Email
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="success-message" role="status">
          {message}
        </p>
        <div className="mission-actions">
          <button className="primary" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </section>
  );
}
