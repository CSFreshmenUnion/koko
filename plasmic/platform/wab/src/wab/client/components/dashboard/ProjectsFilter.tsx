import {
  DefaultProjectsFilterProps,
  PlasmicProjectsFilter,
} from "@/wab/client/plasmic/plasmic_kit_dashboard/PlasmicProjectsFilter";
import Select from "@/wab/client/components/widgets/Select";
import { HTMLElementRefOf } from "@plasmicapp/react-web";
import * as React from "react";
import { useStudioI18n } from "@/wab/client/i18n";

export interface ProjectsFilterProps extends DefaultProjectsFilterProps {
  query: string;
  setQuery: (query: string) => void;
  orderBy: string;
  setOrderBy: (orderBy: string | null) => void;
}

function ProjectsFilter_(
  props: ProjectsFilterProps,
  ref: HTMLElementRefOf<"div">,
) {
  const { query, setQuery, orderBy, setOrderBy, ...rest } = props;
  const { t } = useStudioI18n();
  return (
    <PlasmicProjectsFilter
      root={{ ref }}
      {...rest}
      orderBySelect={{
        "aria-label": t("editor.dashboard.orderBy"),
        value: orderBy,
        onChange: setOrderBy,
        children: (
          <>
            <Select.Option value="updatedAt">
              {t("editor.dashboard.lastModified")}
            </Select.Option>
            <Select.Option value="name">
              {t("editor.dashboard.alphabetically")}
            </Select.Option>
          </>
        ),
      }}
      searchBox={{
        value: query,
        onChange: (e) => setQuery(e.target.value),
        autoFocus: true,
        placeholder: t("editor.dashboard.searchProjects"),
      }}
    />
  );
}

const ProjectsFilter = React.forwardRef(ProjectsFilter_);
export default ProjectsFilter;
