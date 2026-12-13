import { trStudio } from "@/wab/client/i18n-source";
import sty from "@/wab/client/components/sidebar-tabs/ListStyleSection.module.scss";
import {
  FullRow,
  LabeledStyleSelectItem,
} from "@/wab/client/components/sidebar/sidebar-helpers";
import {
  ExpsProvider,
  StylePanelSection,
} from "@/wab/client/components/style-controls/StyleComponent";
import { listStyleCssProps } from "@/wab/shared/core/style-props";
import { observer } from "mobx-react";
import * as React from "react";

export const ListStyleSection = observer(ListStyleSection_);

function ListStyleSection_(props: { expsProvider: ExpsProvider }) {
  const { expsProvider } = props;

  return (
    <StylePanelSection
      title={trStudio("List")}
      expsProvider={expsProvider}
      styleProps={listStyleCssProps}
    >
      <FullRow>
        <LabeledStyleSelectItem
          styleName={"list-style-type"}
          tooltip={trStudio("List Style Type")}
          label={trStudio("Type")}
          textRight={false}
          selectOpts={{
            options: [
              {
                value: "none",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>&nbsp;</span>{" "}{trStudio("None")}
                  </span>
                ),
              },
              {
                value: "disc",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>•</span>{" "}{trStudio("Disc")}
                  </span>
                ),
              },
              {
                value: "circle",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>○</span>{" "}{trStudio("Circle")}
                  </span>
                ),
              },
              {
                value: "square",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>■</span>{" "}{trStudio("Square")}
                  </span>
                ),
              },
              {
                value: "decimal",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>1.</span>{" "}{trStudio("Decimal")}
                  </span>
                ),
              },
              {
                value: "decimal-leading-zero",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>01.</span>{" "}{trStudio("Decimal with leading zero")}
                  </span>
                ),
              },
              {
                value: "upper-roman",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>I.</span>{" "}{trStudio("Uppercase roman numerals")}
                  </span>
                ),
              },
              {
                value: "lower-roman",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>i.</span>{" "}{trStudio("Lowercase roman numerals")}
                  </span>
                ),
              },
              {
                value: "upper-alpha",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>A.</span>{" "}{trStudio("Uppercase letters")}
                  </span>
                ),
              },
              {
                value: "lower-alpha",
                label: (
                  <span className="flex-vcenter">
                    <span className={sty.selectIcon}>a.</span>{" "}{trStudio("Lowercase letters")}
                  </span>
                ),
              },
            ],
          }}
        />
      </FullRow>
      <FullRow>
        <LabeledStyleSelectItem
          styleName={"list-style-position"}
          tooltip={trStudio("List Style Position")}
          label={trStudio("Position")}
          textRight={false}
          selectOpts={{
            options: [
              { value: "outside", label: "Outside" },
              { value: "inside", label: "Inside" },
            ],
          }}
        />
      </FullRow>
    </StylePanelSection>
  );
}
