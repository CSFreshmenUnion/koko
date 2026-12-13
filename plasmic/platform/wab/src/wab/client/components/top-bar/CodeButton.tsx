import { useTopFrameApi } from "@/wab/client/contexts/AppContexts";
import { useCodegenType } from "@/wab/client/hooks/useCodegenType";
import CirclesvgIcon from "@/wab/client/plasmic/plasmic_kit_icons/icons/PlasmicIcon__CircleSvg";
import PlasmicCodeButton from "@/wab/client/plasmic/plasmic_kit_top_bar/PlasmicCodeButton";
import { useStudioCtx } from "@/wab/client/studio-ctx/StudioCtx";
import { toClassName } from "@/wab/shared/codegen/util";
import { spawn } from "@/wab/shared/common";
import { isPlasmicComponent } from "@/wab/shared/core/components";
import { APP_ROUTES } from "@/wab/shared/route/app-routes";
import { PlasmicIcon } from "@plasmicapp/react-web";
import { Menu, Tooltip } from "antd";
import { defer } from "lodash";
import { observer } from "mobx-react";
import * as React from "react";
import { MdOpenInNew } from "react-icons/all";
import { useLocalStorage } from "react-use";
import { useStudioI18n } from "@/wab/client/i18n";

export const CodeButton = observer(function CodeButton() {
  const { t } = useStudioI18n();
  const studioCtx = useStudioCtx();
  const topFrameApi = useTopFrameApi();

  const artboardComponent = studioCtx.focusedViewCtx()?.component;
  const isFocusedComponentPlasmicComponent = !!(
    artboardComponent && isPlasmicComponent(artboardComponent)
  );
  const focusedComponentNameOrUuid = isFocusedComponentPlasmicComponent
    ? toClassName(artboardComponent!.name) || artboardComponent!.uuid
    : undefined;

  const anchorRef = React.useRef<HTMLDivElement>(null);

  const [hasClicked, setHasClicked] = useLocalStorage(
    "CodeButton--hasClicked",
    false,
  );

  const codegenType = useCodegenType();
  const toUrl =
    hasClicked &&
    isFocusedComponentPlasmicComponent &&
    focusedComponentNameOrUuid
      ? APP_ROUTES.projectDocsComponent.fill({
          projectId: studioCtx.siteInfo.id,
          componentIdOrClassName: focusedComponentNameOrUuid,
          codegenType,
        })
      : APP_ROUTES.projectDocs.fill({
          projectId: studioCtx.siteInfo.id,
        });

  // Quick and dirty way of disabling the red dot on Plasmic Levels.
  const isPlasmicLevels = studioCtx.siteInfo.name.includes("Plasmic Levels");
  const projectWasNeverSyncedOrImported =
    studioCtx.siteInfo.latestRevisionSynced === 0;
  const redCircle = !isPlasmicLevels && projectWasNeverSyncedOrImported;

  function showQuickstarts() {
    if (!isPlasmicLevels) {
      spawn(topFrameApi.setShowCodeModal(true));
      defer(() => setHasClicked(true));
    }
  }

  const quickstartTooltipContent = isPlasmicLevels ? (
    t("editor.toolbar.disabledForLevels")
  ) : (
    <>
      {t("editor.toolbar.integrateCodebase")}
      {redCircle && (
        <div className="mt-sm">
          {t("editor.toolbar.notSyncedImported")}
        </div>
      )}
    </>
  );
  const props = {
    // Defer setting hasClicked, so that the url doesn't change until after
    // we've opened the link
    onClick: () => {
      showQuickstarts();
    },
    disabled: isPlasmicLevels,
    tooltip: quickstartTooltipContent,
  };

  return (
    <>
      <PlasmicCodeButton
        button={{ ...props }}
        menuButton={{
          ...props,
          menu: () => (
            <Menu>
              <Menu.Item
                onClick={() => showQuickstarts()}
                disabled={isPlasmicLevels}
              >
                <Tooltip title={quickstartTooltipContent}>
                  {t("editor.toolbar.quickstarts")}
                </Tooltip>
              </Menu.Item>
              <Menu.Item
                onClick={() => window.open("https://docs.plasmic.app/learn")}
              >
                {t("editor.nav.documentation")}
                <MdOpenInNew style={{ color: "silver", marginLeft: "8px" }} />
              </Menu.Item>
              <Menu.Item
                disabled={isPlasmicLevels}
                onClick={() => {
                  window.open(toUrl);
                }}
              >
                <Tooltip
                  title={
                    isPlasmicLevels
                      ? t("editor.toolbar.disabledForLevels")
                      : t("editor.toolbar.componentDocs")
                  }
                >
                  {t("editor.toolbar.componentApiExplorer")}
                  <MdOpenInNew style={{ color: "silver", marginLeft: "8px" }} />
                </Tooltip>
              </Menu.Item>
              <Menu.Item
                onClick={() =>
                  window.open("https://www.github.com/plasmicapp/plasmic")
                }
              >
                {t("editor.toolbar.plasmicGithub")}
                <MdOpenInNew style={{ color: "silver", marginLeft: "8px" }} />
              </Menu.Item>
            </Menu>
          ),
        }}
        root={{
          ref: anchorRef,
        }}
      />
      {redCircle ? (
        <PlasmicIcon
          PlasmicIconType={CirclesvgIcon}
          className={"red-circle-top-right"}
          role={"img"}
        />
      ) : null}
    </>
  );
});

export default CodeButton;
