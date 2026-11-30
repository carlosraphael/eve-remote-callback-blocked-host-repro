import { defineAgent } from "eve";
import { mockModel } from "eve/evals";

// First step calls the remote `child` subagent; once its result is back, echo it.
export default defineAgent({
  model: mockModel({
    modelId: "parent",
    provider: "fixtures",
    respond: (req) =>
      req.toolResults.length === 0
        ? { toolCalls: [{ name: "child", input: { message: "hello" } }] }
        : { text: `PARENT_GOT ${JSON.stringify(req.toolResults.at(-1)).slice(0, 300)}` },
  }),
});
