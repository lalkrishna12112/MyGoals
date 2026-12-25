import { useEffect, useState } from "react";
import { Screen } from "../../ui/Screen";

type Settings = {
  morningEnabled: boolean;
  morningTime: string;
  eveningEnabled: boolean;
  eveningTime: string;
  weeklyEnabled: boolean;
  weeklyTime: string;
  weeklyDay: number;
};

const storageKey = (userId: string) => `life-os-notifications:${userId}`;

export function NotificationSettingsPage({ userId }: { userId: string }) {
  const [settings, setSettings] = useState<Settings>({
    morningEnabled: false,
    morningTime: "08:00",
    eveningEnabled: false,
    eveningTime: "21:00",
    weeklyEnabled: false,
    weeklyTime: "18:00",
    weeklyDay: 0,
  });
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification === "undefined" ? "denied" : Notification.permission,
  );
  const [message, setMessage] = useState("");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey(userId));
      if (saved) setSettings(JSON.parse(saved) as Settings);
    } catch {
      /* retain defaults */
    }
  }, [userId]);

  function save(next: Settings) {
    setSettings(next);
    localStorage.setItem(storageKey(userId), JSON.stringify(next));
    setMessage("Reminder preferences saved on this device.");
  }
  async function requestPermission() {
    if (typeof Notification === "undefined") {
      setMessage("This browser does not support notifications.");
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    setMessage(
      result === "granted"
        ? "Notification permission granted. Exact delivery may still be delayed by the operating system."
        : "Notification permission was not granted.",
    );
  }

  return (
    <Screen title="Notifications">
      <p className="page-lede">
        Use optional reminders. Web Push delivery varies by browser and Android
        version; exact times are not guaranteed.
      </p>
      <section className="settings-panel">
        <h2>Permission</h2>
        <p>
          Status:{" "}
          <strong>
            {typeof Notification === "undefined" ? "unsupported" : permission}
          </strong>
        </p>
        {typeof Notification !== "undefined" && permission !== "granted" && (
          <button
            className="secondary-button"
            onClick={() => void requestPermission()}
          >
            Enable browser notifications
          </button>
        )}
      </section>
      <section className="settings-panel">
        <h2>Morning reminder</h2>
        <label>
          <span>Enable</span>
          <input
            type="checkbox"
            checked={settings.morningEnabled}
            onChange={(event) =>
              save({ ...settings, morningEnabled: event.target.checked })
            }
          />
        </label>
        <label>
          Time
          <input
            type="time"
            value={settings.morningTime}
            onChange={(event) =>
              save({ ...settings, morningTime: event.target.value })
            }
          />
        </label>
      </section>
      <section className="settings-panel">
        <h2>Evening reminder</h2>
        <label>
          <span>Enable</span>
          <input
            type="checkbox"
            checked={settings.eveningEnabled}
            onChange={(event) =>
              save({ ...settings, eveningEnabled: event.target.checked })
            }
          />
        </label>
        <label>
          Time
          <input
            type="time"
            value={settings.eveningTime}
            onChange={(event) =>
              save({ ...settings, eveningTime: event.target.value })
            }
          />
        </label>
      </section>
      <section className="settings-panel">
        <h2>Weekly review</h2>
        <label>
          <span>Enable</span>
          <input
            type="checkbox"
            checked={settings.weeklyEnabled}
            onChange={(event) =>
              save({ ...settings, weeklyEnabled: event.target.checked })
            }
          />
        </label>
        <div className="form-row">
          <label>
            Day
            <select
              value={settings.weeklyDay}
              onChange={(event) =>
                save({ ...settings, weeklyDay: Number(event.target.value) })
              }
            >
              <option value={0}>Sunday</option>
              <option value={1}>Monday</option>
              <option value={2}>Tuesday</option>
              <option value={3}>Wednesday</option>
              <option value={4}>Thursday</option>
              <option value={5}>Friday</option>
              <option value={6}>Saturday</option>
            </select>
          </label>
          <label>
            Time
            <input
              type="time"
              value={settings.weeklyTime}
              onChange={(event) =>
                save({ ...settings, weeklyTime: event.target.value })
              }
            />
          </label>
        </div>
      </section>
      <p className="success-message" role="status">
        {message}
      </p>
      <p className="sync-note">
        This version stores preferences locally and does not claim scheduled
        server push delivery.
      </p>
    </Screen>
  );
}
