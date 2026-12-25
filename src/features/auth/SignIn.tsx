import { useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { PasswordReset } from "./PasswordReset";

export function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [resetOpen, setResetOpen] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError("");
    try {
      const credentials = { email, password };
      const { data, error } = creating
        ? await supabase.auth.signUp(credentials)
        : await supabase.auth.signInWithPassword(credentials);
      if (error) setError(error.message);
      else if (!data.session)
        setError("Check your email to confirm your account, then sign in.");
    } catch {
      setError("Could not connect. Check your internet and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <h1>Build your 2030, one day at a time</h1>
      <form onSubmit={submit}>
        <label>
          Email
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            minLength={8}
            value={password}
            autoComplete={creating ? "new-password" : "current-password"}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {creating ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => {
            setCreating(!creating);
            setError("");
          }}
        >
          {creating ? "I already have an account" : "Create a new account"}
        </button>
      </form>
      {!resetOpen && (
        <button type="button" onClick={() => setResetOpen(true)}>
          Forgot password?
        </button>
      )}
      {resetOpen && <PasswordReset onCancel={() => setResetOpen(false)} />}
    </main>
  );
}
