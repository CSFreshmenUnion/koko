import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import * as React from "react";
import {
  formatStudioMessage,
  StudioI18nProvider,
  useStudioI18n,
} from "@/wab/client/i18n";

function Probe() {
  const { language, setLanguage, t } = useStudioI18n();
  return (
    <div>
      <span data-testid="language">{language}</span>
      <span data-testid="plural">
        {t("editor.project.prunedAssets", { count: 2 })}
      </span>
      <button onClick={() => setLanguage("en")}>English</button>
    </div>
  );
}

describe("Studio language settings", () => {
  beforeEach(() => {
    localStorage.removeItem("plasmic-studio-language");
  });

  it("defaults to Japanese, persists language changes, and selects plural forms", async () => {
    const { unmount } = render(
      <StudioI18nProvider>
        <Probe />
      </StudioI18nProvider>,
    );

    expect(screen.getByTestId("language").textContent).toBe("ja");
    expect(screen.getByTestId("plural").textContent).toBe(
      "2件のアセットを整理しました",
    );
    await waitFor(() => expect(document.documentElement.lang).toBe("ja"));

    fireEvent.click(screen.getByRole("button", { name: "English" }));

    await waitFor(() => {
      expect(screen.getByTestId("language").textContent).toBe("en");
      expect(screen.getByTestId("plural").textContent).toBe("Pruned 2 assets");
      expect(document.documentElement.lang).toBe("en");
    });
    expect(localStorage.getItem("plasmic-studio-language")).toBe("en");

    unmount();
    render(
      <StudioI18nProvider>
        <Probe />
      </StudioI18nProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("language").textContent).toBe("en");
      expect(screen.getByTestId("plural").textContent).toBe("Pruned 2 assets");
      expect(document.documentElement.lang).toBe("en");
    });
  });

  it("falls back to English when a Japanese key is missing", () => {
    expect(
      formatStudioMessage("ja", "notice", {}, {
        en: { notice: "English fallback" },
        ja: {},
      }),
    ).toBe("English fallback");
  });
});
