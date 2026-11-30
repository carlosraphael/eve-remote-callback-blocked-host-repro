import { eveChannel } from "eve/channels/eve";
import { none } from "eve/channels/auth";

// No route auth, so the repro script can open a session.
export default eveChannel({ auth: [none()] });
