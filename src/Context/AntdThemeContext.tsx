import { ConfigProvider, type GlobalToken, theme } from "antd";
import enUS from "antd/locale/en_US";
import fiFI from "antd/locale/fi_FI";
import * as React from "react";
import { useTranslation } from "react-i18next";

/**
 * The type for the theming context payload.
 */
type ThemeContextPayload = {
    setTheme: ((value: "dark" | "light") => void) | null;
    updateBackground: ((token: GlobalToken) => void) | null;
    antdTheme: "dark" | "light";
};

/**
 * The context for the theming.
 */
const ThemeContext = React.createContext<ThemeContextPayload>({
    setTheme: null,
    updateBackground: null,
    antdTheme: "light",
});

type Props = {
    children?: React.ReactNode;
};

/**
 * A custom hook for the theme token.
 */
const { useToken } = theme;

/**
 * A component for the antd theme and locale changing at runtime.
 * @param param0 The children for the component.
 * @returns {JSX.Element} The rendered component.
 */
const AntdThemeProvider = ({ children }: Props) => {
    const [antdTheme, setAntdTheme] = React.useState<"dark" | "light">("light");
    // The antd built-in texts (OK / Cancel buttons, empty tables, pagination) follow the UI language.
    const { i18n } = useTranslation();
    const locale = i18n.language === "fi" ? fiFI : enUS;

    const setTheme = React.useCallback((value: "dark" | "light") => {
        setAntdTheme(value);
    }, []);

    // Updates the background colors of the body and root elements, and the scrollbar colors.
    // Combine this with useEffect hook using useToken hook's return value as a dependency.
    const updateBackground = React.useCallback(
        (token: GlobalToken) => {
            // The scrollbar colors of index.css follow the theme. In dark mode the light primary color is the page
            // background itself, so the thumb takes a brighter step of the primary ramp.
            const dark = antdTheme === "dark";
            const rootStyle = document.documentElement.style;
            rootStyle.setProperty("--scrollbar-thumb", dark ? token.colorPrimaryActive : token.colorPrimaryBorder);
            rootStyle.setProperty("--scrollbar-thumb-hover", dark ? token.colorPrimaryHover : token.colorPrimary);
            const body = document.querySelector("body");
            if (body) {
                body.style.backgroundColor = antdTheme === "dark" ? "black" : "white";
                body.style.height = "100vh";
                const root = document.querySelector("#root") as HTMLElement;

                if (root) {
                    root.style.backgroundColor = token.colorPrimaryBg;
                    root.style.color = token.colorPrimary;
                }
            }
        },
        [antdTheme]
    );

    return (
        <ConfigProvider
            locale={locale}
            theme={{
                algorithm: antdTheme === "dark" ? theme.darkAlgorithm : theme.defaultAlgorithm,
            }}
            // No field in the app holds credentials or personal data. Turn autofill off so password managers
            // and the browser leave them alone: the Select search input defaults to "new-password", which
            // makes password managers such as Bitwarden show their inline menu on it.
            select={{ autoComplete: "off" }}
            input={{ autoComplete: "off" }}
            textArea={{ autoComplete: "off" }}
        >
            <ThemeContext.Provider value={{ setTheme, updateBackground, antdTheme }}>{children}</ThemeContext.Provider>
        </ConfigProvider>
    );
};

/**
 * A custom hook for the {@link AntdThemeProvider} component.
 * @returns {ThemeContextPayload} The context payload.
 */
const useAntdTheme = () => React.useContext(ThemeContext);

export { AntdThemeProvider, useAntdTheme, useToken as useAntdToken };
