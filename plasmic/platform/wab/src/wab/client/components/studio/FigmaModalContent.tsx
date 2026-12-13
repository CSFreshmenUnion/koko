import { trStudio } from "@/wab/client/i18n-source";
import * as React from "react";
import { useStudioI18n } from "@/wab/client/i18n";

export function FigmaModalContent() {
  const { t } = useStudioI18n();
  return (
    <>
      <p>
        {t("editor.figma.install")}{" "}
        <a
          href="https://www.figma.com/community/plugin/845367649027913572/Figma-to-Code-by-Plasmic"
          target="_blank"
        >
          {trStudio("Figma-to-Code by Plasmic")}
        </a>{" "}
        {t("editor.figma.pluginWorkspace")}
      </p>

      <p>
        {t("editor.figma.openPlugin")}{" "}
        <em>{t("editor.figma.pluginsMenu")}</em>
        {t("editor.figma.selectPlugin")}{" "}
        <em>{trStudio("Figma-to-Code by Plasmic")}</em>. {t("editor.figma.exportLayers")}{" "}
        <em>{t("editor.figma.exportClipboard")}</em>.
      </p>

      <p>{t("editor.figma.finalPaste")}</p>

      <iframe
        width="560"
        height="315"
        src="https://www.youtube.com/embed/dn8gRc3M2NA"
        frameBorder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
      ></iframe>
    </>
  );
}
