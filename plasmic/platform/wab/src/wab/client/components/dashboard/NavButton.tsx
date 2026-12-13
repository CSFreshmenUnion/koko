import { PublicLink } from "@/wab/client/components/PublicLink";
import {
  DefaultNavButtonProps,
  PlasmicNavButton,
} from "@/wab/client/plasmic/plasmic_kit_dashboard/PlasmicNavButton";
import { HTMLElementRefOf } from "@plasmicapp/react-web";
import * as React from "react";
import { translateStudioLabel, useStudioI18n } from "@/wab/client/i18n";

interface NavButtonProps extends DefaultNavButtonProps {
  onClick?: () => void;
}

function NavButton_(props: NavButtonProps, ref: HTMLElementRefOf<"a">) {
  const { language, t } = useStudioI18n();
  const path = props.href?.split("?")[0];
  const dashboardLabel =
    path === "/projects"
      ? t("editor.dashboard.allProjects")
      : path === "/playground"
        ? t("editor.dashboard.myPlayground")
        : path?.startsWith("/orgs/") && path.endsWith("/settings")
          ? t("editor.dashboard.settings")
          : path?.startsWith("/orgs/") && path.endsWith("/support")
            ? t("editor.dashboard.help")
            : path?.startsWith("/orgs/")
              ? t("editor.dashboard.projects")
                : path?.includes("docs.plasmic.app")
                ? t("editor.dashboard.documentation")
                : !props.href && props.children === "New workspace"
                  ? t("editor.dashboard.newWorkspace")
                    : !props.href && props.children === "My playground"
                      ? t("editor.dashboard.playgroundProject")
                      : !props.href
                        ? translateStudioLabel(props.children, language)
                        : props.children;
  return (
    <PlasmicNavButton
      root={{
        as: !props.href
          ? "button"
          : props.href.startsWith("/")
            ? PublicLink
            : undefined,
        ref,
      }}
      {...props}
      children={dashboardLabel}
    />
  );
}

const NavButton = React.forwardRef(NavButton_);
export default NavButton;
