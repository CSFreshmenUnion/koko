import { trStudio } from "@/wab/client/i18n-source";
import { AppCtx } from "@/wab/client/app-ctx";
import { reactConfirm } from "@/wab/client/components/quick-modals";
import { ApiDataSource } from "@/wab/shared/ApiSchema";

export async function confirmDeleteDataSource(
  appCtx: AppCtx,
  source: ApiDataSource,
  onUpdate: () => Promise<any>,
) {
  if (
    await reactConfirm({
      message: trStudio("Are you sure you want to delete this integration?"),
      confirmLabel: trStudio("Delete"),
    })
  ) {
    await appCtx.api.deleteDataSource(source.id);
    await onUpdate();
  }
}
