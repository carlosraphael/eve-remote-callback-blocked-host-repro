import { eveChannel } from "eve/channels/eve";
import type { AuthFn } from "eve/channels/auth";

// A fixed bearer admits the parent as a service caller: remote dispatch needs an authenticated principal.
const parentBearer: AuthFn<Request> = (request) =>
  request.headers.get("authorization") === "Bearer repro-parent"
    ? { authenticator: "repro-bearer", principalId: "parent", principalType: "service", attributes: {} }
    : null;

export default eveChannel({ auth: [parentBearer] });
