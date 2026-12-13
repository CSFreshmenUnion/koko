import { trStudio } from "@/wab/client/i18n-source";
import { useNonAuthCtx } from "@/wab/client/app-ctx";
import { isPlasmicPath } from "@/wab/client/cli-routes";
import "@/wab/client/components/pages/AuthForm.sass";
import { LinkButton } from "@/wab/client/components/widgets";
import { Icon } from "@/wab/client/components/widgets/Icon";
import { useAppCtx } from "@/wab/client/contexts/AppContexts";
import {
  formatStudioMessage,
  getPreferredStudioLanguage,
  useStudioI18n,
} from "@/wab/client/i18n";
import MarkFullColorIcon from "@/wab/client/plasmic/plasmic_kit_design_system/PlasmicIcon__MarkFullColor";
import { CaptchaError } from "@/wab/shared/ApiErrors/errors";
import { ApiUser, ConfirmEmailResponse } from "@/wab/shared/ApiSchema";
import { spawn } from "@/wab/shared/common";
import { APP_ROUTES } from "@/wab/shared/route/app-routes";
import { Button, Spin, Tooltip, notification } from "antd";
import * as React from "react";

interface EmailVerificationProps {
  selfInfo: ApiUser;
}

export function useEmailVerification(selfInfo: ApiUser) {
  const appCtx = useAppCtx();
  const nonAuthCtx = useNonAuthCtx();

  const continueToPath = new URLSearchParams(location.search).get("continueTo");
  const nextPath =
    continueToPath && isPlasmicPath(continueToPath)
      ? continueToPath
      : APP_ROUTES.orgCreation.fill({});

  const token = new URL(location.href).searchParams.get("token") ?? "";

  const [mode, setMode] = React.useState<string>(
    token ? "loading" : "email-sent",
  );

  React.useEffect(() => {
    if (token) {
      spawn(
        Promise.resolve(
          nonAuthCtx.api.confirmEmail({ email: selfInfo.email, token }),
        ).then((response: ConfirmEmailResponse) => {
          setMode(response.status ? "valid-token" : "invalid-token");
        }),
      );
    }
  }, [selfInfo.email, token, nonAuthCtx]);

  React.useEffect(() => {
    if (!selfInfo.waitingEmailVerification) {
      appCtx.router.routeTo(nextPath);
    }
  }, [selfInfo.email, selfInfo.waitingEmailVerification]);

  function showEmailSentNotification() {
    notification.info({
      message: formatStudioMessage(
        getPreferredStudioLanguage(),
        "editor.auth.emailSentTo",
        { email: selfInfo.email },
      ),
      description: formatStudioMessage(
        getPreferredStudioLanguage(),
        "editor.auth.verifyToStart",
      ),
    });
  }

  return {
    appCtx,
    nonAuthCtx,
    nextPath,
    mode,
    setMode,
    showEmailSentNotification,
  };
}

export function EmailVerification(props: EmailVerificationProps) {
  const { t } = useStudioI18n();
  const { selfInfo } = props;
  const {
    appCtx,
    nonAuthCtx,
    nextPath,
    mode,
    setMode,
    showEmailSentNotification,
  } = useEmailVerification(selfInfo);

  return (
    <div className={"LoginForm__Container"}>
      <div className={"LoginForm__Content"}>
        <div className={"LoginForm__Logo"}>
          <Tooltip title="Plasmic">
            <Icon icon={MarkFullColorIcon} style={{ width: 128, height: 64 }} />
          </Tooltip>
        </div>
        <div className={"LoginForm__Controls"}>
          {mode === "valid-token" ? (
            <div>
              <h2>{t("editor.common.verifyThanks")}</h2>
              <p>
                {t("editor.auth.emailVerifiedIntro")}
              </p>
              <Button
                type={"primary"}
                size={"large"}
                block={true}
                onClick={async () => {
                  await appCtx.reloadAll();
                  appCtx.router.routeTo(nextPath);
                }}
              >
                {t("editor.common.continue")}
              </Button>
            </div>
          ) : mode === "invalid-token" ? (
            <div>
              <h2>{t("editor.common.verifyEmail")}</h2>
              <p>{t("editor.auth.badLink")}</p>
              <p>
                <Button
                  type={"primary"}
                  size={"large"}
                  block={true}
                  onClick={async () => {
                    showEmailSentNotification();
                    await nonAuthCtx.api.sendEmailVerification({
                      email: selfInfo.email,
                      nextPath,
                    });
                    setMode("email-sent");
                  }}
                >
                  {t("editor.common.resendEmail")}
                </Button>
              </p>
              <p>
                {t("editor.auth.emailWillSend")} <strong>{selfInfo.email}</strong>
              </p>
              <p>
                {t("editor.common.notYou")}{" "}
                <LinkButton onClick={async () => await appCtx.logout()}>
                  {" "}
                  {t("editor.dashboard.signOut")}{" "}
                </LinkButton>{" "}
                {t("editor.common.changeEmail")}
              </p>
            </div>
          ) : mode === "email-sent" ? (
            <div>
              <h2>{t("editor.common.verifyEmail")}</h2>
              <p>
                {t("editor.auth.verifyLinkIntro")} <strong>{selfInfo.email}</strong>
                {t("editor.auth.verifyLinkOutro")}
              </p>
              <p>
                {t("editor.auth.noEmailPrompt")}
                <LinkButton
                  onClick={async () => {
                    try {
                      if (!selfInfo.isFake) {
                        await nonAuthCtx.api.sendEmailVerification({
                          email: selfInfo.email,
                          nextPath,
                        });
                      } else {
                        await nonAuthCtx.api.forgotPassword({
                          email: selfInfo.email,
                        });
                      }
                      showEmailSentNotification();
                    } catch (err) {
                      if (err instanceof CaptchaError) {
                        notification.error({
                          message:
                            trStudio("Browser verification failed. Please try again. Contact us if you are human and this issue persists."),
                        });
                      } else {
                        notification.error({
                          message: trStudio("Failed to send email. Please try again."),
                        });
                        throw err;
                      }
                    }
                  }}
                >
                  {t("editor.auth.resendIt")}
                </LinkButton>
              </p>
              <p>
                {t("editor.common.notYou")}{" "}
                <LinkButton onClick={async () => await appCtx.logout()}>
                  {" "}
                  {t("editor.dashboard.signOut")}{" "}
                </LinkButton>{" "}
                {t("editor.common.changeEmail")}
              </p>
            </div>
          ) : (
            <Spin size="large" tip={t("editor.auth.verifyingToken")} />
          )}
        </div>
      </div>
    </div>
  );
}
