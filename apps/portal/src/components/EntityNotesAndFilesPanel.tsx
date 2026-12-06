import type { AttachmentEntityType } from "@thecaringplace/open-pantry-contracts";
import { EntityAttachmentsPanel } from "../attachments/EntityAttachmentsPanel.js";
import { EntityNotesPanel } from "../notes/EntityNotesPanel.js";

export function EntityNotesAndFilesPanel({
  entityId,
  entityType,
}: {
  entityId: string;
  entityType: AttachmentEntityType;
}) {
  return (
    <section class="max-w-7xl" aria-label="Notes and files">
      <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <EntityNotesPanel entityId={entityId} entityType={entityType} />
        <EntityAttachmentsPanel entityId={entityId} entityType={entityType} />
      </div>
    </section>
  );
}
