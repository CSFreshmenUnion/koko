import { PlainLink } from "@/wab/client/components/widgets";
import * as React from "react";
import { useStudioI18n } from "@/wab/client/i18n";

export function HelpButton() {
  const { t } = useStudioI18n();
  return (
    <PlainLink
      className={"help-btn"}
      href={"https://plasmic.app/learn"}
      target="_blank"
    >
      {t("editor.toolbar.help")}
    </PlainLink>
  );
}
