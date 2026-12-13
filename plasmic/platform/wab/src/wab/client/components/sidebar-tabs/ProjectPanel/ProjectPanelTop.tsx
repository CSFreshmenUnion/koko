import { apiKey } from "@/wab/client/api";
import { menuSection } from "@/wab/client/components/menu-builder";
import {
  formatStudioMessage,
  StudioLanguage,
  translateStudioLabel,
  useStudioI18n,
} from "@/wab/client/i18n";
import {
  reactConfirm,
  reactPrompt,
} from "@/wab/client/components/quick-modals";
import BranchSectionHeader from "@/wab/client/components/sidebar-tabs/ProjectPanel/BranchSectionHeader";
import FolderItem from "@/wab/client/components/sidebar-tabs/ProjectPanel/FolderItem";
import {
  HEADER_HEIGHT,
  ROW_HEIGHT,
} from "@/wab/client/components/sidebar-tabs/ProjectPanel/NavigationRows";
import styles from "@/wab/client/components/sidebar-tabs/ProjectPanel/ProjectPanelTop.module.scss";
import { Matcher } from "@/wab/client/components/view-common";
import { Spinner } from "@/wab/client/components/widgets";
import { useTopFrameApi } from "@/wab/client/contexts/AppContexts";
import PlasmicBranchPanel from "@/wab/client/plasmic/plasmic_kit_project_panel/PlasmicBranchPanel";
import { DefaultFolderItemProps } from "@/wab/client/plasmic/plasmic_kit_project_panel/PlasmicFolderItem";
import PlasmicSearchInput from "@/wab/client/plasmic/plasmic_kit_project_panel/PlasmicSearchInput";
import {
  StudioCtx,
  calculateNextVersionKey,
  useStudioCtx,
} from "@/wab/client/studio-ctx/StudioCtx";
import { testIds } from "@/wab/client/test-ids";
import {
  ApiBranch,
  BranchId,
  ListBranchesResponse,
  MainBranchId,
} from "@/wab/shared/ApiSchema";
import { validateBranchName } from "@/wab/shared/ApiSchemaUtil";
import { assert, ensure, isNonNil, spawnWrapper } from "@/wab/shared/common";
import { APP_ROUTES, SEARCH_PARAM_BRANCH } from "@/wab/shared/route/app-routes";
import { Menu, Tooltip, notification } from "antd";
import { trimStart } from "lodash";
import { observer } from "mobx-react";
import React, { ReactNode, useRef, useState } from "react";
import { useDebounce } from "react-use";
import { VariableSizeList } from "react-window";
import useSWR, { mutate } from "swr";

export const BranchPanelTop = observer(React.forwardRef(BranchPanelTop_));

function BranchPanelTop_(
  { onClose }: { onClose: () => void },
  outerRef: React.Ref<HTMLDivElement>,
) {
  const { language } = useStudioI18n();
  const topFrameApi = useTopFrameApi();
  const studioCtx = useStudioCtx();
  const projectId = studioCtx.siteInfo.id;
  const api = studioCtx.appCtx.api;
  const { data: branchesResponse } = useSWR<ListBranchesResponse>(
    apiKey(`listBranchesForProject`, projectId),
    () => api.listBranchesForProject(projectId),
    { revalidateOnMount: true, focusThrottleInterval: 0, dedupingInterval: 0 },
  );

  const { data: unpublishedChangesResponse } = useSWR(
    calculateNextVersionKey(studioCtx),
    async () => ({
      mainHasUnpublishedChanges: await studioCtx.branchHasUnpublishedChanges({
        branchId: null,
      }),
    }),
    { revalidateOnMount: true, focusThrottleInterval: 0, dedupingInterval: 0 },
  );

  const searchInputRef = studioCtx.projectSearchInputRef;
  const [queryMatcher, setQueryMatcher] = useState(mkMatcher());
  const [query, setQuery] = useState("");
  const listRef = useRef<VariableSizeList>(null);
  const [renamingItem, setRenamingItem] = useState<
    ApiBranch | MainBranchId | undefined
  >();
  const [fetchingData, setFetchingData] = useState(false);

  useDebounce(() => setQueryMatcher(mkMatcher(query)), 200, [query]);

  if (!branchesResponse || !unpublishedChangesResponse || fetchingData) {
    return (
      <div className={styles.root} ref={outerRef} {...testIds.projectPanel}>
        <Spinner />
      </div>
    );
  }

  // The `undefined` branch is the main branch, in both items and activeBranch (which are compared later).

  const allBranches = branchesResponse.branches;
  const focusedBranch = allBranches.find(
    (branch) => branch.id === studioCtx.dbCtx().branchInfo?.id,
  );
  const activeBranches = allBranches.filter(
    (branch) => branch.status === "active",
  );
  const archivedBranches = allBranches.filter(
    (branch) => branch.status === "abandoned" || branch.status === "merged",
  );

  function queryBranches(branches: (ApiBranch | undefined)[]) {
    return branches
      .filter((branch) => queryMatcher.matches(branch?.name ?? "main"))
      .map((branch) => ({
        type: "branch",
        branch,
        nameWithQueryHighlighting: queryMatcher.boldSnippets(
          branch?.name ?? "main",
        ),
      }));
  }

  const shownActiveBranches = queryBranches([undefined, ...activeBranches]);
  const shownArchivedBranches = queryBranches(archivedBranches);
  const items = [
    shownActiveBranches.length > 0
      ? { label: translateStudioLabel("Active Branches", language) }
      : undefined,
    ...shownActiveBranches,
    shownArchivedBranches.length > 0
      ? { label: translateStudioLabel("Archived Branches", language) }
      : undefined,
    ...shownArchivedBranches,
  ].filter(isNonNil);

  const dismissSearch = () => {
    setQuery("");
  };

  async function promptBranchName(defaultValue: string) {
    const name = await reactPrompt({
      message: translateStudioLabel("Name for branch", language),
      placeholder: "feat/branchname",
      defaultValue,
      rules: [
        {
          async validator(_, value) {
            const msg = validateBranchName(
              value,
              allBranches.filter((b) => b.name !== defaultValue),
            );
            if (msg) {
              throw new Error(msg);
            }
          },
        },
      ],
    });
    return name;
  }

  function refresh() {
    return mutate(apiKey("listBranchesForProject", projectId));
  }

  async function onRename(branch: ApiBranch) {
    const name = await promptBranchName(branch.name);
    if (!name) {
      return;
    }
    await api.updateBranch(projectId, branch.id, { name });
    await refresh();
    // Refresh the branch and repalce the URL if we're renaming the currently focused branch
    if (focusedBranch?.id === branch.id) {
      const branches = await api.listBranchesForProject(projectId);
      const updatedBranch = branches.branches.find((b) => b.id === branch.id);
      studioCtx.switchToBranch(updatedBranch, undefined, { replace: true });
    }
  }

  async function checkMainCommitted() {
    const hasCommits = studioCtx.releases.length > 0;
    if (!hasCommits || unpublishedChangesResponse?.mainHasUnpublishedChanges) {
      if (
        await reactConfirm({
          title: formatStudioMessage(language, "editor.branch.publishMainTitle"),
          message: formatStudioMessage(language, "editor.branch.publishMainMessage"),
          confirmLabel: formatStudioMessage(language, "editor.branch.publishFirst"),
          cancelLabel: formatStudioMessage(
            language,
            hasCommits ? "editor.branch.usePublished" : "editor.action.cancel",
          ),
        })
      ) {
        await topFrameApi.setShowPublishModal(true);
        onClose();
        return false;
      }
      if (!hasCommits) {
        return false;
      }
    }
    assert(
      hasCommits,
      "Must have some commits at this point in creating a branch",
    );
    return true;
  }

  async function checkUnpublishedChanges(sourceBranchId: BranchId) {
    setFetchingData(true);
    const hasUnpublishedChanges = await studioCtx.branchHasUnpublishedChanges({
      branchId: sourceBranchId,
    });
    setFetchingData(false);
    if (hasUnpublishedChanges) {
      if (
        await reactConfirm({
          title: formatStudioMessage(language, "editor.branch.publishLatestTitle"),
          message: formatStudioMessage(language, "editor.branch.publishLatestMessage"),
          confirmLabel: formatStudioMessage(language, "editor.branch.publishFirst"),
          cancelLabel: formatStudioMessage(language, "editor.branch.usePublished"),
        })
      ) {
        if (sourceBranchId !== studioCtx.branchInfo()?.id) {
          studioCtx.switchToBranch(
            ensure(
              allBranches.find((branch) => branch.id === sourceBranchId),
              () => `Couldn't find branch ${sourceBranchId}`,
            ),
          );
        }
        await topFrameApi.setShowPublishModal(true);
        onClose();
        return false;
      }
    }
    return true;
  }

  async function handleCreateBranch(sourceBranchId?: BranchId) {
    onClose();
    if (studioCtx.appCtx.appConfig.disableBranching) {
      return notification.error({
        message: formatStudioMessage(language, "editor.branch.maintenanceTitle"),
        duration: 0,
        description: (
          <>
            <p>
              {formatStudioMessage(language, "editor.branch.maintenanceFirst")}
            </p>
            <p>
              {formatStudioMessage(language, "editor.branch.maintenanceSecond")}
            </p>
            <p>
              {formatStudioMessage(language, "editor.branch.maintenanceThird")}
            </p>
          </>
        ),
      });
    }

    // If we're cloning the main branch but the main branch was never committed....
    if (!sourceBranchId && !(await checkMainCommitted())) {
      return undefined;
    }

    if (sourceBranchId && !(await checkUnpublishedChanges(sourceBranchId))) {
      return undefined;
    }

    const name = await promptBranchName("");
    if (!name) {
      return undefined;
    }
    let newBranch: ApiBranch;
    try {
      ({ branch: newBranch } = await api.createBranch(projectId, {
        name,
        sourceBranchId: sourceBranchId,
      }));
    } catch (e) {
      if (e.name === "ForbiddenError") {
        showBranchPermissionError("create", language);
        return undefined;
      }
      throw e;
    }
    await refresh();
    await studioCtx.switchToBranch(newBranch);
    return newBranch;
  }

  return (
    <div className={styles.root} ref={outerRef} {...testIds.projectPanel}>
      <PlasmicBranchPanel
        style={{ zIndex: 0 }}
        plusButton={{
          props: {
            tooltip: translateStudioLabel("Create new branch", language),
            onClick: async () => {
              await handleCreateBranch();
            },
          },
        }}
        searchInput={{
          wrap: () => (
            <PlasmicSearchInput
              overrides={{
                searchInput: {
                  autoFocus: true,
                  ref: searchInputRef,
                  value: query,
                  onChange: (e) => setQuery(e.target.value),
                  onKeyUp: (e) => {
                    if (e.key === "Escape") {
                      if (query.trim().length === 0) {
                        onClose();
                      } else {
                        dismissSearch();
                      }
                    }
                  },
                },

                clearFieldIcon: {
                  style: { display: query ? "block" : "none" },
                  onClick: () => dismissSearch(),
                },
              }}
            />
          ),
        }}
      >
        <VariableSizeList
          key={items.map((item) => ("type" in item ? "r" : "h")).join("")}
          ref={listRef}
          itemData={{
            items,
            renamingItem,
            setQuery,
            setRenamingItem,
            focusedBranch,
          }}
          itemCount={items.length}
          itemSize={(index) =>
            "type" in items[index] ? ROW_HEIGHT : HEADER_HEIGHT
          }
          width="100%"
          height={window.innerHeight * 0.4}
          overscanCount={2}
        >
          {({
            data: {
              items: _items,
              renamingItem: _renamingItem,
              setRenamingItem: _setRenamingItem,
              focusedBranch: _focusedBranch,
              setQuery: _setQuery,
            },
            index,
            style,
          }) => {
            const currentItem = _items[index] as {
              label?: ReactNode;
              branch?: ApiBranch;
              nameWithQueryHighlighting: ReactNode;
              type?: DefaultFolderItemProps["type"];
            };

            if (!currentItem.type) {
              return (
                <BranchSectionHeader style={style}>
                  {currentItem.label}
                </BranchSectionHeader>
              );
            }

            const branch = currentItem.branch;
            const onSwitch = async () => {
              dismissSearch();
              if (
                studioCtx.isLiveMode &&
                APP_ROUTES.projectPreview.parse(
                  studioCtx.appCtx.history.location.pathname,
                )
              ) {
                // Avoid navigating back to dev mode
                const hashParams = new URLSearchParams(
                  trimStart(studioCtx.appCtx.history.location.hash, "#"),
                );
                hashParams.set(
                  SEARCH_PARAM_BRANCH,
                  branch?.name || MainBranchId,
                );
                studioCtx.appCtx.history.push({
                  hash: `#${hashParams.toString()}`,
                });
              } else {
                studioCtx.switchToBranch(branch);
              }
              onClose();
            };

            return (
              <FolderItem
                style={style}
                type={currentItem.type}
                isSelected={branch === _focusedBranch}
                cleanName={branch?.name ?? "main"}
                name={currentItem.nameWithQueryHighlighting}
                renaming={_renamingItem === (branch ?? MainBranchId)}
                menu={getBranchMenuRenderer({
                  branch: branch,
                  onRename: async () => {
                    assert(branch, "Should not be able to rename main branch");
                    await onRename(branch);
                  },
                  onSwitch,
                  onDuplicate: async () => {
                    if (await handleCreateBranch(branch?.id)) {
                      dismissSearch();
                    }
                  },
                  studioCtx,
                  language,
                  onClose,
                  onToggleProtectionMainBranch: async () => {
                    await api.setMainBranchProtection(
                      projectId,
                      !studioCtx.siteInfo.isMainBranchProtected,
                    );
                    await studioCtx.refreshSiteInfo();
                    notification.success({
                      message: formatStudioMessage(language, "editor.branch.protectionChanged", {
                        status: formatStudioMessage(language, studioCtx.siteInfo.isMainBranchProtected
                          ? "editor.branch.protected"
                          : "editor.branch.unprotected"),
                      }),
                    });
                    studioCtx.handleBranchProtectionAlert();
                  },
                })}
                renamingDisabled
                onRename={spawnWrapper(async (newName) => {
                  assert(branch, "Renaming should be disabled for main branch");
                  _setRenamingItem(undefined);
                  await api.updateBranch(projectId, branch.id, {
                    name: newName,
                  });
                })}
                onClick={onSwitch}
                tooltipActions={
                  currentItem.type === "page"
                    ? (translateStudioLabel("Page settings", language) as string)
                    : undefined
                }
              />
            );
          }}
        </VariableSizeList>
      </PlasmicBranchPanel>
    </div>
  );
}

function getBranchMenuRenderer({
  branch: _branch,
  studioCtx,
  onRename,
  onSwitch,
  onDuplicate,
  onToggleProtectionMainBranch,
  language,
}: {
  branch: ApiBranch | undefined;
  onClose: () => void;
  onRename: () => Promise<void>;
  onSwitch: () => Promise<void>;
  onDuplicate: () => Promise<void>;
  onToggleProtectionMainBranch: () => Promise<void>;
  studioCtx: StudioCtx;
  language: StudioLanguage;
}) {
  return () => {
    const branch = _branch;
    const projectId = studioCtx.siteInfo.id;
    const isMainBranchProtected = studioCtx.siteInfo.isMainBranchProtected;
    const api = studioCtx.appCtx.api;

    function refresh() {
      return mutate(apiKey("listBranchesForProject", projectId));
    }

    return (
      <Menu
        onClick={(e) => {
          e.domEvent.stopPropagation();
        }}
        id="proj-item-menu"
      >
        {menuSection(
          "branch-protect",
          !branch && (
            <Menu.Item
              key="protect"
              onClick={async () => {
                await onToggleProtectionMainBranch();
              }}
            >
              <Tooltip title={translateStudioLabel("When the main branch is in a protected state it's not possible to do direct changes to it.", language)}>
                <strong>
                  {translateStudioLabel(isMainBranchProtected ? "Unprotect" : "Protect", language)}
                </strong>{" "}{translateStudioLabel("main branch", language)}
              </Tooltip>
            </Menu.Item>
          ),
        )}
        {menuSection(
          "branch-switch",
          <Menu.Item key="switch" onClick={onSwitch}>
            {translateStudioLabel("Switch", language)} {translateStudioLabel("to branch", language)}
          </Menu.Item>,
        )}
        {menuSection(
          "branch-name",
          branch && (
            <Menu.Item
              key="rename"
              onClick={async (e) => {
                e.domEvent.stopPropagation();
                await onRename();
              }}
            >
              {translateStudioLabel("Rename", language)} {translateStudioLabel("branch", language)}
            </Menu.Item>
          ),
          <Menu.Item key="duplicate" onClick={onDuplicate}>
            {translateStudioLabel("Duplicate", language)} {translateStudioLabel("branch", language)}
          </Menu.Item>,
        )}
        {branch &&
          menuSection(
            "branch-state",
            <Menu.Item
              key="archive"
              onClick={async () => {
                await api.updateBranch(projectId, branch.id, {
                  status: branch.status === "active" ? "abandoned" : "active",
                });
                await refresh();
              }}
            >
              <strong>
                {translateStudioLabel(branch.status === "active" ? "Archive" : "Unarchive", language)}
              </strong>{" "}{translateStudioLabel("branch", language)}
            </Menu.Item>,
            <Menu.Item
              key="delete"
              onClick={async () => {
                if (
                  await reactConfirm({
                    title: translateStudioLabel("Delete branch", language),
                    message: (
                      <>
                        <p>
                          {formatStudioMessage(language, "editor.branch.deleteConfirm", { branch: branch.name })}
                        </p>
                        <p>{translateStudioLabel("This action cannot be undone.", language)}</p>
                      </>
                    ),
                    confirmLabel: translateStudioLabel("Delete", language) as string,
                  })
                ) {
                  if (studioCtx.dbCtx().branchInfo?.id === branch.id) {
                    // Switch to main branch if this was the focused branch
                    await studioCtx.switchToBranch(undefined);
                  }
                  try {
                    await api.deleteBranch(projectId, branch.id);
                  } catch (e) {
                    if (e.name === "ForbiddenError") {
                      showBranchPermissionError("delete", language);
                      return;
                    }
                    throw e;
                  }
                  await refresh();
                }
              }}
            >
              {translateStudioLabel("Delete", language)} {translateStudioLabel("branch", language)}
            </Menu.Item>,
          )}
      </Menu>
    );
  };
}

function showBranchPermissionError(
  action: "create" | "delete",
  language: StudioLanguage,
) {
  notification.error({
    message: formatStudioMessage(language, "editor.branch.permissionDenied"),
    description: formatStudioMessage(language, "editor.branch.permissionDescription", {
      action: formatStudioMessage(language, action === "create" ? "editor.branch.create" : "editor.branch.delete"),
    }),
  });
}

function mkMatcher(q: string = "") {
  return new Matcher(q, { matchMiddleOfWord: true });
}
