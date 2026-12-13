import NewProjectModal from "@/wab/client/components/NewProjectModal";
import ProjectListItem from "@/wab/client/components/ProjectListItem";
import { documentTitle } from "@/wab/client/components/dashboard/page-utils";
import { Spinner } from "@/wab/client/components/widgets";
import {
  useAllProjectsData,
  useAppCtx,
} from "@/wab/client/contexts/AppContexts";
import { useProjectsFilter } from "@/wab/client/hooks/useProjectsFilter";
import {
  DefaultAllProjectsPageProps,
  PlasmicAllProjectsPage,
} from "@/wab/client/plasmic/plasmic_kit_dashboard/PlasmicAllProjectsPage";
import { HTMLElementRefOf } from "@plasmicapp/react-web";
import * as React from "react";
import { useStudioI18n } from "@/wab/client/i18n";

type AllProjectsPageProps = DefaultAllProjectsPageProps;

function AllProjectsPage_(
  props: AllProjectsPageProps,
  ref: HTMLElementRefOf<"div">,
) {
  const appCtx = useAppCtx();
  const { t } = useStudioI18n();
  const [showNewProjectModal, setShowNewProjectModal] = React.useState(false);

  const { data: projectsData, mutate: updateProjectsData } =
    useAllProjectsData();
  const {
    projects,
    matcher,
    props: filterProps,
  } = useProjectsFilter(projectsData?.projects ?? [], []);

  if (!projectsData) {
    return (
      <>
        {documentTitle(t("editor.dashboard.allProjects"))}
        <Spinner />
      </>
    );
  }

  return (
    <>
      {documentTitle(t("editor.dashboard.allProjects"))}
      <PlasmicAllProjectsPage
        projects={{ ref }}
        {...props}
        newProjectButton={{
          props: { children: t("editor.dashboard.newProject") },
          onClick: () => setShowNewProjectModal(true),
        }}
        filter={{ props: filterProps }}
        mainList={{
          children: projects.map((project) => (
            <ProjectListItem
              key={project.id}
              project={project}
              perms={projectsData.perms}
              onUpdate={updateProjectsData as () => Promise<void>}
              workspaces={true}
              matcher={matcher}
              showWorkspace={true}
            />
          )),
        }}
        noProjectsText={
          projects.length > 0
            ? { render: () => null }
            : {
                style: { display: "flex" },
                children: matcher.hasQuery()
                  ? t("editor.dashboard.noMatchingProjects")
                  : t("editor.dashboard.noProjects"),
              }
        }
      />
      {showNewProjectModal && (
        <NewProjectModal
          workspaceId={appCtx.personalWorkspace?.id}
          onCancel={() => setShowNewProjectModal(false)}
        />
      )}
    </>
  );
}

const AllProjectsPage = React.forwardRef(AllProjectsPage_);
export default AllProjectsPage;
