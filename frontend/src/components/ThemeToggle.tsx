import { memo } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemeMode } from "../context/ThemeContext";

const OPTIONS: ReadonlyArray<{
  mode: ThemeMode;
  label: string;
  Icon: typeof Sun;
}> = [
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "system", label: "System", Icon: Monitor },
];

export const ThemeToggle = memo(function ThemeToggle({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { themeMode, setThemeMode } = useTheme();

  return (
    <div
      className="theme-toggle"
      role="radiogroup"
      aria-label="Color theme"
    >
      {OPTIONS.map(({ mode, label, Icon }) => {
        const checked = themeMode === mode;
        return (
          <button
            key={mode}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            className={`theme-toggle-btn ${checked ? "is-active" : ""}`}
            onClick={() => setThemeMode(mode)}
          >
            <Icon size={13} aria-hidden="true" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
});
