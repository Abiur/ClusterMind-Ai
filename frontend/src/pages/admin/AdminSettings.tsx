import { useState } from "react";

function Toggle({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch"
      aria-checked={enabled}
      onClick={() => onChange(!enabled)}
      className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors"
      style={{ background: enabled ? "var(--color-primary)" : "var(--color-outline-variant)" }}
    >
      <span
        className="inline-block h-5 w-5 transform rounded-full bg-background shadow transition-transform"
        style={{ transform: enabled ? "translateX(20px)" : "translateX(2px)" }}
      />
    </button>
  );
}

function SettingRow({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-outline-variant py-4 last:border-0">
      <div>
        <p className="font-label-sm text-[12px] text-on-surface">{title}</p>
        <p className="font-label-xs text-[10px] text-on-surface-variant mt-0.5">{desc}</p>
      </div>
      {children}
    </div>
  );
}

function Card({ icon, title, children }: { icon: string; title: string; children: React.ReactNode }) {
  return (
    <div className="card-surface rounded p-6">
      <div className="flex items-center gap-2.5 mb-2">
        <span className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center">
          <span className="material-symbols-outlined text-[16px] text-primary">{icon}</span>
        </span>
        <h2 className="font-label-sm text-[13px] uppercase tracking-wider text-on-surface">{title}</h2>
      </div>
      <div>{children}</div>
    </div>
  );
}

export default function AdminSettings() {
  const [emailAlerts, setEmailAlerts] = useState(true);
  const [jobAlerts, setJobAlerts] = useState(true);
  const [weeklyReport, setWeeklyReport] = useState(false);
  const [twoFactor, setTwoFactor] = useState(true);
  const [autoLogout, setAutoLogout] = useState(false);
  const [autoScale, setAutoScale] = useState(true);
  const [maintenance, setMaintenance] = useState(false);
  const [maxGpu, setMaxGpu] = useState("8");
  const [saved, setSaved] = useState(false);

  function handleSave() {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="page-title">Admin Settings</h1>
          <p className="page-subtitle">Configure notifications, security, and cluster defaults.</p>
        </div>
        <button
          onClick={handleSave}
          className={`btn-interactive flex items-center gap-2 font-label-sm text-[11px] uppercase tracking-wider px-4 py-2.5 rounded transition-all ${
            saved ? "bg-[#3ddc84] text-black" : "bg-primary text-on-primary hover:opacity-90"
          }`}
        >
          <span className="material-symbols-outlined text-[16px]">{saved ? "check" : "save"}</span>
          {saved ? "Saved" : "Save Changes"}
        </button>
      </div>

      <div className="grid gap-6 max-w-3xl">
        <Card icon="notifications" title="Notifications">
          <SettingRow title="Email alerts" desc="Receive email notifications for critical cluster events.">
            <Toggle enabled={emailAlerts} onChange={setEmailAlerts} />
          </SettingRow>
          <SettingRow title="Job status alerts" desc="Notify when training jobs complete or fail.">
            <Toggle enabled={jobAlerts} onChange={setJobAlerts} />
          </SettingRow>
          <SettingRow title="Weekly usage report" desc="Get a summary of GPU utilization every Monday.">
            <Toggle enabled={weeklyReport} onChange={setWeeklyReport} />
          </SettingRow>
        </Card>

        <Card icon="verified_user" title="Security">
          <SettingRow title="Two-factor authentication" desc="Require a second factor for all admin logins.">
            <Toggle enabled={twoFactor} onChange={setTwoFactor} />
          </SettingRow>
          <SettingRow title="Auto-logout after inactivity" desc="Sign out idle admin sessions after 30 minutes.">
            <Toggle enabled={autoLogout} onChange={setAutoLogout} />
          </SettingRow>
        </Card>

        <Card icon="dns" title="Cluster Defaults">
          <SettingRow title="Auto-scaling" desc="Automatically provision GPUs when demand is high.">
            <Toggle enabled={autoScale} onChange={setAutoScale} />
          </SettingRow>
          <SettingRow title="Maintenance mode" desc="Pause new job scheduling across all clusters.">
            <Toggle enabled={maintenance} onChange={setMaintenance} />
          </SettingRow>
          <SettingRow title="Max GPUs per operator" desc="Default allocation ceiling for new operators.">
            <input
              type="number"
              min={0}
              value={maxGpu}
              onChange={(e) => setMaxGpu(e.target.value)}
              className="w-20 bg-surface-container-lowest border border-outline-variant rounded px-2 py-1.5 text-right font-label-sm text-[12px] text-on-surface outline-none focus:border-primary"
            />
          </SettingRow>
        </Card>
      </div>
    </div>
  );
}
