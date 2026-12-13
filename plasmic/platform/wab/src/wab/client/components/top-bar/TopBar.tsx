/** @format */

import { PublicLink } from "@/wab/client/components/PublicLink";
import { usePreviewCtx } from "@/wab/client/components/live/PreviewCtx";
import {
  MenuBuilder,
  TextAndShortcut,
} from "@/wab/client/components/menu-builder";
import { AvatarGallery } from "@/wab/client/components/studio/Avatar";
import { ExperimentsMenu } from "@/wab/client/components/top-bar/ExperimentsMenu";
import { ExperimentsState } from "@/wab/client/components/top-bar/ExperimentsState";
import { Icon } from "@/wab/client/components/widgets/Icon";
import Select from "@/wab/client/components/widgets/Select";
import { useAppCtx, useTopFrameApi } from "@/wab/client/contexts/AppContexts";
import ComponentIcon from "@/wab/client/plasmic/plasmic_kit/PlasmicIcon__Component";
import PageIcon from "@/wab/client/plasmic/plasmic_kit_design_system/icons/PlasmicIcon__Page";
import PlasmicTopBar from "@/wab/client/plasmic/plasmic_kit_top_bar/PlasmicTopBar";
import { getComboForAction } from "@/wab/client/shortcuts/studio/studio-shortcuts";
import { useStudioCtx } from "@/wab/client/studio-ctx/StudioCtx";
import {
  STUDIO_ONBOARDING_TUTORIALS,
  STUDIO_ONBOARDING_TUTORIALS_LIST,
} from "@/wab/client/tours/tutorials/tutorials-meta";
import { ensure, isNonNil, spawn } from "@/wab/shared/common";
import {
  isCodeComponent,
  isFrameComponent,
  isPageComponent,
  isReusableComponent,
} from "@/wab/shared/core/components";
import { isAdminTeamEmail } from "@/wab/shared/devflag-utils";
import { getVisibleExperiments } from "@/wab/shared/experiments";
import { pruneUnusedImageAssets } from "@/wab/shared/prune-site";
import { APP_ROUTES } from "@/wab/shared/route/app-routes";
import { naturalSort } from "@/wab/shared/sort";
import {
  canEditProjectConfig,
  canPublishProject,
} from "@/wab/shared/ui-config-utils";
import { fixPageHrefsToLocal } from "@/wab/shared/utils/split-site-utils";
import { Menu, Tooltip, notification } from "antd";
import { observer } from "mobx-react";
import { ok } from "neverthrow";
import React from "react";
import useSWR from "swr";
import { useStudioI18n } from "@/wab/client/i18n";

interface TopBarProps {
  preview?: boolean;
}

function _TopBar({ preview }: TopBarProps) {
  const { t } = useStudioI18n();
  const studioCtx = useStudioCtx();
  const appCtx = useAppCtx();
  const previewCtx = usePreviewCtx();
  const topFrameApi = useTopFrameApi();
  const { data } = useSWR("top-bar-config", async () => {
    const [team, canEditUiConfig] = await Promise.all([
      topFrameApi.getCurrentTeam(),
      topFrameApi.canEditProjectUiConfig(),
    ]);
    return {
      team,
      canEditUiConfig,
    };
  });
  const team = data?.team;
  const canEditUiConfig = data?.canEditUiConfig;
  const isWhiteLabelUser = appCtx.isWhiteLabelUser();
  const isObserver = appCtx.selfInfo?.isObserver;

  const uiConfig = studioCtx.getCurrentUiConfig();

  const isAdmin = isAdminTeamEmail(appCtx.selfInfo?.email, appCtx.appConfig);
  const experimentsState = React.useMemo(
    () =>
      new ExperimentsState(
        studioCtx,
        getVisibleExperiments(appCtx.appConfig.experiments, isAdmin),
      ),
    [studioCtx, appCtx.appConfig.experiments, isAdmin],
  );
  const showExperiments =
    !isWhiteLabelUser &&
    !studioCtx.contentEditorMode &&
    experimentsState.experiments.length > 0;

  const menu = canEditProjectConfig(uiConfig)
    ? () => {
        const builder = new MenuBuilder();
        builder.genSection(undefined, (push) => {
          builder.genSection(undefined, (push2) => {
            if (
              studioCtx.canEditProject() &&
              canEditProjectConfig(uiConfig, "rename")
            ) {
              push2(
                <Menu.Item
                  key="rename"
                  onClick={() => topFrameApi.setShowProjectNameModal(true)}
                >
                  {t("editor.project.rename")}
                </Menu.Item>,
              );
            }

            if (!isWhiteLabelUser) {
              push2(
                <Menu.Item
                  key="duplicate"
                  onClick={() => topFrameApi.setShowCloneProjectModal(true)}
                >
                  {t("editor.project.duplicate")}
                </Menu.Item>,
              );
            }
          });

          if (studioCtx.canEditProject() && !studioCtx.contentEditorMode) {
            builder.genSection(t("editor.project.configuration"), (push2) => {
              push2(
                <Menu.Item
                  key="configure"
                  data-test-id="configure-project"
                  onClick={() => {
                    spawn(topFrameApi.setShowHostModal(true));
                  }}
                >
                  {t("editor.project.configureHost")}
                </Menu.Item>,
              );
              // Only show auth config if the app already uses it
              const showAuth =
                studioCtx.siteInfo.hasAppAuth && !isWhiteLabelUser;
              if (showAuth) {
                push2(
                  <Menu.Item
                    key="app-auth"
                    onClick={() => {
                      spawn(topFrameApi.setShowAppAuthModal(true));
                    }}
                  >
                    {t("editor.project.configureAuth")}
                  </Menu.Item>,
                );
              }

              if (canEditProjectConfig(uiConfig, "localization")) {
                push2(
                  <Menu.Item
                    key="localization"
                    onClick={() => {
                      spawn(topFrameApi.setShowLocalizationModal(true));
                    }}
                  >
                    {t(
                      studioCtx.site.flags.usePlasmicTranslation
                        ? "editor.project.disableLocalization"
                        : "editor.project.enableLocalization",
                    )}
                  </Menu.Item>,
                );
              }

              if (
                appCtx.appConfig.secretApiTokenTeams?.includes(
                  studioCtx.siteInfo.teamId ?? "",
                )
              ) {
                push2(
                  <Menu.Item
                    key="secret"
                    onClick={() => {
                      spawn(topFrameApi.showRegenerateSecretTokenModal());
                    }}
                  >
                    {t("editor.project.regenerateToken")}
                  </Menu.Item>,
                );
              }

              if (canEditUiConfig) {
                push2(
                  <Menu.Item
                    key="ui-config"
                    onClick={() => {
                      spawn(topFrameApi.setShowUiConfigModal(true));
                    }}
                  >
                    {t("editor.project.configureUi")}
                  </Menu.Item>,
                );
              }
            });

            if (showExperiments) {
              builder.genSection(undefined, (push2) => {
                push2(
                  <ExperimentsMenu
                    key="experiments"
                    state={experimentsState}
                  />,
                );
              });
            }

            if (isAdmin || appCtx.appConfig.debug) {
              builder.genSection(t("editor.project.debug"), (push2) => {
                builder.genSub(t("editor.project.optimization"), (push3) => {
                  push3(
                    <Menu.Item
                      key="cleanup"
                      onClick={() => {
                        spawn(
                          studioCtx.change(() => {
                            studioCtx.tplMgr().cleanRedundantOverrides();
                            return ok();
                          }),
                        );
                        notification.info({
                          message: t("editor.project.cleanedOverrides"),
                        });
                      }}
                    >
                      {t("editor.project.removeOverrides")}
                    </Menu.Item>,
                  );
                  push3(
                    <Menu.Item
                      key="prune-images"
                      onClick={async () => {
                        spawn(
                          studioCtx.change(() => {
                            const pruned = pruneUnusedImageAssets(
                              studioCtx.site,
                            );
                            notification.success({
                              message: t("editor.project.prunedAssets", {
                                count: pruned.size,
                              }),
                            });
                            return ok();
                          }),
                        );
                      }}
                    >
                      {t("editor.project.removeUnusedImages")}
                    </Menu.Item>,
                  );
                  push3(
                    <Menu.Item
                      key="cleanup-invisible"
                      onClick={async () => {
                        spawn(
                          studioCtx.change(() => {
                            const result = studioCtx
                              .tplMgr()
                              .lintElementVisibilities({
                                performUpdates: true,
                              });

                            console.log(result);

                            notification.success({
                              message: t("editor.project.fixedInvisible", {
                                count: Object.keys(result.total).length,
                                components: Object.keys(
                                  result.changesByComponent,
                                ).length,
                              }),
                            });
                            return ok();
                          }),
                        );
                      }}
                    >
                      {t("editor.project.fixInvisible")}
                    </Menu.Item>,
                  );
                });
                if (isAdmin) {
                  push2(
                    <Menu.Item
                      key="admin-mode"
                      onClick={() => {
                        spawn(
                          topFrameApi.toggleAdminMode(
                            !appCtx.selfInfo?.adminModeDisabled,
                          ),
                        );
                      }}
                    >
                      {t(
                        appCtx.selfInfo!.adminModeDisabled
                          ? "editor.project.enableAdmin"
                          : "editor.project.disableAdmin",
                      )}
                    </Menu.Item>,
                  );

                  push2(
                    <Menu.SubMenu
                      title={
                        <span>
                          {t("editor.project.onboardingTour")}
                        </span>
                      }
                    >
                      {STUDIO_ONBOARDING_TUTORIALS_LIST.map((tour) => {
                        return (
                          <Menu.Item
                            key={tour}
                            onClick={() => {
                              studioCtx.setOnboardingTourState({
                                run: true,
                                stepIndex: 0,
                                tour,
                                flags: {},
                                triggers: [],
                              });
                            }}
                          >
                            {t("editor.project.tourSteps", {
                              tour,
                              count: STUDIO_ONBOARDING_TUTORIALS[tour].length,
                            })}
                          </Menu.Item>
                        );
                      })}
                    </Menu.SubMenu>,
                  );

                  builder.genSub(t("editor.project.siteSplitUtils"), (push3) => {
                    push3(
                      <Menu.Item
                        key="fix-page-hrefs-to-local"
                        onClick={async () =>
                          studioCtx.changeUnsafe(() => {
                            fixPageHrefsToLocal(studioCtx.site);
                          })
                        }
                      >
                        {t("editor.project.convertLocalPages")}
                      </Menu.Item>,
                    );
                  });
                }
              });
            }
          }
        });

        return builder.build({
          menuName: "project-menu",
          keepSubMenusOpen: showExperiments,
        });
      }
    : undefined;

  const brand =
    uiConfig.brand ??
    appCtx.appConfig.brands?.[studioCtx.siteInfo.teamId ?? ""] ??
    appCtx.appConfig.brands?.[""];

  const previewPages = previewCtx.studioCtx.site.components.filter((c) =>
    isPageComponent(c),
  );
  const previewComponents = previewCtx.studioCtx.site.components.filter(
    (c) => isReusableComponent(c) && !isCodeComponent(c),
  );
  const previewArtboards = previewCtx.studioCtx.site.components.filter((c) =>
    isFrameComponent(c),
  );

  return (
    <>
      <PlasmicTopBar
        root={
          isObserver
            ? {
                className: "topbar--isObserver",
              }
            : undefined
        }
        mode={preview ? "preview" : undefined}
        hideAvatar
        // Projects outside an org (e.g. in a playground) have no trial.
        freeTrial={team ? { team } : { render: () => null }}
        logoLink={{
          render: (props) => (
            <Tooltip title={brand.logoTooltip ?? t("editor.project.backDashboard")}>
              <PublicLink
                {...props}
                href={brand.logoHref ?? APP_ROUTES.dashboard.fill({})}
              >
                {brand.logoImgSrc ? (
                  <img src={brand.logoImgSrc} style={{ maxHeight: 40 }} />
                ) : (
                  props.children
                )}
              </PublicLink>
            </Tooltip>
          ),
        }}
        projectTitle={{
          onClick: () => {
            if (studioCtx.canEditProject() && canEditProjectConfig(uiConfig)) {
              spawn(topFrameApi.setShowProjectNameModal(true));
            }
          },
          children: studioCtx.siteInfo.name,
        }}
        projectMenu={{
          props: {
            menu,
            autoFocusMenu: true,
            "data-test-id": "project-menu-btn",
          },
          wrap: (n) =>
            studioCtx.canEditProject() && canEditProjectConfig(uiConfig)
              ? n
              : null,
        }}
        saveIndicator={{
          wrap: (n) => (studioCtx.canEditProject() ? n : null),
        }}
        branchSeparator={{
          wrap: (n) => (studioCtx.showBranching() ? n : null),
        }}
        branchSegment={{
          wrap: (n) => (studioCtx.showBranching() ? n : null),
        }}
        publishButton={{
          props: {
            enable: studioCtx.canEditProject() && canPublishProject(uiConfig),
          },
        }}
        avatar={{
          render: () => (
            <AvatarGallery users={[appCtx.selfInfo].filter(isNonNil)} />
          ),
        }}
        play={{
          onClick: () => {
            void studioCtx.changeUnsafe(() => studioCtx.toggleDevControls());
          },
          tooltip: (
            <TextAndShortcut
              shortcut={getComboForAction("TOGGLE_PREVIEW_MODE")}
            >
              {t("editor.project.previewArtboard")}
            </TextAndShortcut>
          ),
          disabled: !studioCtx.currentArena || studioCtx.currentArenaEmpty,
          ...{ "data-test-id": "enter-live-mode-btn" },
        }}
        stop={{
          onClick: () => {
            void studioCtx.changeUnsafe(() => studioCtx.toggleDevControls());
          },
          tooltip: (
            <TextAndShortcut shortcut={"esc"}>
              {t("editor.project.backToEdit")}
            </TextAndShortcut>
          ),

          ...{ "data-test-id": "exit-live-mode-btn" },
        }}
        codeButton={{
          wrap: (node) =>
            studioCtx.contentEditorMode || isWhiteLabelUser ? null : node,
        }}
        zoomButton={{}}
        viewButton={{}}
        shareButton={
          isWhiteLabelUser
            ? {
                render: () => null,
              }
            : {}
        }
        commentButton={{
          wrap: studioCtx.showComments() ? undefined : () => null,
          props: {
            active: studioCtx.showCommentsPanel,
            onClick: () => studioCtx.toggleCommentsPanel(),
            "data-test-id": "top-comment-icon",
          },
        }}
        aiButton={{
          wrap: studioCtx.chatCopilotEnabled() ? undefined : () => null,
          props: {
            active: studioCtx.isCopilotChatOpen,
            onClick: () => spawn(topFrameApi.toggleCopilotChat()),
          },
        }}
        // TODO: We are currently not showing the live popout button on
        // preview mode. That will require abstracting LivePreview out of
        // it, so that when it is unmounted and mounted again (on route change)
        // things continue working.
        livePopOutButton={preview ? { wrap: () => null } : undefined}
        previewSelect={
          preview
            ? {
                "aria-label": t("editor.project.selectComponent"),
                children: (
                  <>
                    {previewPages.length > 0 && (
                      <Select.OptionGroup title={t("editor.project.pages")}>
                        {naturalSort(previewPages, (c) => c.name).map((c) => (
                          <Select.Option key={c.uuid} value={c.uuid}>
                            <Icon icon={PageIcon} style={{ marginRight: 4 }} />
                            {c.name}{" "}
                            <span style={{ fontSize: "0.9em", opacity: 0.7 }}>
                              (
                              {
                                ensure(
                                  c.pageMeta,
                                  "Page component is expected to have page meta",
                                ).path
                              }
                              )
                            </span>
                          </Select.Option>
                        ))}
                      </Select.OptionGroup>
                    )}
                    {previewComponents.length > 0 && (
                      <Select.OptionGroup title={t("editor.project.components")}>
                        {naturalSort(previewComponents, (c) => c.name).map(
                          (c) => (
                            <Select.Option key={c.uuid} value={c.uuid}>
                              <Icon
                                icon={ComponentIcon}
                                style={{ marginRight: 4 }}
                              />
                              {c.name}
                            </Select.Option>
                          ),
                        )}
                      </Select.OptionGroup>
                    )}
                    {previewArtboards.length > 0 && (
                      <Select.OptionGroup title={t("editor.project.artboards")}>
                        {previewArtboards.map((c) => (
                          <Select.Option key={c.uuid} value={c.uuid}>
                            {c.name || t("editor.project.unnamedArtboard")}
                          </Select.Option>
                        ))}
                      </Select.OptionGroup>
                    )}
                  </>
                ),
                value: previewCtx.component?.uuid,
                onChange: (uuid) => {
                  const component = ensure(
                    previewCtx.studioCtx.site.components.find(
                      (c) => c.uuid == uuid,
                    ),
                    "Could not find component with selected UUID",
                  );
                  void previewCtx.pushComponent(component);
                },
              }
            : null
        }
        variantsComboSelect={{}}
        plasmicAdminMode={isAdmin && appCtx.selfInfo?.adminModeDisabled}
      />
    </>
  );
}

export const TopBar = observer(_TopBar);
