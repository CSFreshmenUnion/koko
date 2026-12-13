import { menuSection } from "@/wab/client/components/menu-builder";
import {
  formatStudioMessage,
  useStudioI18n,
} from "@/wab/client/i18n";
import { Menu } from "antd";
import * as React from "react";

/**
 * Context menu shown when right-clicking a folder row.
 *
 * @param itemDisplay text to indicate the type of items in the folder
 * @param onAdd callback when add is clicked
 * @param onSelectRename callback when rename is clicked
 * @param onDelete callback when delete is clicked
 */
export function FolderContextMenu({
  itemDisplay,
  onAdd,
  onSelectRename,
  onDelete,
}: {
  itemDisplay: string;
  onAdd: () => void;
  onSelectRename: () => void;
  onDelete: () => void;
}) {
  const { language } = useStudioI18n();
  return (
    <Menu id="proj-item-menu">
      {menuSection(
        "add",
        <Menu.Item key="add" onClick={onAdd}>
          {formatStudioMessage(language, "editor.folder.add", { item: itemDisplay })}
        </Menu.Item>,
      )}
      {menuSection(
        "rename",
        <Menu.Item
          key="rename"
          onClick={(e) => {
            e.domEvent.stopPropagation();
            onSelectRename();
          }}
        >
          {formatStudioMessage(language, "editor.folder.rename")}
        </Menu.Item>,
      )}
      {menuSection(
        "delete",
        <Menu.Item key="delete" onClick={onDelete}>
          {formatStudioMessage(language, "editor.folder.delete")}
        </Menu.Item>,
      )}
    </Menu>
  );
}
