import { HostConfig } from "@/wab/client/components/HostConfig";
import { showTemporaryPrompt } from "@/wab/client/components/quick-modals";
import { useAppCtx } from "@/wab/client/contexts/AppContexts";
import { useTopFrameCtx } from "@/wab/client/frame-ctx/top-frame-ctx";
import { useStudioI18n } from "@/wab/client/i18n";
import { ApiProject } from "@/wab/shared/ApiSchema";
import { mkUuid, spawn } from "@/wab/shared/common";
import { notification } from "antd";
import * as React from "react";

/** This component displays a prompt if the host isn't loading. */
export function HostLoadTimeoutPrompt({
  project,
  editorPerm,
}: {
  project: ApiProject;
  editorPerm: boolean;
}) {
  const { hostConnected } = useTopFrameCtx();
  const appCtx = useAppCtx();
  const { t } = useStudioI18n();
  React.useEffect(() => {
    if (!!project && !hostConnected) {
      const key = mkUuid();
      const id = setTimeout(() => {
        notification.warning({
          message: t("editor.host.timeout"),
          duration: 0,
          ...(editorPerm
            ? {
                key,
                description: (
                  <p>
                    {t("editor.host.updateUrlBefore")}{" "}
                    <a
                      onClick={() => {
                        spawn(
                          showTemporaryPrompt(() => (
                            <HostConfig
                              appCtx={appCtx}
                              project={project}
                              onCancel={() => {}}
                              onUpdate={async (canSkipRefresh) => {
                                if (!canSkipRefresh) {
                                  window.location.reload();
                                }
                              }}
                            />
                          )),
                        );
                        notification.destroy(key);
                      }}
                    >
                      {t("editor.action.update")}
                    </a>{" "}
                    {t("editor.host.updateUrlAfter")}
                  </p>
                ),
              }
            : {}),
        });
      }, 10000);
      return () => {
        clearTimeout(id);
        notification.destroy(key);
      };
    }
    return () => {};
  }, [project, editorPerm, hostConnected, t]);
  return null;
}
