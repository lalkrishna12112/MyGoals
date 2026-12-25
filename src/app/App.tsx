import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { ChartNoAxesColumn, Sun, Target, User, Wallet } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { daysTo2030 } from '../lib/days';
import { SignIn } from '../features/auth/SignIn';
import { Screen } from '../ui/Screen';

const tabs = [
  ['/', 'Today', Sun], ['/goals', 'Goals', Target], ['/progress', 'Progress', ChartNoAxesColumn],
  ['/wealth', 'Wealth', Wallet], ['/profile', 'Profile', User],
] as const;

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, s) => { setSession(s); setReady(true); });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <Screen title="Connect Supabase"><p>Add your project URL and publishable key to <code>.env.local</code>, then restart. The README has the steps.</p></Screen>;
  if (!ready) return <Screen title="Loading"><p>Checking your sign-in.</p></Screen>;
  if (!session) return <SignIn />;

  return (
    <>
      <Routes>
        <Route path="/" element={<Screen title="Today">
          <p className="countdown"><strong>{daysTo2030(new Date()).toLocaleString()}</strong> days until 2030</p>
          <p>Your daily missions will appear here in Phase 2.</p></Screen>} />
        <Route path="/goals" element={<Screen title="Goals"><p>Goals and milestones arrive in Phase 3.</p></Screen>} />
        <Route path="/progress" element={<Screen title="Progress"><p>Your progress views arrive in Phase 3.</p></Screen>} />
        <Route path="/wealth" element={<Screen title="Wealth"><p>Net worth tracking arrives in Phase 6.</p></Screen>} />
        <Route path="/profile" element={<Screen title="Profile"><p>{session.user.email}</p>
          <button onClick={() => void supabase?.auth.signOut()}>Sign out</button></Screen>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <nav aria-label="Main">
        {tabs.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end><Icon aria-hidden size={22} />{label}</NavLink>
        ))}
      </nav>
    </>
  );
}
