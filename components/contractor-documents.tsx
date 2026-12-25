import { businessToday } from "../lib/business";
import { isLiveLocalMode } from "../lib/env";
import { readRegister } from "../lib/operations-store";
import { documentsForOwner } from "../lib/operations";
import DocumentFolder from "./document-folder";

export default async function ContractorDocuments({
  owner,
  name,
}: {
  owner: string;
  name: string;
}) {
  try {
    const register = await readRegister();
    return (
      <DocumentFolder
        key={owner}
        owner={owner}
        name={name}
        revision={register.revision}
        documents={documentsForOwner(register.entries, owner, name)}
        today={businessToday()}
        local={isLiveLocalMode()}
      />
    );
  } catch (error) {
    return (
      <p role="alert">
        {error instanceof Error
          ? error.message
          : "Documents could not be loaded."}
      </p>
    );
  }
}
