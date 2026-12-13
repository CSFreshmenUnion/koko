import { trStudio } from "@/wab/client/i18n-source";
import { HTMLAttributePropEditor } from "@/wab/client/components/sidebar-tabs/HTMLAttributesSection";
import { useStudioI18n } from "@/wab/client/i18n";
import {
  LabeledStyleDimItemRow,
  LabeledStyleSelectItemRow,
} from "@/wab/client/components/sidebar/sidebar-helpers";
import { TplExpsProvider } from "@/wab/client/components/style-controls/StyleComponent";
import { Icon } from "@/wab/client/components/widgets/Icon";
import ContainIcon from "@/wab/client/plasmic/plasmic_kit/PlasmicIcon__Contain";
import CoverIcon from "@/wab/client/plasmic/plasmic_kit/PlasmicIcon__Cover";
import { VariantedStylesHelper } from "@/wab/shared/VariantedStylesHelper";
import { assert, ensure, spawn } from "@/wab/shared/common";
import { isTplTagOrComponent } from "@/wab/shared/core/tpls";
import { Tooltip } from "antd";
import { observer } from "mobx-react";
import { ok } from "neverthrow";
import React from "react";

class ObjectPosition {
  constructor(
    public xAlign: string,
    public yAlign: string,
  ) {}
  static parse(value: string) {
    if (value === "initial") {
      return new ObjectPosition("50%", "50%");
    } else {
      const c = value.split(" ");
      assert(c.length === 2, `object-position should have x and y`);
      return new ObjectPosition(c[0], c[1]);
    }
  }
  showCss() {
    return `${this.xAlign} ${this.yAlign}`;
  }
}

interface ContentPanelSectionProps {
  expsProvider: TplExpsProvider;
  vsh?: VariantedStylesHelper;
  readOnly?: boolean;
  shouldShowSizeProps?: boolean;
}

function _ContentPanelSection(props: ContentPanelSectionProps) {
  const { expsProvider, shouldShowSizeProps } = props;
  const { t } = useStudioI18n();
  const studioCtx = expsProvider.studioCtx;
  const viewCtx = expsProvider.viewCtx;
  const rsh = expsProvider.mergedExp();
  const tpl = expsProvider.tpl;
  const shouldShowPlasmicImgOptimizationProps = isTplTagOrComponent(tpl);

  const pos = ObjectPosition.parse(rsh.get("object-position"));
  return (
    <>
      {shouldShowPlasmicImgOptimizationProps && (
        <>
          <HTMLAttributePropEditor
            viewCtx={viewCtx}
            tpl={tpl}
            expsProvider={expsProvider}
            attr="quality"
            about="Set the optimization quality from 0 to 100."
          />
          <HTMLAttributePropEditor
            viewCtx={viewCtx}
            tpl={tpl}
            expsProvider={expsProvider}
            attr="format"
            about="Choose the output image format."
          />
        </>
      )}
      {shouldShowSizeProps && isTplTagOrComponent(tpl) && (
        <>
          <HTMLAttributePropEditor
            viewCtx={viewCtx}
            tpl={tpl}
            expsProvider={expsProvider}
            attr="width"
          />
          <HTMLAttributePropEditor
            viewCtx={viewCtx}
            tpl={tpl}
            expsProvider={expsProvider}
            attr="height"
          />
        </>
      )}
      <LabeledStyleSelectItemRow
        styleName="object-fit"
        label={t("editor.image.size")}
        textRight={false}
        selectOpts={{
          options: [
            {
              value: "fill",
              label: (
                <Tooltip title={t("editor.image.stretchToFit")}>
                  <span className="flex-fill">{t("editor.image.fill")}</span>
                </Tooltip>
              ),
            },
            {
              value: "contain",
              label: (
                <Tooltip title={t("editor.image.containDescription")}>
                  <span className="flex flex-vcenter baseline-friendly-centered-block-container">
                    <Icon icon={ContainIcon} className="mr-ch" /> {t("editor.image.contain")}
                  </span>
                </Tooltip>
              ),
            },
            {
              value: "cover",
              label: (
                <Tooltip title={t("editor.image.coverDescription")}>
                  <span className="flex flex-vcenter baseline-friendly-centered-block-container">
                    <Icon icon={CoverIcon} className="mr-ch" /> {t("editor.image.cover")}
                  </span>
                </Tooltip>
              ),
            },
            {
              value: "none",
              label: (
                <Tooltip title={t("editor.image.doNotResize")}>
                  <span className="flex-fill">{t("editor.image.none")}</span>
                </Tooltip>
              ),
            },
            {
              value: "scale-down",
              label: (
                <Tooltip title={t("editor.image.scaleDownDescription")}>
                  <span className="flex-fill">{t("editor.image.scaleDown")}</span>
                </Tooltip>
              ),
            },
          ],
        }}
      />
      <LabeledStyleDimItemRow
        label={trStudio("X-align")}
        styleName="object-position"
        dimOpts={{
          noClear: true,
          value: pos.xAlign,
          allowedUnits: ["px", "%"],
          allowFunctions: true,
          extraOptions: ["left", "center", "right"],
          onChange: (v) =>
            spawn(
              studioCtx.change(() => {
                pos.xAlign = ensure(v, `v should be set`);
                rsh.set("object-position", pos.showCss());
                return ok();
              }),
            ),
        }}
      />
      <LabeledStyleDimItemRow
        label={trStudio("Y-align")}
        styleName="object-position"
        dimOpts={{
          noClear: true,
          value: pos.yAlign,
          allowedUnits: ["px", "%"],
          allowFunctions: true,
          extraOptions: ["top", "center", "bottom"],
          onChange: (v) =>
            spawn(
              studioCtx.change(() => {
                pos.yAlign = ensure(v, `v should be set`);
                rsh.set("object-position", pos.showCss());
                return ok();
              }),
            ),
        }}
      />
    </>
  );
}

export const ContentPanelSection = observer(_ContentPanelSection);
