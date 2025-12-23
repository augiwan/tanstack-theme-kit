import {
  createContext,
  memo,
  type ReactNode,
  type SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { disableAnimation, getSystemTheme, getTheme, script } from "./script";
import type { ThemeProviderProps, UseThemeProps } from "./types";

const colorSchemes = ["light", "dark"];
const MEDIA = "(prefers-color-scheme: dark)";
const isServer = typeof window === "undefined";
const ThemeContext = createContext<UseThemeProps | undefined>(undefined);
const defaultContext: UseThemeProps = {
  setTheme: () => {
    /* no-op */
  },
  themes: [],
};

export const useTheme = () => useContext(ThemeContext) ?? defaultContext;

export const ThemeProvider = (props: ThemeProviderProps): ReactNode => {
  const context = useContext(ThemeContext);

  // Ignore nested context providers, just passthrough children
  if (context) {
    return props.children;
  }
  return <Theme {...props} />;
};

const defaultThemes = ["light", "dark"];

const Theme = ({
  forcedTheme,
  disableTransitionOnChange = false,
  enableSystem = true,
  enableColorScheme = true,
  storageKey = "theme",
  themes = defaultThemes,
  defaultTheme = enableSystem ? "system" : "light",
  attribute = "data-theme",
  value,
  children,
  nonce,
}: ThemeProviderProps) => {
  const [theme, setThemeState] = useState(() =>
    getTheme(storageKey, defaultTheme)
  );

  const applyClassAttribute = useCallback(
    (name: string | undefined, attrValues: string[]) => {
      const d = document.documentElement;
      d.classList.remove(...attrValues);
      if (name) {
        d.classList.add(name);
      }
    },
    []
  );

  const applyDataAttribute = useCallback(
    (attr: string, name: string | undefined) => {
      const d = document.documentElement;
      if (name) {
        d.setAttribute(attr, name);
      } else {
        d.removeAttribute(attr);
      }
    },
    []
  );

  const applyAttributesToDOM = useCallback(
    (resolved: string) => {
      const attributeList = Array.isArray(attribute) ? attribute : [attribute];
      const attrValues = value ? Object.values(value) : themes;
      const name = value ? value[resolved] : resolved;

      for (const attr of attributeList) {
        if (attr === "class") {
          applyClassAttribute(name, attrValues);
        } else if (attr.startsWith("data-")) {
          applyDataAttribute(attr, name);
        }
      }
    },
    [attribute, themes, value, applyClassAttribute, applyDataAttribute]
  );

  const applyColorScheme = useCallback(
    (resolved: string) => {
      if (!enableColorScheme) {
        return;
      }
      const fallback = colorSchemes.includes(defaultTheme)
        ? defaultTheme
        : null;
      const colorScheme = colorSchemes.includes(resolved) ? resolved : fallback;
      document.documentElement.style.colorScheme = colorScheme || "";
    },
    [enableColorScheme, defaultTheme]
  );

  // apply selected theme function (light, dark, system)
  const applyTheme = useCallback(
    (nextTheme: string | undefined) => {
      if (!nextTheme) {
        return;
      }

      const resolved =
        nextTheme === "system" && enableSystem ? getSystemTheme() : nextTheme;

      const enable = disableTransitionOnChange ? disableAnimation() : null;

      applyAttributesToDOM(resolved);
      applyColorScheme(resolved);

      enable?.();
    },
    [
      enableSystem,
      disableTransitionOnChange,
      applyAttributesToDOM,
      applyColorScheme,
    ]
  );

  // Set theme state and save to local storage
  const setTheme = useCallback(
    (newValue: SetStateAction<string>) => {
      const newTheme =
        typeof newValue === "function" ? newValue(theme ?? "") : newValue;
      setThemeState(newTheme);

      // Save to storage
      try {
        localStorage.setItem(storageKey, newTheme);
      } catch {
        // localStorage might not be available
      }
    },
    [theme, storageKey]
  );

  const handleMediaQuery = useCallback(
    (_event: MediaQueryListEvent | MediaQueryList) => {
      if (theme === "system" && enableSystem && !forcedTheme) {
        applyTheme("system");
      }
    },
    [applyTheme, enableSystem, forcedTheme, theme]
  );

  // Always listen to System preference
  useEffect(() => {
    if (isServer) {
      return;
    }

    const media = window.matchMedia(MEDIA);

    // Intentionally use deprecated listener methods to support iOS 13 and older browsers
    media.addListener(handleMediaQuery);
    handleMediaQuery(media);

    return () => media.removeListener(handleMediaQuery);
  }, [handleMediaQuery]);

  // localStorage event handling, allow to sync theme changes between tabs
  useEffect(() => {
    if (isServer) {
      return;
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key !== storageKey) {
        return;
      }

      // If default theme set, use it if localstorage === null (happens on local storage manual deletion)
      const newTheme = e.newValue || defaultTheme;
      setTheme(newTheme);
    };

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [defaultTheme, setTheme, storageKey]);

  // Whenever theme or forcedTheme changes, apply it
  useEffect(() => {
    applyTheme(forcedTheme ?? theme);
  }, [applyTheme, forcedTheme, theme]);

  const providerValue = useMemo(
    () => ({
      theme,
      setTheme,
      forcedTheme,
      themes: enableSystem ? [...themes, "system"] : themes,
      systemTheme: enableSystem
        ? (getSystemTheme() as "dark" | "light")
        : undefined,
    }),
    [theme, forcedTheme, enableSystem, themes, setTheme]
  );

  return (
    <ThemeContext.Provider value={providerValue}>
      <ThemeScript
        {...{
          forcedTheme,
          storageKey,
          attribute,
          enableSystem,
          enableColorScheme,
          defaultTheme,
          value,
          themes,
          nonce,
        }}
      />
      {children}
    </ThemeContext.Provider>
  );
};

const ThemeScript = memo(
  ({
    forcedTheme,
    storageKey,
    attribute,
    enableSystem,
    enableColorScheme,
    defaultTheme,
    value,
    themes,
    nonce,
  }: Omit<ThemeProviderProps, "children"> & { defaultTheme: string }) => {
    const scriptArgs = JSON.stringify([
      attribute,
      storageKey,
      defaultTheme,
      forcedTheme,
      themes,
      value,
      enableSystem,
      enableColorScheme,
    ]).slice(1, -1);

    return (
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Needed to inject script before hydration
        dangerouslySetInnerHTML={{
          __html: `(${script.toString()})(${scriptArgs})`,
        }}
        nonce={nonce}
        suppressHydrationWarning
      />
    );
  }
);

ThemeScript.displayName = "ThemeScript";

export { script };
