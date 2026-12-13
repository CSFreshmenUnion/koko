import { trStudio } from "@/wab/client/i18n-source";
import * as common from "@/wab/shared/common";
import { notification } from "antd";
import L from "lodash";
import React, { ReactNode } from "react";

export const FORBIDDEN_EXPLANATION =
  trStudio("You do not have permissions to edit this project.");

export const RELOAD_EXPLANATION =
  trStudio("An update to Plasmic is available. You are now in read-only mode.");

export const SAVE_ERROR_RECOVERED_EXPLANATION = trStudio("Save is working again.");

function reload() {
  document.location.reload();
}

export function showForbiddenError() {
  const key = L.uniqueId();
  notification.error({
    key,
    message: trStudio("Error"),
    description: (
      <span>{trStudio("Changes could not be saved.")}{" "}{FORBIDDEN_EXPLANATION}</span>
    ),
    duration: 0,
  });
}

export function showReloadError() {
  const key = L.uniqueId();
  notification.error({
    key,
    message: trStudio("Error"),
    description: (
      <span>
        {trStudio("Changes could not be saved.")}{" "}{RELOAD_EXPLANATION}{" "}
        <a
          onClick={() => {
            notification.destroy(key);
            reload();
          }}
        >
          {trStudio("Reload project")}
        </a>{" "}
        to continue editing.
      </span>
    ),
    duration: 0,
  });
}

export function showSaveErrorRecoveredNotice() {
  const key = L.uniqueId();
  notification.info({
    key,
    message: trStudio("Info"),
    description: <span>{SAVE_ERROR_RECOVERED_EXPLANATION}</span>,
    duration: 0,
  });
}

export function toast(
  description: ReactNode,
  opts: {
    key?: string;
    duration?: number;
  } = {},
) {
  return notification.open({
    key: opts.key ?? common.mkShortId(),
    message: "",
    placement: "bottomLeft",
    style: { width: 500 },
    duration: opts.duration ?? 10,
    description: description,
    className: "snackbar",
  });
}
