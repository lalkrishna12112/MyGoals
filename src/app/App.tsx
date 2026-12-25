import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { ChartNoAxesColumn, Sun, Target, User, Wallet } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { SignIn } from "../features/auth/SignIn";
import { Today } from "../features/daily-planner/Today";
import { GoalsPage } from "../features/goals/GoalsPage";
import { GoalDetailPage } from "../features/goals/GoalDetailPage";
import { ProgressPage } from "../features/progress/ProgressPage";
import { SyncStatus } from "../features/sync/SyncStatus";
import { Screen } from "../ui/Screen";
import { ProfilePage } from "../features/profile/ProfilePage";
import { WealthPage } from "../features/wealth/WealthPage";
import { LifePillarsPage } from "../features/life-pillars/LifePillarsPage";
import { NotificationSettingsPage } from "../features/notifications/NotificationSettingsPage";

const tabs = [
  ["/", "Today", Sun],
  ["/goals", "Goals", Target],
  ["/progress", "Progress", ChartNoAxesColumn],
  ["/wealth", "Wealth", Wallet],
  ["/profile", "Profile", User],
] as const;

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      setReady(true);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase)
    return (
      <Screen title="Connect Supabase">
        <p>
          Add your project URL and publishable key to <code>.env.local</code>,
          then restart. The README has the steps.
        </p>
      </Screen>
    );
  if (!ready)
    return (
      <Screen title="Loading">
        <p>Checking your sign-in.</p>
      </Screen>
    );
  if (!session) return <SignIn />;

  return (
    <>
      <Routes>
        <Route path="/" element={<Today userId={session.user.id} />} />
        <Route path="/goals" element={<GoalsPage userId={session.user.id} />} />
        <Route
          path="/goals/:goalId"
          element={<GoalDetailPage userId={session.user.id} />}
        />
        <Route
          path="/progress"
          element={<ProgressPage userId={session.user.id} />}
        />
        <Route
          path="/wealth"
          element={<WealthPage userId={session.user.id} />}
        />
        <Route
          path="/profile"
          element={
            <ProfilePage
              userId={session.user.id}
              email={session.user.email ?? "Unknown"}
            />
          }
        />
        <Route
          path="/life-pillars"
          element={<LifePillarsPage userId={session.user.id} />}
        />
        <Route
          path="/settings/notifications"
          element={<NotificationSettingsPage userId={session.user.id} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <nav aria-label="Main">
        {tabs.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end>
            <Icon aria-hidden size={22} />
            {label}
          </NavLink>
        ))}
      </nav>
      <SyncStatus userId={session.user.id} />
    </>
  );
}
