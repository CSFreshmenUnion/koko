import {
  DefaultStyleSelect__OptionProps,
  PlasmicStyleSelect__Option,
} from "@/wab/client/plasmic/plasmic_kit_style_controls/PlasmicStyleSelect__Option";
import { SelectOptionRef } from "@plasmicapp/react-web";
import * as React from "react";
import { translateStudioLabel, useStudioI18n } from "@/wab/client/i18n";

type StyleSelect__OptionProps = DefaultStyleSelect__OptionProps;

function StyleSelect__Option_(
  props: StyleSelect__OptionProps,
  ref: SelectOptionRef,
) {
  const { language } = useStudioI18n();
  const { plasmicProps } = PlasmicStyleSelect__Option.useBehavior(props, ref);
  return (
    <PlasmicStyleSelect__Option
      isUnsetOption={props.value == null}
      {...plasmicProps}
      children={translateStudioLabel(props.children, language)}
    />
  );
}

const StyleSelect__Option = React.forwardRef(StyleSelect__Option_);

export default Object.assign(StyleSelect__Option, {
  __plumeType: "select-option",
});
