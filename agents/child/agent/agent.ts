import { defineAgent } from "eve";
import { mockModel } from "eve/evals";

export default defineAgent({
  model: mockModel({ modelId: "child", provider: "fixtures", respond: () => ({ text: "CHILD_OK" }) }),
});
