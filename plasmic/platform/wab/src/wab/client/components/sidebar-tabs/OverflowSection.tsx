import {
  FullRow,
  LabeledToggleButtonGroup,
} from "@/wab/client/components/sidebar/sidebar-helpers";
import { useStudioI18n } from "@/wab/client/i18n";
import {
  ExpsProvider,
  StylePanelSection,
} from "@/wab/client/components/style-controls/StyleComponent";
import StyleToggleButton from "@/wab/client/components/style-controls/StyleToggleButton";
import { Icon } from "@/wab/client/components/widgets/Icon";
import OverflowHiddenIcon from "@/wab/client/plasmic/plasmic_kit/PlasmicIcon__OverflowHidden";
import OverflowVisibleIcon from "@/wab/client/plasmic/plasmic_kit/PlasmicIcon__OverflowVisible";
import { useStudioCtx } from "@/wab/client/studio-ctx/StudioCtx";
import { spawn } from "@/wab/shared/common";
import { getCssInitial } from "@/wab/shared/css";
import { Menu } from "antd";
import { observer } from "mobx-react";
import React from "react";

export const OverflowSection = observer(OverflowSection_);

function OverflowSection_({ expsProvider }: { expsProvider: ExpsProvider }) {
  const { t } = useStudioI18n();
  const studioCtx = useStudioCtx();
  const exp = expsProvider.mergedExp();
  const currentOverflow = exp.getRaw("overflow");
  const currentOverflowX = exp.getRaw("overflow-x") ?? currentOverflow;
  const currentOverflowY = exp.getRaw("overflow-y") ?? currentOverflow;
  const isSplit = exp.has("overflow-x") || exp.has("overflow-y");

  return (
    <StylePanelSection
      expsProvider={expsProvider}
      styleProps={["overflow", "overflow-x", "overflow-y"]}
      title={t("editor.overflow.title")}
      oneLiner
      extraMenuItems={
        isSplit
          ? undefined
          : (builder) =>
              builder.genSection(undefined, (push) => {
                push(
                  <Menu.Item
                    key="split"
                    onClick={() =>
                      spawn(
                        studioCtx.changeUnsafe(() => {
                          expsProvider
                            .targetExp()
                            .set(
                              "overflow-x",
                              currentOverflow ??
                                getCssInitial("overflow", undefined),
                            );
                          expsProvider
                            .targetExp()
                            .set(
                              "overflow-y",
                              currentOverflow ??
                                getCssInitial("overflow", undefined),
                            );
                        }),
                      )
                    }
                  >
                    {t("editor.overflow.split")}
                  </Menu.Item>,
                );
              })
      }
      controls={
        !isSplit && (
          <OverflowToggles
            styleName="overflow"
            value={currentOverflow}
            hideIndicator
            onChange={(val) =>
              spawn(
                studioCtx.changeUnsafe(() => {
                  expsProvider.targetExp().clear("overflow-x");
                  expsProvider.targetExp().clear("overflow-y");
                  expsProvider.targetExp().set("overflow", val);
                }),
              )
            }
          />
        )
      }
    >
      {isSplit && (
        <>
          <FullRow>
            <OverflowToggles
              styleName="overflow-x"
              label="X"
              value={currentOverflowX}
              onChange={(val) =>
                spawn(
                  studioCtx.changeUnsafe(() => {
                    expsProvider.targetExp().clear("overflow");
                    expsProvider.targetExp().set("overflow-x", val);
                  }),
                )
              }
            />
          </FullRow>
          <FullRow>
            <OverflowToggles
              styleName="overflow-y"
              label="Y"
              value={currentOverflowY}
              onChange={(val) =>
                spawn(
                  studioCtx.changeUnsafe(() => {
                    expsProvider.targetExp().clear("overflow");
                    expsProvider.targetExp().set("overflow-y", val);
                  }),
                )
              }
            />
          </FullRow>
        </>
      )}
    </StylePanelSection>
  );
}

function OverflowToggles(props: {
  styleName: string;
  label?: React.ReactNode;
  value?: string;
  onChange?: (value: string) => void;
  hideIndicator?: boolean;
}) {
  const { t } = useStudioI18n();
  const { styleName, label, value, onChange, hideIndicator } = props;
  return (
    <LabeledToggleButtonGroup
      styleName={styleName}
      className="labeled-item--end"
      label={label}
      value={value}
      onChange={onChange}
      hideIndicator={hideIndicator}
      autoWidth
    >
      <StyleToggleButton
        value="visible"
        tooltip={
          <>
            <strong>{t("editor.overflow.visible")}</strong>: {t("editor.overflow.visibleDescription")}
          </>
        }
      >
        <Icon icon={OverflowVisibleIcon} />
      </StyleToggleButton>
      <StyleToggleButton
        value="hidden"
        tooltip={
          <>
            <strong>{t("editor.overflow.hidden")}</strong>: {t("editor.overflow.hiddenDescription")}
          </>
        }
      >
        <Icon icon={OverflowHiddenIcon} />
      </StyleToggleButton>
      <StyleToggleButton
        value="auto"
        tooltip={t("editor.overflow.scrollDescription")}
        label={t("editor.overflow.scroll")}
        showLabel
        children={null}
      />
    </LabeledToggleButtonGroup>
  );
}
