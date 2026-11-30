import { defineRemoteAgent } from "eve";
import { bearer } from "eve/agents/auth";

export default defineRemoteAgent({
  url: () => process.env.CHILD_URL!,
  description: "Replies CHILD_OK.",
  auth: bearer(() => "repro-parent"),
});
