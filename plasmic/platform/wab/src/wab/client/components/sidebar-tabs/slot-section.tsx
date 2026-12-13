import { FullRow } from "@/wab/client/components/sidebar/sidebar-helpers";
import { useStudioI18n } from "@/wab/client/i18n";
import { SidebarSection } from "@/wab/client/components/sidebar/SidebarSection";
import {
  ExpsProvider,
  TplExpsProvider,
} from "@/wab/client/components/style-controls/StyleComponent";
import StyleSwitch from "@/wab/client/components/style-controls/StyleSwitch";
import LabeledListItem from "@/wab/client/components/widgets/LabeledListItem";
import { spawn } from "@/wab/shared/common";
import { isTplSlot } from "@/wab/shared/core/tpls";
import { Tooltip } from "antd";
import { observer } from "mobx-react";
import React from "react";

export const SlotSettingsSection = observer(
  function SlotSettingsSection(props: { expsProvider: ExpsProvider }) {
    const { expsProvider } = props;
    const { t } = useStudioI18n();
    const { studioCtx } = expsProvider;
    if (!(expsProvider instanceof TplExpsProvider)) {
      return null;
    }
    const tpl = expsProvider.tpl;
    if (!isTplSlot(tpl)) {
      return null;
    }
    const param = tpl.param;
    return (
      <SidebarSection
        fullyCollapsible
        title={t("editor.slot.advanced")}
        hasExtraContent
      >
        {(renderMaybeCollapsibleRows) =>
          renderMaybeCollapsibleRows([
            {
              collapsible: !param.mergeWithParent,
              content: (
                <FullRow>
                  <LabeledListItem
                    indicator={param.mergeWithParent}
                    padding={["noHorizontal"]}
                    noLabel
                  >
                    <StyleSwitch
                      isChecked={param.mergeWithParent}
                      onChange={(val) => {
                        spawn(
                          studioCtx.changeUnsafe(() => {
                            param.mergeWithParent = val;
                          }),
                        );
                      }}
                    >
                      <Tooltip
                        title={
                          t("editor.slot.mergeDescription")
                        }
                      >
                        <span>{t("editor.slot.merge")}</span>
                      </Tooltip>
                    </StyleSwitch>
                  </LabeledListItem>
                </FullRow>
              ),
            },
          ])
        }
      </SidebarSection>
    );
  },
);
